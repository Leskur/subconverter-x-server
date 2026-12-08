import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import assert from 'node:assert/strict'
import { parse, stringify } from 'yaml'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import app from '../src/app.js'
import { parseSubscription } from '../src/core/parse.js'
import { formatClashProxies } from '../src/formatters/clash.js'
import { validateClashConfig } from '../src/core/clash-validation.js'
import { rulesStore, FileRulesStore } from '../src/rules/store.js'
import { outputSettingsStore, FileOutputSettingsStore, defaultOutputSettings } from '../src/output-settings/store.js'
import { subscriptionStore } from '../src/subscription/store.js'
import { templateStore } from '../src/core/templates.js'
import type { RulesConfig } from '../src/rules/types.js'
import type { OutputSettingsInput } from '../src/output-settings/types.js'

const node = { name: 'HK', type: 'ss', server: 'example.com', port: 8388, cipher: 'aes-128-gcm', password: 'secret' }
const defaults: RulesConfig = { rules: ['GEOIP,CN,DIRECT', 'MATCH,PROXY'], rulesMerge: 'replace' }

describe('Clash conversion', () => {
  let source: string
  let overrides: OutputSettingsInput
  let ruleOverride: RulesConfig | null
  let interval: 'auto' | number

  beforeEach(() => {
    overrides = {}
    ruleOverride = null
    interval = 'auto'
    mock.method(globalThis, 'fetch', async () => new Response(source))
    mock.method(rulesStore, 'getOverride', async () => ruleOverride)
    mock.method(rulesStore, 'get', async () => ruleOverride ?? defaults)
    mock.method(rulesStore, 'getDefault', async () => defaults)
    mock.method(outputSettingsStore, 'getOverrides', async () => overrides)
    mock.method(outputSettingsStore, 'get', async () => ({ ...defaultOutputSettings(), ...overrides }))
    mock.method(subscriptionStore, 'get', async () => ({ updateInterval: interval }))
    mock.method(templateStore, 'get', async () => templateStore.getDefault())
  })
  afterEach(() => mock.restoreAll())

  async function request(config: Record<string, unknown> | string, target = 'clash'): Promise<Response> {
    source = typeof config === 'string' ? config : stringify(config)
    return app.request(`/sub?url=https%3A%2F%2Fexample.com%2Fsubscription&target=${target}`)
  }

  async function convert(config: Record<string, unknown> | string): Promise<Record<string, any>> {
    const response = await request(config)
    const body = await response.text()
    assert.equal(response.status, 200, body)
    return parse(body)
  }

  it('preserves complete known and future proxy options without normalizing them', async () => {
    const proxies = [
      { ...node, udp: false, plugin: 'v2ray-plugin', 'plugin-opts': { mode: 'websocket', tls: true, path: '/ss', host: 'cdn.example.com', mux: false } },
      { name: 'VMess', type: 'vmess', server: 'vm.example.com', port: 443, uuid: 'id', network: 'grpc', tls: true, 'skip-cert-verify': true, 'grpc-opts': { 'grpc-service-name': 'vm-service', 'grpc-user-agent': 'custom', 'max-connections': 2 }, 'dialer-proxy': 'HK' },
      { name: 'Trojan', type: 'trojan', server: 'tr.example.com', port: 443, password: 'pass', network: 'grpc', 'grpc-opts': { 'grpc-service-name': 'tr-service' }, 'skip-cert-verify': true, 'interface-name': 'Ethernet', 'routing-mark': 100 },
      { name: 'VLESS', type: 'vless', server: 'vl.example.com', port: 443, uuid: 'id', udp: false, tls: true, network: 'xhttp', 'xhttp-opts': { path: '/vl', mode: 'auto', host: 'cdn.example.com' }, 'packet-encoding': 'xudp', 'skip-cert-verify': true, 'reality-opts': { 'public-key': 'key', 'short-id': '1234', 'support-x25519mlkem768': true }, smux: { enabled: true } },
      { name: 'WS', type: 'vmess', server: 'ws.example.com', port: 443, uuid: 'id', network: 'ws', 'ws-opts': { path: '/ws', headers: { Host: 'cdn.example.com', 'X-Custom': 'keep' }, 'max-early-data': 2048, 'early-data-header-name': 'Sec-WebSocket-Protocol' } },
      { name: 'HY2', type: 'hysteria2', server: 'hy.example.com', port: 443, password: 'pass', ports: '443-8443', 'hop-interval': 20, up: '30 Mbps', down: '100 Mbps', alpn: ['h3'], 'fingerprint': 'cert', 'disable-mtu-discovery': true },
      { name: 'Future', type: 'future-protocol', server: 'new.example.com', port: 443, 'new-options': { enabled: true } },
      { name: 'Local', type: 'direct', 'interface-name': 'Ethernet' },
    ]
    const result = await convert({ proxies, 'proxy-groups': [{ name: '选择', type: 'select', proxies: proxies.map((p) => p.name) }], rules: ['MATCH,选择'] })
    assert.deepEqual(result.proxies, proxies)
    assert.equal(result.proxies.length, proxies.length)
  })

  it('preserves groups, DNS, rules and top-level features when there is no saved override', async () => {
    const config = {
      'mixed-port': 7899, mode: 'rule', ipv6: true,
      dns: { enable: false, nameserver: ['https://dns.example.com/dns-query'], 'enhanced-mode': 'fake-ip', 'fake-ip-filter': ['*.lan'], 'nameserver-policy': { '+.example.com': ['system'] } },
      tun: { enable: true, stack: 'mixed', 'auto-route': true },
      sniffer: { enable: true, sniff: { TLS: { ports: [443] } } },
      hosts: { 'example.local': '192.168.1.1' },
      profile: { 'store-selected': false, 'store-fake-ip': true },
      proxies: [node],
      'proxy-providers': { airport: { type: 'http', url: 'https://example.com/provider', interval: 3600 } },
      'rule-providers': { ads: { type: 'http', behavior: 'domain', url: 'https://example.com/ads', path: './ads.yaml', interval: 3600 } },
      'proxy-groups': [
        { name: 'PROXY', type: 'select', proxies: ['HK', 'DIRECT'], icon: 'https://example.com/icon.png' },
        { name: '测速', type: 'url-test', proxies: [], use: ['airport'], filter: 'HK', url: 'https://example.com/check', interval: 900, tolerance: 100, lazy: false },
        { name: '回退', type: 'fallback', proxies: ['HK'], interval: 600, url: 'https://example.com/fallback' },
        { name: '均衡', type: 'load-balance', use: ['airport'], strategy: 'consistent-hashing', url: 'https://example.com/check' },
      ],
      rules: ['RULE-SET,ads,REJECT', 'DOMAIN-SUFFIX,example.com,测速', 'MATCH,PROXY'],
    }
    assert.deepEqual(await convert(config), config)
  })

  it('accepts provider-only configs and preserves dynamic groups with empty proxies', async () => {
    const config = {
      'proxy-providers': { airport: { type: 'http', url: 'https://example.com/provider', interval: 3600 } },
      'proxy-groups': [{ name: '选择', type: 'select', proxies: [], use: ['airport'], 'include-all-providers': true }],
      rules: ['MATCH,选择'],
    }
    const result = await convert(config)
    assert.deepEqual(result['proxy-providers'], config['proxy-providers'])
    assert.deepEqual(result['proxy-groups'], config['proxy-groups'])
    assert.deepEqual(result.proxies, [])
    assert.deepEqual(result.rules, config.rules)
    assert.equal((await request(config, 'surge')).status, 400)
  })

  it('translates a complete profile with its own groups and rules', async () => {
    const config = {
      proxies: [node],
      dns: { nameserver: ['1.1.1.1'] },
      'proxy-groups': [
        { name: '选择', type: 'select', proxies: ['HK', 'DIRECT'] },
        { name: '测速', type: 'url-test', proxies: ['HK'], url: 'https://example.com/check', interval: 900 },
      ],
      rules: ['DOMAIN-SUFFIX,example.com,选择', 'MATCH,选择'],
    }
    const surfboard = await (await request(config, 'surfboard')).text()
    assert.match(surfboard, /dns-server = 1.1.1.1/)
    assert.match(surfboard, /选择 = select, HK, DIRECT/)
    assert.match(surfboard, /测速 = url-test, HK, url=http:\/\/example.com\/check, interval=900/)
    assert.match(surfboard, /FINAL,选择/)
    assert.doesNotMatch(surfboard, /GEOIP,CN,DIRECT/)
    assert.doesNotMatch(surfboard, /^PROXY = /m)

    const surge = await (await request(config, 'surge')).text()
    assert.match(surge, /测速 = url-test, HK, url=https:\/\/example.com\/check, interval=900/)
    assert.match(surge, /FINAL,选择/)
    assert.doesNotMatch(surge, /^PROXY = /m)

    const loon = await (await request(config, 'loon')).text()
    assert.match(loon, /选择 = select, HK, DIRECT/)
    assert.match(loon, /FINAL,选择/)
    assert.doesNotMatch(loon, /PROXY = select/)

    const quanx = await (await request(config, 'quanx')).text()
    assert.match(quanx, /static=选择, HK, DIRECT/)
    assert.match(quanx, /url-latency-benchmark=测速, HK, check-interval=900/)
    assert.match(quanx, /final, 选择/)
    assert.doesNotMatch(quanx, /static=PROXY/)

    const groupedOnly = await (await request({
      proxies: [node],
      'proxy-groups': [{ name: '选择', type: 'select', proxies: ['HK', 'DIRECT'] }],
    }, 'surfboard')).text()
    assert.match(groupedOnly, /FINAL,选择/)
    assert.doesNotMatch(groupedOnly, /PROXY/)
  })

  it('builds provider-aware default groups for a provider payload without groups or rules', async () => {
    const result = await convert({ 'proxy-providers': { airport: { type: 'inline', payload: [node] } } })
    assert.deepEqual(result['proxy-groups'].map((g: any) => g.use), [['airport'], ['airport']])
    assert.deepEqual(result.rules, defaults.rules)
    assert.equal(result['mixed-port'], 7890)
  })

  it('does not overlay local DNS, url-test or rules onto a complete profile', async () => {
    overrides = { urlTestInterval: 120, dnsServer: '8.8.8.8' }
    ruleOverride = { rules: ['MATCH,DIRECT'], rulesMerge: 'replace' }
    const dns = { nameserver: ['https://dns.example.com/query'], fallback: ['1.1.1.1'] }
    const config = {
      proxies: [node], dns,
      'proxy-groups': [{ name: 'AUTO', type: 'url-test', proxies: ['HK'], url: 'https://example.com/check', interval: 900 }],
      rules: ['MATCH,AUTO'],
    }
    const result = await convert(config)
    assert.deepEqual(result.dns, dns)
    assert.equal(result['proxy-groups'][0].url, 'https://example.com/check')
    assert.equal(result['proxy-groups'][0].interval, 900)
    assert.deepEqual(result.rules, config.rules)
    assert.deepEqual((await convert({ ...config, rules: [] })).rules, [])
  })

  it('applies local rules and DNS when synthesizing a node list', async () => {
    overrides = { dnsServer: '8.8.8.8' }
    const result = await convert('ss://aes-128-gcm:password@example.com:8388#HK')
    assert.deepEqual(result.dns.nameserver, ['8.8.8.8'])
    assert.deepEqual(result.rules, defaults.rules)
    assert.deepEqual(result['proxy-groups'].map((g: { name: string }) => g.name), ['PROXY', 'AUTO'])
  })

  it('uses an HTTP update header rather than adding a nonexistent Mihomo profile field', async () => {
    let response = await request('ss://aes-128-gcm:password@example.com:8388#HK')
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('profile-update-interval'), '12')
    assert.equal(parse(await response.text()).profile, undefined)
    interval = 300
    response = await request({ proxies: [node], rules: ['MATCH,DIRECT'] })
    assert.equal(response.headers.get('profile-update-interval'), '1')
  })

  it('supports gRPC service names and TLS verification flags in URI subscriptions', async () => {
    const vmess = Buffer.from(JSON.stringify({ add: 'vm.example.com', port: 443, id: 'id', ps: 'VM', net: 'grpc', serviceName: 'vm-service', tls: 'tls', allowInsecure: true })).toString('base64')
    const result = await convert([
      `vmess://${vmess}`,
      'trojan://pass@tr.example.com:443?type=grpc&serviceName=tr-service&allowInsecure=1#TR',
      'vless://id@vl.example.com:443?type=grpc&serviceName=vl-service&security=tls&insecure=0&packet-encoding=xudp#VL',
    ].join('\n'))
    assert.deepEqual(result.proxies.map((p: any) => p['grpc-opts']['grpc-service-name']), ['vm-service', 'tr-service', 'vl-service'])
    assert.deepEqual(result.proxies.map((p: any) => p['skip-cert-verify']), [true, true, false])
    assert.equal(result.proxies[2]['packet-encoding'], 'xudp')
  })

  it('reports invalid references as conversion errors instead of serving unusable YAML', async () => {
    const response = await request({ proxies: [node], 'proxy-groups': [{ name: '选择', type: 'select', proxies: ['Missing'] }], rules: ['MATCH,选择'] })
    assert.equal(response.status, 400)
    assert.match((await response.json()).error, /unknown policy "Missing"/)
  })

  it('does not silently drop malformed source fields or unnamed proxies', async () => {
    for (const config of [
      { proxies: 'invalid' },
      { proxies: [node], 'proxy-groups': 'invalid' },
      { proxies: [{ ...node, name: undefined }], rules: ['MATCH,DIRECT'] },
      { proxies: [node], rules: 'invalid' },
      { proxies: [node], rules: [''] },
      { proxies: [node], 'proxy-providers': 'invalid' },
    ]) {
      const response = await request(config)
      assert.equal(response.status, 400, await response.text())
    }
  })

  it('accepts optional YAML collections explicitly set to null', async () => {
    const result = await convert({ proxies: [node], 'proxy-providers': null, 'rule-providers': null, 'proxy-groups': null, 'sub-rules': null, rules: null })
    assert.deepEqual(result.proxies, [node])
    assert.equal(result['proxy-providers'], null)
    assert.equal(result.rules, null)
  })
})

