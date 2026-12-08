import type { OutputSettings } from '../output-settings/types.js'
import { URL_TEST_INTERVAL_SEC, URL_TEST_URL } from '../core/constants.js'

const BUILTIN = new Set(['DIRECT', 'REJECT'])

interface PreparedGroup {
  name: string
  type: string
  members: string[]
  includeAll: boolean
  filter?: string
  url?: string
  interval?: number
  tolerance?: number
  timeout?: number
  hidden: boolean
  icon?: string
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
}

/** Surfboard url-test/fallback only accept http:// test URLs. */
export function toHttpTestUrl(url: string | undefined, fallback: string): string {
  if (!url) return fallback
  if (url.startsWith('http://')) return url
  if (url.startsWith('https://')) return `http://${url.slice('https://'.length)}`
  return fallback
}

function prepareGroups(groups: unknown[] | undefined, nodeNames: string[]): PreparedGroup[] | null {
  if (!groups?.length) return null

  const knownMembers = new Set(nodeNames)
  for (const item of groups) {
    if (item && typeof item === 'object') {
      const name = asString((item as Record<string, unknown>).name)
      if (name) knownMembers.add(name)
    }
  }

  const prepared: PreparedGroup[] = []
  for (const item of groups) {
    if (!item || typeof item !== 'object') continue
    const group = item as Record<string, unknown>
    const name = asString(group.name)
    const type = asString(group.type)?.toLowerCase()
    if (!name || !type) continue
    const members = asStringList(group.proxies).filter(
      (member) => knownMembers.has(member) || BUILTIN.has(member),
    )
    const includeAll =
      group['include-all'] === true ||
      group['include-all-proxies'] === true ||
      (members.length === 0 && asStringList(group.use).length > 0)
    if (members.length === 0 && !includeAll) continue
    prepared.push({
      name,
      type,
      members,
      includeAll,
      filter: asString(group.filter) ?? asString(group['policy-regex-filter']),
      url: asString(group.url),
      interval: asNumber(group.interval),
      tolerance: asNumber(group.tolerance),
      timeout: asNumber(group.timeout),
      hidden: group.hidden === true,
      icon: asString(group.icon),
    })
  }
  return prepared
}

const SURGE_STYLE_TYPES = new Set(['select', 'url-test', 'smart', 'fallback', 'load-balance'])

/** Surge / Surfboard / Loon `[Proxy Group]` lines. Null means the source has no groups, so the caller synthesizes PROXY/AUTO. */
export function formatSurgeStyleGroups(
  groups: unknown[] | undefined,
  nodeNames: string[],
  options?: {
    requireHttpTestUrl?: boolean
    settings?: Pick<OutputSettings, 'urlTestUrl' | 'urlTestInterval'>
  },
): string[] | null {
  const prepared = prepareGroups(groups, nodeNames)
  if (!prepared) return null

  const fallbackUrl = options?.settings?.urlTestUrl ?? URL_TEST_URL
  const fallbackInterval = options?.settings?.urlTestInterval ?? URL_TEST_INTERVAL_SEC
  const lines: string[] = []
  for (const group of prepared) {
    const type = group.type === 'smart' ? 'url-test' : group.type
    if (!SURGE_STYLE_TYPES.has(group.type)) continue
    const parts = [type, ...group.members]
    if (group.includeAll) parts.push('include-all-proxies=true')
    if (group.filter) parts.push(`policy-regex-filter=${group.filter}`)
    if (type === 'url-test' || type === 'fallback') {
      const url = options?.requireHttpTestUrl
        ? toHttpTestUrl(group.url, fallbackUrl)
        : (group.url ?? fallbackUrl)
      parts.push(`url=${url}`)
      parts.push(`interval=${group.interval ?? fallbackInterval}`)
      if (type === 'url-test' && group.tolerance !== undefined) parts.push(`tolerance=${group.tolerance}`)
      if (group.timeout !== undefined) parts.push(`timeout=${group.timeout}`)
    }
    if (group.hidden) parts.push('hidden=true')
    lines.push(`${group.name} = ${parts.join(', ')}`)
  }
  return lines
}

const QUANX_TYPES: Record<string, string> = {
  select: 'static',
  'url-test': 'url-latency-benchmark',
  smart: 'url-latency-benchmark',
  fallback: 'available',
  'load-balance': 'round-robin',
}

/** Quantumult X `[policy]` lines. Null means the source has no groups. */
export function formatQuanxPolicies(
  groups: unknown[] | undefined,
  nodeNames: string[],
  settings?: Pick<OutputSettings, 'urlTestInterval'>,
): string[] | null {
  const prepared = prepareGroups(groups, nodeNames)
  if (!prepared) return null

  const fallbackInterval = settings?.urlTestInterval ?? URL_TEST_INTERVAL_SEC
  const lines: string[] = []
  for (const group of prepared) {
    const type = QUANX_TYPES[group.type]
    if (!type) continue
    const parts = [`${type}=${group.name}`, ...group.members]
    if (group.includeAll || group.filter) parts.push(`server-tag-regex=${group.filter ?? '.*'}`)
    if (type === 'url-latency-benchmark' || type === 'available') {
      parts.push(`check-interval=${group.interval ?? fallbackInterval}`)
      if (type === 'url-latency-benchmark' && group.tolerance !== undefined) {
        parts.push(`tolerance=${group.tolerance}`)
      }
    }
    if (group.icon) parts.push(`img-url=${group.icon}`)
    lines.push(parts.join(', '))
  }
  return lines
}
