import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { formatSurgeProxies } from '../src/formatters/surge.js'
import { formatProxies } from '../src/core/format.js'
import type { ProxyNode } from '../src/core/types.js'

const nodes: ProxyNode[] = [
  {
    type: 'shadowsocks',
    name: 'SS-HK',
    server: '1.2.3.4',
    port: 8388,
    method: 'chacha20-ietf-poly1305',
    password: 'secret',
    plugin: 'obfs',
    pluginOpts: { mode: 'http', host: 'www.bing.com' },
  },
  {
    type: 'vmess',
    name: 'VMESS-JP',
    server: 'jp.example.com',
    port: 443,
    uuid: '0233d11c-15a4-47d3-ade3-48ffca0ce119',
    cipher: 'aes-128-gcm',
    network: 'ws',
    tls: true,
    sni: 'jp.example.com',
    host: 'jp.example.com',
    path: '/ws',
  },
  {
    type: 'trojan',
    name: 'TROJAN-US',
    server: 'us.example.com',
    port: 443,
    password: 'trojan-pwd',
    sni: 'us.example.com',
    network: 'ws',
    path: '/trojan',
    host: 'us.example.com',
  },
  {
    type: 'hysteria2',
    name: 'HY2',
    server: 'hy2.example.com',
    port: 443,
    password: 'hy2-pwd',
    sni: 'hy2.example.com',
    obfs: 'salamander',
    obfsPassword: 'obfs-secret',
  },
  {
    type: 'vless',
    name: 'VLESS-SKIP',
    server: 'vless.example.com',
    port: 443,
    uuid: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
  },
]

