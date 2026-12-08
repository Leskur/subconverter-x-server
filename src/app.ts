import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { createMiddleware } from 'hono/factory'
import { logAccess } from './utils/log.js'
import { authMiddleware } from './middleware/auth.js'
import adminRoutes from './routes/admin.js'
import rulesRoutes from './routes/rules.js'
import outputSettingsRoutes from './routes/output-settings.js'
import subRoutes from './routes/sub.js'
import subscriptionRoutes from './routes/subscription.js'
import systemRoutes from './routes/system.js'

function corsOrigin(): string {
  return process.env.CORS_ORIGIN ?? '*'
}

function requestLogger() {
  return createMiddleware(async (c, next) => {
    const started = Date.now()
    await next()

    const path = new URL(c.req.url).pathname
    if (path === '/sub') return

    logAccess({
      method: c.req.method,
      path,
      status: c.res.status,
      latency: `${Date.now() - started}ms`,
    })
  })
}

const app = new Hono()

app.use(
  '*',
  cors({
    origin: corsOrigin(),
    allowMethods: ['GET', 'PUT', 'POST', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
  }),
)

app.use('*', requestLogger())

// Auth for mutating routes
function requireAuth(c: Parameters<Parameters<typeof app.use>[1]>[0], next: () => Promise<void>) {
  if (c.req.method === 'PUT' || c.req.method === 'POST') return authMiddleware(c, next)
  return next()
}
app.use('/api/rules', requireAuth)
app.use('/api/subscription', requireAuth)
app.use('/api/output-settings', requireAuth)

app.route('/', systemRoutes)
app.route('/api/admin', adminRoutes)
app.route('/api/rules', rulesRoutes)
app.route('/api/subscription', subscriptionRoutes)
app.route('/api/output-settings', outputSettingsRoutes)
app.route('/sub', subRoutes)

app.all('/api/profiles/*', (c) => c.json({ error: 'Profiles API removed. Use GET/PUT /api/rules' }, 410))
app.all('/api/rulesets', (c) => c.json({ error: 'Rulesets API removed' }, 410))
app.all('/api/rulesets/*', (c) => c.json({ error: 'Rulesets API removed' }, 410))

app.notFound((c) => c.json({ error: 'Not Found' }, 404))

export default app
