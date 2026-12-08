import type { RulesConfig } from '../rules/types.js'

/** Shared groups/rules/top-level carried into formatters; Clash source bypasses ProxyNode. */
export interface ClashExtras {
  source?: Record<string, unknown>
  proxyGroups?: unknown[]
  rules?: string[]
  topLevel?: Record<string, unknown>
}

export function resolveClashExtras(
  rulesConfig: RulesConfig | null | undefined,
  subscription?: ClashExtras,
): ClashExtras {
  return {
    source: subscription?.source,
    proxyGroups: subscription?.proxyGroups,
    rules: rulesConfig ? rulesConfig.rules : subscription?.rules,
    topLevel: subscription?.topLevel,
  }
}