describe('Clash local reference validation', () => {
  it('accepts logical rules, modifiers, providers and nested sub-rules', () => {
    validateClashConfig({
      proxies: [node],
      'proxy-groups': [{ name: '选择', type: 'select', proxies: ['HK', 'DIRECT'] }],
      'rule-providers': { domains: { type: 'inline', behavior: 'domain', payload: ['+.example.com'] } },
      'sub-rules': {
        tcp: ['AND,((RULE-SET,domains),(NETWORK,TCP)),选择', 'SUB-RULE,(NETWORK,UDP),udp', 'MATCH,DIRECT'],
        udp: ['IP-CIDR,10.0.0.0/8,DIRECT,src,no-resolve', 'DOMAIN,example.com,PASS-RULE', 'MATCH,REJECT-DROP'],
      },
      rules: ['SUB-RULE,(NETWORK,TCP),tcp', 'OR,((RULE-SET,domains),(NOT,((NETWORK,UDP)))),选择', 'MATCH,GLOBAL'],
    })
  })

  const invalid: [string, Record<string, unknown>, RegExp][] = [
    ['duplicate nodes', { proxies: [node, node] }, /duplicate/],
    ['node/group collision', { proxies: [node], 'proxy-groups': [{ name: 'HK', type: 'select', proxies: ['DIRECT'] }] }, /duplicate/],
    ['unknown group node', { 'proxy-groups': [{ name: 'A', type: 'select', proxies: ['Missing'] }] }, /unknown policy/],
    ['group cycles', { 'proxy-groups': [{ name: 'A', type: 'select', proxies: ['B'] }, { name: 'B', type: 'select', proxies: ['A'] }] }, /A -> B -> A/],
    ['dialer cycles', { proxies: [{ ...node, 'dialer-proxy': 'A' }], 'proxy-groups': [{ name: 'A', type: 'select', proxies: ['HK'] }] }, /cycle/],
    ['missing dialer', { proxies: [{ ...node, 'dialer-proxy': 'Missing' }] }, /unknown policy/],
    ['missing provider', { 'proxy-groups': [{ name: 'A', type: 'select', use: ['Missing'] }] }, /unknown provider/],
    ['missing policy', { rules: ['MATCH,Missing'] }, /unknown policy/],
    ['missing rule provider', { rules: ['RULE-SET,Missing,DIRECT'] }, /unknown rule-provider/],
    ['missing nested rule provider', { rules: ['AND,((NETWORK,TCP),(RULE-SET,Missing)),DIRECT'] }, /unknown rule-provider/],
    ['missing sub-rule', { rules: ['SUB-RULE,(NETWORK,TCP),Missing'] }, /unknown sub-rule/],
    ['sub-rule cycles', { 'sub-rules': { a: ['SUB-RULE,(NETWORK,TCP),b'], b: ['SUB-RULE,(NETWORK,TCP),a'] } }, /sub-rule cycle/],
  ]
  for (const [name, config, error] of invalid) it(`rejects ${name}`, () => assert.throws(() => validateClashConfig(config), error))

  it('does not generate a default group with the same name as a source node', () => {
    const parsed = parseSubscription(stringify({ proxies: [{ ...node, name: 'AUTO' }, { ...node, name: 'PROXY' }] }))
    const output = parse(formatClashProxies(parsed.nodes, { source: parsed.clashSource, topLevel: parsed.topLevel }))
    assert.deepEqual(output['proxy-groups'], [])
    assert.equal(output.proxies.length, 2)
  })
})

describe('explicit Clash overrides on disk', () => {
  it('persists only edited output fields and restores source precedence after reset', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'subx-clash-'))
    try {
      const path = join(directory, 'output.yaml')
      const store = new FileOutputSettingsStore(path)
      assert.deepEqual(await store.getOverrides(), {})
      assert.deepEqual(await store.get(), defaultOutputSettings())
      await store.save({ urlTestInterval: 120 })
      assert.deepEqual(parse(await readFile(path, 'utf8')), { 'url-test-interval': 120 })
      assert.deepEqual(await store.getOverrides(), { urlTestInterval: 120 })
      await store.save({ dnsServer: '8.8.8.8' })
      assert.deepEqual(await store.getOverrides(), { urlTestInterval: 120, dnsServer: '8.8.8.8' })
      await store.reset()
      assert.deepEqual(await store.getOverrides(), {})
      const rules = new FileRulesStore(join(directory, 'rules.yaml'))
      assert.equal(await rules.getOverride(), null)
      await rules.save({ rules: ['MATCH,DIRECT'] })
      assert.deepEqual((await rules.getOverride())?.rules, ['MATCH,DIRECT'])
      await rules.reset()
      assert.equal(await rules.getOverride(), null)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })
})
