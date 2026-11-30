import { stringify } from 'yaml'
import type { ClashExtras } from '../rules/merge.js'
import type { OutputSettings } from '../output-settings/types.js'
import { parseDnsServers } from '../output-settings/apply.js'
import type { UpdateIntervalMode } from '../subscription/types.js'
import {
  DEFAULT_DNS_SERVER,
  URL_TEST_INTERVAL_SEC,
  URL_TEST_URL,
} from '../core/constants.js'
import type { Hysteria2Proxy, ProxyNode, RawProxy, ShadowsocksProxy, TrojanProxy, VlessProxy, VmessProxy } from '../core/types.js'
import { toClashPluginOpts } from '../utils/ss-plugin.js'
import { validateClashConfig } from '../core/clash-validation.js'

function vlessProxy(node: VlessProxy): Record<string, unknown> {
  const proxy: Record<string, unknown> = {
    name: node.name,
    type: 'vless',
    server: node.server,
    port: node.port,
    uuid: node.uuid,
    udp: true,
  }

  if (node.flow) proxy['flow'] = node.flow
  if (node.packetEncoding) proxy['packet-encoding'] = node.packetEncoding
  if (node.network) proxy['network'] = node.network
  if (node.security) proxy['tls'] = node.security === 'tls' || node.security === 'reality'
  if (node.sni) proxy['servername'] = node.sni
  if (node.fingerprint) proxy['client-fingerprint'] = node.fingerprint
  if (node.alpn) proxy['alpn'] = node.alpn.split(',')
  if (node.skipCertVerify !== undefined) proxy['skip-cert-verify'] = node.skipCertVerify
  if (node.network === 'ws') {
    proxy['ws-opts'] = {
      path: node.path || '/',
      headers: node.host ? { Host: node.host } : undefined,
    }
  }
  if (node.network === 'grpc' && (node.serviceName || node.path)) {
    proxy['grpc-opts'] = { 'grpc-service-name': node.serviceName || node.path }
  }
  if (node.security === 'reality' && node.realityPublicKey) {
    proxy['tls'] = true
    const realityOpts: Record<string, string> = {
      'public-key': node.realityPublicKey,
      'short-id': node.realityShortId || '',
    }
    if (node.realitySpiderX) realityOpts['spider-x'] = node.realitySpiderX
    proxy['reality-opts'] = realityOpts
  }

  return proxy
}

function shadowsocksProxy(node: ShadowsocksProxy): Record<string, unknown> {
  const proxy: Record<string, unknown> = {
    name: node.name,
    type: 'ss',
    server: node.server,
    port: node.port,
    cipher: node.method,
    password: node.password,
    udp: true,
  }

  if (node.plugin) proxy['plugin'] = node.plugin
  const pluginOpts = toClashPluginOpts(node.pluginOpts)
  if (pluginOpts) proxy['plugin-opts'] = pluginOpts

  return proxy
}

function vmessProxy(node: VmessProxy): Record<string, unknown> {
  const proxy: Record<string, unknown> = {
    name: node.name,
    type: 'vmess',
    server: node.server,
    port: node.port,
    uuid: node.uuid,
    alterId: node.alterId ?? 0,
    cipher: node.cipher ?? 'auto',
    udp: true,
  }

  if (node.network && node.network !== 'tcp') proxy['network'] = node.network
  if (node.tls) proxy['tls'] = true
  if (node.sni) proxy['servername'] = node.sni
  if (node.alpn) proxy['alpn'] = node.alpn.split(',')
  if (node.fingerprint) proxy['client-fingerprint'] = node.fingerprint
  if (node.skipCertVerify !== undefined) proxy['skip-cert-verify'] = node.skipCertVerify
  if (node.network === 'ws' && (node.host || node.path)) {
    proxy['ws-opts'] = {
      path: node.path || '/',
      headers: node.host ? { Host: node.host } : undefined,
    }
  }
  if (node.network === 'grpc' && (node.serviceName || node.path)) {
    proxy['grpc-opts'] = { 'grpc-service-name': node.serviceName || node.path }
  }

  return proxy
}

function hysteria2Proxy(node: Hysteria2Proxy): Record<string, unknown> {
  const proxy: Record<string, unknown> = {
    name: node.name,
    type: 'hysteria2',
    server: node.server,
    port: node.port,
    password: node.password,
  }

  if (node.sni) proxy['sni'] = node.sni
  if (node.insecure) proxy['skip-cert-verify'] = true
  if (node.obfs) proxy['obfs'] = node.obfs
  if (node.obfsPassword) proxy['obfs-password'] = node.obfsPassword

  return proxy
}

function trojanProxy(node: TrojanProxy): Record<string, unknown> {
  const proxy: Record<string, unknown> = {
    name: node.name,
    type: 'trojan',
    server: node.server,
    port: node.port,
    password: node.password,
    udp: true,
  }

  if (node.sni) proxy['sni'] = node.sni
  if (node.alpn) proxy['alpn'] = node.alpn.split(',')
  if (node.fingerprint) proxy['client-fingerprint'] = node.fingerprint
  if (node.skipCertVerify !== undefined) proxy['skip-cert-verify'] = node.skipCertVerify
  if (node.network) proxy['network'] = node.network
  if (node.network === 'ws' && (node.host || node.path)) {
    proxy['ws-opts'] = { path: node.path || '/', headers: node.host ? { Host: node.host } : undefined }
  }
  if (node.network === 'grpc' && (node.serviceName || node.path)) {
    proxy['grpc-opts'] = { 'grpc-service-name': node.serviceName || node.path }
  }

  return proxy
}

