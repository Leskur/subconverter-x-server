import { parse as parseYaml } from 'yaml'
import type { ConvertInput, ConvertResult } from './types.js'
import { formatProxies, type FormatExtras } from './format.js'
import { ingestSubscription, type IngestOptions } from './ingest.js'
import { parseSubscription } from './parse.js'
import { resolveClashExtras } from '../rules/merge.js'
import { expandRulesetRefs } from '../rules/ruleset.js'
import { rulesStore } from '../rules/store.js'
import { outputSettingsStore } from '../output-settings/store.js'
import { subscriptionStore } from '../subscription/store.js'
import { templateStore } from './templates.js'
import { resolveManagedConfigInterval } from './constants.js'

const CLASH_SKIP_KEYS = new Set(['proxies', 'proxy-groups', 'rules'])

interface ClashTemplateExtras {
  topLevel: Record<string, unknown>
  proxyGroups: unknown[]
}

async function loadClashTemplate(): Promise<ClashTemplateExtras> {
  try {
    const raw = await templateStore.get()
    const doc = parseYaml(raw)
    if (!doc || typeof doc !== 'object') return { topLevel: {}, proxyGroups: [] }
    const record = doc as Record<string, unknown>
    const topLevel: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(record)) {
      if (!CLASH_SKIP_KEYS.has(key)) topLevel[key] = value
    }
    const proxyGroups = Array.isArray(record['proxy-groups']) ? record['proxy-groups'] : []
    return { topLevel, proxyGroups }
  } catch {
    return { topLevel: {}, proxyGroups: [] }
  }
}

export type ConvertOptions = IngestOptions

export async function convertSubscription(
  input: ConvertInput,
  options: ConvertOptions = {},
): Promise<ConvertResult> {
  const client = input.outputClient

  const body = await ingestSubscription(input.subscriptionUrl, {
    ...options,
    incomingHeaders: input.incomingHeaders,
    fetchUserAgent: input.fetchUserAgent,
  })
  const { format, nodes, proxyGroups, rules, topLevel, clashSource } = parseSubscription(body)
  const nodePayload = clashSource && !('proxy-groups' in clashSource) && !('rules' in clashSource)

  if (nodes.length === 0 && !(client === 'clash' && clashSource)) {
    throw new Error('No supported proxy nodes found in subscription')
  }

  const rulesConfig = client === 'clash' && clashSource
    ? (await rulesStore.getOverride()) ?? (nodePayload ? await rulesStore.getDefault() : null)
    : await rulesStore.get()
  const rulesForMerge = rulesConfig
    ? { ...rulesConfig, rules: await expandRulesetRefs(rulesConfig.rules) }
    : null

  let resolvedTopLevel = topLevel
  let resolvedProxyGroups = proxyGroups
  // Clash 模板仅补 Clash 输出所需的 topLevel / proxy-groups
  if (
    client === 'clash' &&
    (!clashSource || nodePayload)
  ) {
    const tmpl = await loadClashTemplate()
    resolvedTopLevel = { ...tmpl.topLevel, ...resolvedTopLevel }
    if (!clashSource && (!resolvedProxyGroups || resolvedProxyGroups.length === 0)) {
      resolvedProxyGroups = tmpl.proxyGroups
    }
  }

  const clashOutputOverrides = client === 'clash' && clashSource
    ? await outputSettingsStore.getOverrides()
    : undefined
  const extras: FormatExtras = {
    clashExtras: resolveClashExtras(rulesForMerge, {
      source: client === 'clash' ? clashSource : undefined,
      proxyGroups: resolvedProxyGroups,
      rules,
      topLevel: resolvedTopLevel,
    }),
    outputSettings: clashOutputOverrides === undefined ? await outputSettingsStore.get() : undefined,
    clashOutputOverrides,
  }

  const subConfig = await subscriptionStore.get()
  const formatted = formatProxies(nodes, client, extras, input.managedConfigUrl, subConfig.updateInterval)

  return {
    body: formatted.body,
    headers: client === 'clash'
      ? { 'profile-update-interval': String(Math.max(1, Math.ceil(resolveManagedConfigInterval(subConfig.updateInterval) / 3600))) }
      : undefined,
    contentType: formatted.contentType,
    client,
    nodeCount: client === 'clash' && Array.isArray(clashSource?.proxies) ? clashSource.proxies.length : nodes.length,
    emittedCount: formatted.emittedCount,
    format,
    proxyGroupCount: extras.clashExtras?.proxyGroups?.length,
    ruleCount: extras.clashExtras?.rules?.length,
  }
}