describe('formatSurgeProxies', () => {
  it('emits Surge INI sections and proxy lines', () => {
    const body = formatSurgeProxies(nodes.slice(0, 4), 'https://example.com/sub', {
      rules: ['DOMAIN-SUFFIX,google.com,PROXY', 'MATCH,PROXY'],
    })

    assert.match(body, /^#!MANAGED-CONFIG https:\/\/example\.com\/sub interval=43200 strict=false/m)
    assert.match(body, /\[General\]/)
    assert.match(body, /dns-server = 223\.5\.5\.5, 119\.29\.29\.29/)
    assert.doesNotMatch(body, /enhanced-mode-by-rule/)

    assert.match(
      body,
      /SS-HK = ss, 1\.2\.3\.4, 8388, encrypt-method=chacha20-ietf-poly1305, password=secret, udp-relay=true, obfs=http, obfs-host=www\.bing\.com/,
    )
    assert.match(
      body,
      /VMESS-JP = vmess, jp\.example\.com, 443, username=0233d11c-15a4-47d3-ade3-48ffca0ce119, udp-relay=true, encrypt-method=aes-128-gcm, ws=true, ws-path=\/ws, ws-headers=Host:jp\.example\.com, tls=true, sni=jp\.example\.com, vmess-aead=true/,
    )
    assert.match(
      body,
      /TROJAN-US = trojan, us\.example\.com, 443, password=trojan-pwd, udp-relay=true, sni=us\.example\.com, ws=true, ws-path=\/trojan, ws-headers=Host:us\.example\.com, skip-cert-verify=false/,
    )
    assert.match(
      body,
      /HY2 = hysteria2, hy2\.example\.com, 443, password=hy2-pwd, sni=hy2\.example\.com, salamander-password=obfs-secret/,
    )

    assert.match(body, /\[Proxy Group\]/)
    assert.match(body, /PROXY = select, AUTO, SS-HK, VMESS-JP, TROJAN-US, HY2/)
    assert.match(body, /FINAL,PROXY/)
    assert.doesNotMatch(body, /MATCH,PROXY/)
  })
})

describe('formatProxies(surge)', () => {
  it('routes surge to INI and filters unsupported protocols', () => {
    const result = formatProxies(nodes, 'surge')
    assert.equal(result.contentType, 'text/plain; charset=utf-8')
    assert.equal(result.emittedCount, 4)
    assert.match(result.body, /\[Proxy\]/)
    assert.doesNotMatch(result.body, /VLESS-SKIP/)
    assert.doesNotMatch(result.body, /^proxies:/m)
  })
})

describe('formatProxies(surfboard)', () => {
  it('maps Clash proxy-groups onto Surfboard [Proxy Group] lines', () => {
    const result = formatProxies(
      [
        {
          type: 'shadowsocks',
          name: 'HK',
          server: 'example.com',
          port: 8388,
          method: 'aes-128-gcm',
          password: 'secret',
        },
        {
          type: 'trojan',
          name: 'US',
          server: 'us.example.com',
          port: 443,
          password: 'pass',
        },
      ],
      'surfboard',
      {
        clashExtras: {
          proxyGroups: [
            { name: '选择', type: 'select', proxies: ['HK', 'US', 'DIRECT'] },
            {
              name: '测速',
              type: 'url-test',
              proxies: ['HK', 'US'],
              url: 'https://www.gstatic.com/generate_204',
              interval: 900,
              tolerance: 50,
            },
            { name: '回退', type: 'fallback', proxies: ['US', 'HK'], url: 'http://cp.cloudflare.com/generate_204' },
            { name: '机场', type: 'select', proxies: [], use: ['provider'], filter: 'HK|US' },
          ],
          rules: ['DOMAIN-SUFFIX,google.com,选择', 'MATCH,选择'],
        },
      },
    )

    assert.match(result.body, /选择 = select, HK, US, DIRECT/)
    assert.match(
      result.body,
      /测速 = url-test, HK, US, url=http:\/\/www\.gstatic\.com\/generate_204, interval=900, tolerance=50/,
    )
    assert.match(result.body, /回退 = fallback, US, HK, url=http:\/\/cp\.cloudflare\.com\/generate_204, interval=300/)
    assert.match(result.body, /机场 = select, include-all-proxies=true, policy-regex-filter=HK\|US/)
    assert.doesNotMatch(result.body, /^PROXY = /m)
    assert.match(result.body, /FINAL,选择/)
  })

  it('does not add a duplicate PROXY group when the source already has one', () => {
    const result = formatProxies(
      [
        {
          type: 'shadowsocks',
          name: 'HK',
          server: 'example.com',
          port: 8388,
          method: 'aes-128-gcm',
          password: 'secret',
        },
      ],
      'surfboard',
      {
        clashExtras: {
          proxyGroups: [{ name: 'PROXY', type: 'select', proxies: ['HK', 'DIRECT'] }],
          rules: ['MATCH,PROXY'],
        },
      },
    )
    assert.match(result.body, /^PROXY = select, HK, DIRECT/m)
    assert.equal([...result.body.matchAll(/^PROXY = /gm)].length, 1)
  })

  it('emits VLESS with Surge-style parameters', () => {
    const vlessNodes: ProxyNode[] = [
      {
        type: 'vless',
        name: 'VLESS-WS',
        server: 'vl.example.com',
        port: 443,
        uuid: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
        network: 'ws',
        security: 'tls',
        sni: 'vl.example.com',
        host: 'cdn.example.com',
        path: '/vless',
      },
      {
        type: 'vless',
        name: 'VLESS-REALITY',
        server: '203.0.113.10',
        port: 443,
        uuid: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
        security: 'reality',
        sni: 'cover.example',
        flow: 'xtls-rprx-vision',
        realityPublicKey: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        realityShortId: 'abcd',
      },
    ]
    const result = formatProxies(vlessNodes, 'surfboard')
    assert.equal(result.emittedCount, 2)
    assert.match(
      result.body,
      /VLESS-WS = vless, vl\.example\.com, 443, username=aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee, udp-relay=true, tls=true, sni=vl\.example\.com, ws=true, ws-path=\/vless, ws-headers=Host:cdn\.example\.com/,
    )
    assert.match(
      result.body,
      /VLESS-REALITY = vless, 203\.0\.113\.10, 443, username=aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee, udp-relay=true, reality-public-key=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA, reality-short-id=abcd, sni=cover\.example, flow=xtls-rprx-vision/,
    )
  })
})
