const BUILTIN_POLICIES = new Set(['DIRECT', 'REJECT', 'REJECT-DROP', 'PASS', 'PASS-RULE', 'COMPATIBLE', 'GLOBAL'])

function fail(message: string): never {
  throw new Error(`Invalid Clash config: ${message}`)
}

function record(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(`${label} must be an object`)
  return value as Record<string, unknown>
}

function list(value: unknown, label: string): unknown[] {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value)) fail(`${label} must be an array`)
  return value
}

function names(value: unknown, label: string): string[] {
  return list(value, label).map((name) => {
    if (typeof name !== 'string' || !name.trim()) fail(`${label} must contain non-empty names`)
    return name
  })
}

function assertAcyclic(edges: Map<string, string[]>, label: string): void {
  const visiting = new Set<string>()
  const visited = new Set<string>()
  const path: string[] = []
  function visit(name: string): void {
    if (visiting.has(name)) fail(`${label} cycle: ${[...path.slice(path.indexOf(name)), name].join(' -> ')}`)
    if (visited.has(name)) return
    visiting.add(name)
    path.push(name)
    for (const target of edges.get(name) ?? []) visit(target)
    path.pop()
    visiting.delete(name)
    visited.add(name)
  }
  for (const name of edges.keys()) visit(name)
}

/** Split logical-rule operands without treating their nested commas as separators. */
function operands(payload: string): string[] {
  const result: string[] = []
  let depth = 0
  let start = 0
  let escaped = false
  let characterClass = false
  for (let i = 0; i < payload.length; i++) {
    const ch = payload[i]
    if (escaped) { escaped = false; continue }
    if (ch === '\\') { escaped = true; continue }
    if (ch === '[') characterClass = true
    if (ch === ']') characterClass = false
    if (characterClass) continue
    if (ch === '(') depth++
    if (ch === ')') depth--
    if (ch === ',' && depth === 0) { result.push(payload.slice(start, i)); start = i + 1 }
  }
  result.push(payload.slice(start))
  return result.map((part) => part.trim()).filter(Boolean)
}

/** Validate local references only; provider contents and protocol options remain the core's responsibility. */
export function validateClashConfig(config: Record<string, unknown>): void {
  const proxies = list(config.proxies, 'proxies').map((value) => record(value, 'proxy'))
  const groups = list(config['proxy-groups'], 'proxy-groups').map((value) => record(value, 'proxy group'))
  const providers = config['proxy-providers'] == null ? {} : record(config['proxy-providers'], 'proxy-providers')
  const ruleProviders = config['rule-providers'] == null ? {} : record(config['rule-providers'], 'rule-providers')
  const subRules = config['sub-rules'] == null ? {} : record(config['sub-rules'], 'sub-rules')
  const policies = new Set(BUILTIN_POLICIES)
  const defined = new Set<string>()
  const edges = new Map<string, string[]>()

  for (const item of [...proxies, ...groups]) {
    if (typeof item.name !== 'string' || !item.name.trim()) fail('proxy/group name is required')
    if (typeof item.type !== 'string' || !item.type.trim()) fail(`type is required for "${item.name}"`)
    if (defined.has(item.name) || (BUILTIN_POLICIES.has(item.name) && item.name !== 'GLOBAL')) {
      fail(`duplicate or reserved proxy/group name "${item.name}"`)
    }
    defined.add(item.name)
    policies.add(item.name)
    edges.set(item.name, [])
  }

  function policy(value: unknown, label: string): string {
    if (typeof value !== 'string' || !policies.has(value)) fail(`${label} references unknown policy "${String(value)}"`)
    return value
  }

  for (const proxy of proxies) {
    if (proxy['dialer-proxy'] !== undefined) {
      edges.get(proxy.name as string)!.push(policy(proxy['dialer-proxy'], `proxy "${proxy.name}" dialer-proxy`))
    }
  }
  for (const group of groups) {
    const label = `group "${group.name}"`
    for (const target of names(group.proxies, `${label} proxies`)) {
      edges.get(group.name as string)!.push(policy(target, label))
    }
    for (const provider of names(group.use, `${label} use`)) {
      if (!Object.hasOwn(providers, provider)) fail(`${label} references unknown provider "${provider}"`)
    }
  }
  for (const [name, value] of Object.entries(providers)) {
    const provider = record(value, `provider "${name}"`)
    if (provider.proxy !== undefined) policy(provider.proxy, `provider "${name}" proxy`)
    if (provider.override != null) {
      const override = record(provider.override, `provider "${name}" override`)
      if (override['dialer-proxy'] !== undefined) policy(override['dialer-proxy'], `provider "${name}" dialer-proxy`)
    }
  }
  for (const [name, value] of Object.entries(ruleProviders)) {
    const provider = record(value, `rule-provider "${name}"`)
    if (provider.proxy !== undefined) policy(provider.proxy, `rule-provider "${name}" proxy`)
  }
  assertAcyclic(edges, 'proxy/group')

  const subEdges = new Map<string, string[]>(Object.keys(subRules).map((name) => [name, []]))
  function condition(raw: string, label: string): void {
    let text = raw.trim()
    if (text.startsWith('(') && text.endsWith(')')) text = text.slice(1, -1)
    const comma = text.indexOf(',')
    const type = text.slice(0, comma).trim().toUpperCase()
    const payload = text.slice(comma + 1).trim()
    if (type === 'RULE-SET') {
      const provider = payload.split(',')[0].trim()
      if (!Object.hasOwn(ruleProviders, provider)) fail(`${label} references unknown rule-provider "${provider}"`)
    } else if (type === 'AND' || type === 'OR' || type === 'NOT') {
      const nested = payload.startsWith('(') && payload.endsWith(')') ? payload.slice(1, -1) : payload
      for (const operand of operands(nested)) condition(operand, label)
    }
  }

  function rules(value: unknown, label: string, owner?: string): void {
    for (const raw of list(value, label)) {
      if (typeof raw !== 'string' || !raw.trim()) fail(`${label} must contain non-empty rule strings`)
      const parts = raw.split(',').map((part) => part.trim())
      const type = parts[0].toUpperCase()
      let targetIndex = parts.length - 1
      // Modifiers follow the target policy. Do not mistake a MATCH policy named "src" for a modifier.
      while (targetIndex > 2 && /^(no-resolve|src)$/i.test(parts[targetIndex])) targetIndex--
      if (targetIndex < (type === 'MATCH' ? 1 : 2)) fail(`invalid rule "${raw}"`)
      const target = parts[targetIndex]
      const expression = parts.slice(0, targetIndex).join(',')
      if (type === 'SUB-RULE') {
        if (!Object.hasOwn(subRules, target)) fail(`${label} references unknown sub-rule "${target}"`)
        if (owner) subEdges.get(owner)!.push(target)
        condition(expression.slice(expression.indexOf(',') + 1), label)
      } else {
        policy(target, `${label} rule "${raw}"`)
        condition(expression, label)
      }
    }
  }
  rules(config.rules, 'rules')
  for (const [name, value] of Object.entries(subRules)) rules(value, `sub-rule "${name}"`, name)
  assertAcyclic(subEdges, 'sub-rule')
}