export function formatClashProxies(
  nodes: ProxyNode[],
  extras?: ClashExtras,
  _updateInterval?: UpdateIntervalMode,
  outputSettings?: Partial<OutputSettings>,
): string {
  const source = extras?.source
  if (source?.proxies != null && !Array.isArray(source.proxies)) {
    throw new Error('Invalid Clash config: proxies must be an array')
  }
  if (source?.['proxy-groups'] != null && !Array.isArray(source['proxy-groups'])) {
    throw new Error('Invalid Clash config: proxy-groups must be an array')
  }
  const proxies = (source?.proxies as unknown[] | undefined) ?? nodes.map((node) => {
    switch (node.type) {
      case 'vless':
        return vlessProxy(node)
      case 'shadowsocks':
        return shadowsocksProxy(node)
      case 'trojan':
        return trojanProxy(node)
      case 'vmess':
        return vmessProxy(node)
      case 'hysteria2':
        return hysteria2Proxy(node)
      case 'raw':
        return (node as RawProxy).raw
    }
  })

  const nodeNames = proxies.flatMap((proxy) =>
    proxy && typeof proxy === 'object' && typeof (proxy as Record<string, unknown>).name === 'string'
      ? [(proxy as Record<string, unknown>).name as string]
      : [],
  )

  const fillProxies = (group: unknown): unknown => {
    // Empty source groups can intentionally use providers or include-all; never fill them.
    if (source) return group
    if (!group || typeof group !== 'object') return group
    const g = group as Record<string, unknown>
    const proxies = g['proxies']
    if (Array.isArray(proxies) && proxies.length === 0) {
      if (g['name'] === 'PROXY') {
        return { ...g, proxies: ['AUTO', ...nodeNames] }
      }
      return { ...g, proxies: [...nodeNames] }
    }
    // Inject AUTO into PROXY group if missing
    if (g['name'] === 'PROXY' && Array.isArray(proxies) && !proxies.includes('AUTO')) {
      return { ...g, proxies: ['AUTO', ...proxies] }
    }
    return g
  }

  const applyUrlTest = (group: unknown): unknown => {
    if (!group || typeof group !== 'object') return group
    const g = group as Record<string, unknown>
    if (g['type'] !== 'url-test') return group
    return {
      ...g,
      ...(outputSettings?.urlTestUrl !== undefined ? { url: outputSettings.urlTestUrl } : {}),
      ...(outputSettings?.urlTestInterval !== undefined ? { interval: outputSettings.urlTestInterval } : {}),
    }
  }

  const subscriptionGroups = extras?.proxyGroups ?? []
  const subscriptionGroupNames = new Set(
    subscriptionGroups
      .filter((g): g is Record<string, unknown> => !!g && typeof g === 'object')
      .map((g) => g['name'])
      .filter((n): n is string => typeof n === 'string'),
  )

  const defaultGroups: unknown[] = []
  const generateGroups = !source || (!('proxy-groups' in source) && !('rules' in source))
  const providerNames = Object.keys((extras?.topLevel?.['proxy-providers'] ?? {}) as object)
  const providerUse = providerNames.length ? { use: providerNames } : {}
  if (generateGroups && !subscriptionGroupNames.has('AUTO') && !nodeNames.includes('AUTO')) {
    defaultGroups.push({
      name: 'AUTO',
      type: 'url-test',
      url: outputSettings?.urlTestUrl ?? URL_TEST_URL,
      interval: outputSettings?.urlTestInterval ?? URL_TEST_INTERVAL_SEC,
      proxies: nodeNames,
      ...providerUse,
    })
  }
  if (generateGroups && !subscriptionGroupNames.has('PROXY') && !nodeNames.includes('PROXY')) {
    defaultGroups.push({ name: 'PROXY', type: 'select', proxies: [...new Set(['AUTO', ...nodeNames])], ...providerUse })
  }

  const groups = [...subscriptionGroups.map((g) => applyUrlTest(fillProxies(g))), ...defaultGroups]

  const topLevel = { ...(extras?.topLevel ?? {}) }
  const existingDns =
    topLevel.dns && typeof topLevel.dns === 'object' && !Array.isArray(topLevel.dns)
      ? { ...(topLevel.dns as Record<string, unknown>) }
      : {}
  delete topLevel.dns

  const nameserver = parseDnsServers(outputSettings?.dnsServer ?? DEFAULT_DNS_SERVER)
  const applyDns = !source || outputSettings?.dnsServer !== undefined
  const dns =
    applyDns && nameserver.length > 0
      ? { enable: true, ...existingDns, nameserver }
      : source?.dns

  // dns 放在通用顶层字段之后、proxies 之前，避免落到文件末尾
  const output: Record<string, unknown> = {
    ...source,
    ...topLevel,
    ...(dns !== undefined ? { dns } : {}),
    proxies,
    'proxy-groups': groups,
  }
  if (extras?.rules !== undefined) {
    output.rules = extras.rules
  }

  validateClashConfig(output)
  return stringify(output)
}
