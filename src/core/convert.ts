import type { ConvertInput, ConvertResult } from './types.js'
import { formatProxies } from './format.js'
import { ingestSubscription, type IngestOptions } from './ingest.js'
import { parseSubscription } from './parse.js'
import { resolveConvertContext } from './resolve-context.js'
import { resolveManagedConfigInterval } from './constants.js'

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

  if (nodes.length === 0 && !(client === 'clash' && clashSource)) {
    throw new Error('No supported proxy nodes found in subscription')
  }

  const { extras, updateInterval } = await resolveConvertContext(client, {
    proxyGroups,
    rules,
    topLevel,
    clashSource,
  })
  const formatted = formatProxies(nodes, client, extras, input.managedConfigUrl, updateInterval)

  return {
    body: formatted.body,
    headers: client === 'clash'
      ? { 'profile-update-interval': String(Math.max(1, Math.ceil(resolveManagedConfigInterval(updateInterval) / 3600))) }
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
