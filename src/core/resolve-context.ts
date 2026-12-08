import { parse as parseYaml } from 'yaml'
import type { ClientType } from './types.js'
import type { FormatExtras } from './format.js'
import { resolveClashExtras, type ClashExtras } from './extras.js'
import { expandRulesetRefs } from '../rules/ruleset.js'
import { rulesStore } from '../rules/store.js'
import { outputSettingsStore } from '../output-settings/store.js'
import { subscriptionStore } from '../subscription/store.js'
import { templateStore } from './templates.js'
import type { UpdateIntervalMode } from '../subscription/types.js'

const CLASH_SKIP_KEYS = new Set(['proxies', 'proxy-groups', 'rules'])

export interface ParsedSubscriptionSlice {
  proxyGroups?: unknown[]
  rules?: string[]
  topLevel?: Record<string, unknown>
  clashSource?: Record<string, unknown>
}

export interface ConvertContext {
  extras: FormatExtras
  updateInterval: UpdateIntervalMode
  clashSource?: Record<string, unknown>
}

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

/** Local rules only apply when synthesizing a node list. Complete profiles keep source rules. */
async function resolveRulesForMerge(synthesize: boolean) {
  if (!synthesize) return null
  const rulesConfig = await rulesStore.get()
  return { ...rulesConfig, rules: await expandRulesetRefs(rulesConfig.rules) }
}

async function resolveTemplateLayers(
  client: ClientType,
  clashSource: Record<string, unknown> | undefined,
  nodePayload: boolean,
  slice: ParsedSubscriptionSlice,
): Promise<Pick<ClashExtras, 'proxyGroups' | 'topLevel'>> {
  let topLevel = slice.topLevel
  let proxyGroups = slice.proxyGroups

  if (client === 'clash' && (!clashSource || nodePayload)) {
    const tmpl = await loadClashTemplate()
    topLevel = { ...tmpl.topLevel, ...topLevel }
    if (!clashSource && (!proxyGroups || proxyGroups.length === 0)) {
      proxyGroups = tmpl.proxyGroups
    }
  }

  return { topLevel, proxyGroups }
}

/** Load rules / template / output-settings / subscription prefs for formatting. */
export async function resolveConvertContext(
  client: ClientType,
  slice: ParsedSubscriptionSlice,
): Promise<ConvertContext> {
  const clashSource = slice.clashSource
  const nodePayload = Boolean(clashSource && !('proxy-groups' in clashSource) && !('rules' in clashSource))
  const synthesize = !clashSource || nodePayload

  const [rulesForMerge, layers, outputSettings, subConfig] = await Promise.all([
    resolveRulesForMerge(synthesize),
    resolveTemplateLayers(client, clashSource, nodePayload, slice),
    synthesize ? outputSettingsStore.get() : Promise.resolve(undefined),
    subscriptionStore.get(),
  ])

  const extras: FormatExtras = {
    clashExtras: resolveClashExtras(rulesForMerge, {
      source: client === 'clash' ? clashSource : undefined,
      proxyGroups: layers.proxyGroups,
      rules: slice.rules,
      topLevel: layers.topLevel,
    }),
    outputSettings,
  }

  return {
    extras,
    updateInterval: subConfig.updateInterval,
    clashSource,
  }
}
