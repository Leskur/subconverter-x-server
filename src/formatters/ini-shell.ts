import type { ProxyNode } from '../core/types.js'
import type { ClashExtras } from '../core/extras.js'
import type { OutputSettings } from '../output-settings/types.js'
import type { UpdateIntervalMode } from '../subscription/types.js'
import {
  DEFAULT_DNS_SERVER,
  DEFAULT_SKIP_PROXY,
  resolveManagedConfigInterval,
  SURGE_STYLE_DEFAULT_RULES,
  URL_TEST_INTERVAL_SEC,
  URL_TEST_URL,
} from '../core/constants.js'
import { nameserverFromClash } from '../output-settings/apply.js'
import { formatSurgeStyleGroups } from './profile-groups.js'
import { surgeStyleProxyLine, type SurgeStyleTarget } from './surge-style-proxy.js'

export function managedConfigHeader(
  managedConfigUrl?: string,
  updateInterval?: UpdateIntervalMode,
): string[] {
  if (!managedConfigUrl) return []
  const intervalValue = resolveManagedConfigInterval(updateInterval)
  return [`#!MANAGED-CONFIG ${managedConfigUrl} interval=${intervalValue} strict=false`, '']
}

export function surgeStyleRuleLines(rules: string[] | undefined): string[] {
  if (!rules) return [...SURGE_STYLE_DEFAULT_RULES]
  return rules.map((rule) => rule.replace(/^MATCH,/i, 'FINAL,'))
}

export function defaultSurgeStyleProxyGroups(
  names: string[],
  settings?: Pick<OutputSettings, 'urlTestUrl' | 'urlTestInterval'>,
): string[] {
  const url = settings?.urlTestUrl ?? URL_TEST_URL
  const interval = settings?.urlTestInterval ?? URL_TEST_INTERVAL_SEC
  return [
    `PROXY = select, AUTO, ${names.join(', ')}`,
    `AUTO = url-test, ${names.join(', ')}, url=${url}, interval=${interval}`,
  ]
}

export interface SurgeStyleIniOptions {
  target: SurgeStyleTarget
  nodes: ProxyNode[]
  generalLines: string[]
  managedConfigUrl?: string
  extras?: ClashExtras
  updateInterval?: UpdateIntervalMode
  outputSettings?: OutputSettings
}

export function formatSurgeStyleIni(options: SurgeStyleIniOptions): string {
  const proxyLines: string[] = []
  const names: string[] = []
  for (const node of options.nodes) {
    const line = surgeStyleProxyLine(node, options.target)
    if (!line) continue
    proxyLines.push(line)
    names.push(node.name)
  }

  const profileGroups = formatSurgeStyleGroups(options.extras?.proxyGroups, names, {
    requireHttpTestUrl: options.target === 'surfboard',
    settings: options.outputSettings,
  })
  const groupLines = profileGroups ?? defaultSurgeStyleProxyGroups(names, options.outputSettings)
  const translating = Boolean(profileGroups?.length)
  const dnsServer = translating
    ? nameserverFromClash(options.extras?.topLevel) ?? DEFAULT_DNS_SERVER
    : (options.outputSettings?.dnsServer ?? DEFAULT_DNS_SERVER)
  const rules = options.extras?.rules
    ?? (profileGroups?.length
      ? [`MATCH,${profileGroups[0].slice(0, profileGroups[0].indexOf(' = '))}`]
      : undefined)

  return [
    ...managedConfigHeader(options.managedConfigUrl, options.updateInterval),
    '[General]',
    'loglevel = notify',
    `dns-server = ${dnsServer}`,
    `skip-proxy = ${DEFAULT_SKIP_PROXY}`,
    ...options.generalLines,
    '',
    '[Proxy]',
    ...proxyLines,
    '',
    '[Proxy Group]',
    ...groupLines,
    '',
    '[Rule]',
    ...surgeStyleRuleLines(rules),
  ].join('\n')
}

export function surgeDnsServerLine(settings?: Pick<OutputSettings, 'dnsServer'>): string {
  return `dns-server = ${settings?.dnsServer ?? DEFAULT_DNS_SERVER}`
}
