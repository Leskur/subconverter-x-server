import { Hono } from 'hono'
import { convertSubscription } from '../core/convert.js'
import { ingestSubscription } from '../core/ingest.js'
import { detectOutputClient } from '../core/client.js'
import { logSubAccess } from '../utils/sub-log.js'
import {
  extensionForClient,
  profileTitleHeaders,
  resolveProfileTitle,
} from '../utils/profile-title.js'

const app = new Hono()

app.get('/', async (c) => {
  const started = Date.now()
  const userAgent = c.req.header('user-agent') ?? undefined
  const subscriptionUrl = c.req.query('url')
  const target = c.req.query('target') ?? undefined
  const fetchUserAgent = c.req.query('ua')?.trim() || undefined
  const explicitTitle = c.req.query('filename') ?? c.req.query('title')

  if (!subscriptionUrl) {
    logSubAccess(c, started, 400, { error: 'missing url' })
    return c.json({ error: 'Missing required query parameter: url' }, 400)
  }

  // 只决定「输出哪种格式」：有 target 用 target，否则按入站 UA 检测；都匹配不到就原样返回订阅正文
  const outputClient = detectOutputClient(target, userAgent)
  const incomingHeaders = new Headers(c.req.raw.headers)
  const profileTitle = resolveProfileTitle(subscriptionUrl, explicitTitle)
  const titleHeaders = profileTitleHeaders(profileTitle, extensionForClient(outputClient))

  if (!outputClient) {
    try {
      const raw = await ingestSubscription(subscriptionUrl, {
        incomingHeaders,
        fetchUserAgent,
      })
      logSubAccess(c, started, 200, { mode: 'passthrough', bytes: raw.length, title: profileTitle })
      return c.text(raw, 200, { 'Content-Type': 'text/plain; charset=utf-8', ...titleHeaders })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Fetch failed'
      logSubAccess(c, started, 400, { mode: 'passthrough', error: message })
      return c.json({ error: message }, 400)
    }
  }

  try {
    const result = await convertSubscription({
      subscriptionUrl,
      incomingHeaders,
      outputClient,
      fetchUserAgent,
      managedConfigUrl: c.req.url,
    })
    logSubAccess(c, started, 200, {
      client: result.client,
      format: result.format,
      nodes: result.nodeCount,
      emitted: result.emittedCount,
      groups: result.proxyGroupCount,
      rules: result.ruleCount,
      bytes: result.body.length,
      title: profileTitle,
    })
    return c.body(result.body, 200, {
      ...result.headers,
      ...titleHeaders,
      'Content-Type': result.contentType,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Conversion failed'
    logSubAccess(c, started, 400, { client: outputClient, error: message })
    return c.json({ error: message }, 400)
  }
})

export default app
