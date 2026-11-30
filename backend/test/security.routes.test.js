import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import Router from 'router'
import jwt from 'jsonwebtoken'
import mongoose from 'mongoose'
import supertest from 'supertest'

/*
 * Security checks that need no database: every route is found as the app is built, then called
 * without a token, with forged tokens and with hostile input. A new route that is left public by
 * mistake fails here until it is added to PUBLIC_ROUTES on purpose.
 */

const PUBLIC_ROUTES = new Set([
  'GET /',
  'GET /api/v1/health',
  'POST /api/v1/payments/stripe/webhook',
  'GET /api/v1/files/listings/:file',
  'GET /api/v1/files/private/*path',
  'POST /api/v1/auth/register',
  'POST /api/v1/auth/login',
  'POST /api/v1/auth/refresh',
  'POST /api/v1/auth/password/forgot',
  'POST /api/v1/auth/password/verify',
  'POST /api/v1/auth/password/reset',
  'GET /api/v1/categories',
  'GET /api/v1/search/listings',
  'GET /api/v1/search/cities',
  'GET /api/v1/sellers/:id/reviews',
  'GET /api/v1/sellers/:id',
  'GET /api/v1/listings/by-ids',
  'GET /api/v1/listings/:id/price-insight',
  'GET /api/v1/listings/:id',
  'GET /api/v1/listings/:id/similar',
  'GET /api/v1/stores/:slug',
  'POST /api/v1/support/messages',
  'GET /api/v1/settings',
  'GET /api/v1/pages/:slug',
])

// Record every route and every mounted router while app.js builds them
const tree = new WeakMap()
const nodeOf = (router) => tree.get(router) ?? tree.set(router, { routes: [], mounts: [] }).get(router)
const originalRoute = Router.prototype.route
const originalUse = Router.prototype.use
Router.prototype.route = function route(path) {
  const created = originalRoute.call(this, path)
  const record = { path, methods: new Set() }
  nodeOf(this).routes.push(record)
  for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
    const register = created[method]
    created[method] = function (...handlers) {
      record.methods.add(method.toUpperCase())
      return register.apply(this, handlers)
    }
  }
  return created
}
Router.prototype.use = function use(...args) {
  const path = typeof args[0] === 'string' ? args[0] : '/'
  for (const handler of args.flat()) if (typeof handler === 'function' && Array.isArray(handler.stack)) nodeOf(this).mounts.push({ path, router: handler })
  return originalUse.apply(this, args)
}

const { default: app } = await import('../src/app.js')
Router.prototype.route = originalRoute
Router.prototype.use = originalUse

const join = (a, b) => `${a}/${b}`.replace(/\/+/g, '/').replace(/(.)\/$/, '$1')
const collect = (router, prefix = '') => {
  const node = tree.get(router)
  if (!node) return []
  return [
    ...node.routes.flatMap((r) => [...r.methods].map((method) => ({ method, path: join(prefix, r.path) }))),
    ...node.mounts.flatMap((m) => collect(m.router, join(prefix, m.path))),
  ]
}
const ROUTES = [...new Map(collect(app.router).map((r) => [`${r.method} ${r.path}`, r])).values()]

const SAMPLE = { id: '64b7f0c2a1b2c3d4e5f60718', listingId: '64b7f0c2a1b2c3d4e5f60718', messageId: '64b7f0c2a1b2c3d4e5f60718', photoId: '64b7f0c2a1b2c3d4e5f60718', slug: 'about', decision: 'verify', file: 'a.webp' }
const urlOf = (path) => path.replace(/:(\w+)/g, (_, key) => SAMPLE[key] ?? 'x').replace('*path', 'listings/x.webp')
const call = (method, path) => supertest(app)[method.toLowerCase()](urlOf(path)).timeout(4000)
// A database call cannot answer here, so a route that reaches one times out or fails with 500/503; that still proves it let the request in
const statusOf = async (request) => {
  try {
    return (await request).status
  } catch {
    return 'no answer'
  }
}

const isPublic = (r) => PUBLIC_ROUTES.has(`${r.method} ${r.path}`)
const PROTECTED = ROUTES.filter((r) => !isPublic(r))

const secret = process.env.JWT_ACCESS_SECRET
const user = { sub: SAMPLE.id, sid: SAMPLE.id }
const FORGED_TOKENS = {
  'signed with another secret': jwt.sign(user, 'not-the-real-secret-but-long-enough-1234567890'),
  expired: jwt.sign({ ...user, exp: Math.floor(Date.now() / 1000) - 60 }, secret),
  'unsigned (alg none)': `${Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url')}.${Buffer.from(JSON.stringify(user)).toString('base64url')}.`,
  'refresh token used as access token': jwt.sign({ ...user, type: 'refresh' }, process.env.JWT_REFRESH_SECRET),
  'not a token': 'abc.def.ghi',
}

describe('route security', () => {
  before(() => mongoose.set('bufferCommands', false))
  after(() => mongoose.set('bufferCommands', true))

  test('every route was found', () => {
    assert.ok(ROUTES.length >= 100, `found only ${ROUTES.length} routes`)
    const missing = [...PUBLIC_ROUTES].filter((key) => !ROUTES.some((r) => `${r.method} ${r.path}` === key))
    assert.deepEqual(missing, [], 'public routes in the list that no longer exist')
  })

  test('only the listed routes can be called without signing in', async () => {
    const open = []
    for (const route of PROTECTED) {
      const status = await statusOf(call(route.method, route.path))
      if (status !== 401) open.push(`${route.method} ${route.path} -> ${status}`)
    }
    assert.deepEqual(open, [])
  })

  test('public routes do not ask for a token', async () => {
    const closed = []
    // Refreshing needs the session cookie instead of a token, so it answers 401 without one
    for (const route of ROUTES.filter((r) => isPublic(r) && r.path !== '/api/v1/auth/refresh')) {
      if ((await statusOf(call(route.method, route.path))) === 401) closed.push(`${route.method} ${route.path}`)
    }
    assert.deepEqual(closed, [])
  })

  for (const [name, token] of Object.entries(FORGED_TOKENS)) {
    test(`a ${name} is refused everywhere`, async () => {
      const accepted = []
      for (const route of PROTECTED) {
        const status = await statusOf(call(route.method, route.path).set('Authorization', `Bearer ${token}`))
        if (status !== 401) accepted.push(`${route.method} ${route.path} -> ${status}`)
      }
      assert.deepEqual(accepted, [])
    })
  }
})

describe('hostile input', () => {
  test('query strings never become objects, so they cannot carry database operators', () => {
    const parse = app.get('query parser fn')
    assert.deepEqual({ ...parse('q[$ne]=x&price[$gt]=0') }, { 'q[$ne]': 'x', 'price[$gt]': '0' })
  })

  test('sign-in forms refuse operator objects instead of passing them to the database', async () => {
    const payloads = {
      '/api/v1/auth/login': { email: { $ne: null }, password: { $ne: null } },
      '/api/v1/auth/register': { name: 'Test', email: { $gt: '' }, password: 'Password123!' },
      '/api/v1/auth/password/forgot': { email: { $ne: null } },
      '/api/v1/auth/password/verify': { email: 'a@b.co', otp: { $ne: null } },
      '/api/v1/auth/password/reset': { email: 'a@b.co', resetToken: { $ne: null }, password: 'Password123!' },
      '/api/v1/support/messages': { name: { $ne: null }, email: 'a@b.co', subject: 'x', message: 'y' },
    }
    for (const [path, body] of Object.entries(payloads)) {
      const res = await supertest(app).post(path).send(body)
      assert.equal(res.status, 400, `${path} answered ${res.status}`)
    }
  })

  test('large bodies are refused', async () => {
    const res = await supertest(app).post('/api/v1/auth/login').send({ email: 'a@b.co', password: 'x'.repeat(120_000) })
    assert.equal(res.status, 413)
  })

  test('file links cannot climb out of the upload folder', async () => {
    for (const path of ['/api/v1/files/private/..%2f..%2f.env', '/api/v1/files/private/listings/x.webp?exp=9999999999&sig=forged', '/api/v1/files/public/..%2f..%2fpackage.json', '/api/v1/files/public/.env']) {
      const res = await supertest(app).get(path)
      assert.ok([400, 403, 404].includes(res.status), `${path} answered ${res.status}`)
    }
    const traversal = await statusOf(supertest(app).get('/api/v1/files/listings/..%2f..%2f.env').timeout(4000))
    assert.ok([400, 404].includes(traversal), `photo route answered ${traversal}`)
  })
})

describe('responses', () => {
  test('security headers are set and other sites cannot read answers', async () => {
    const res = await supertest(app).get('/').set('Origin', 'https://evil.example')
    assert.equal(res.headers['x-content-type-options'], 'nosniff')
    assert.ok(res.headers['strict-transport-security'])
    assert.ok(res.headers['content-security-policy'])
    assert.equal(res.headers['x-powered-by'], undefined)
    assert.notEqual(res.headers['access-control-allow-origin'], 'https://evil.example')
    assert.notEqual(res.headers['access-control-allow-origin'], '*')
  })

  test('unknown API paths answer 404 in JSON', async () => {
    const res = await supertest(app).get('/api/v1/does-not-exist')
    assert.equal(res.status, 404)
    assert.equal(res.body.success, false)
  })

  test('server errors in production show no internal details', async () => {
    const previous = process.env.NODE_ENV
    process.env.NODE_ENV = 'production'
    mongoose.set('bufferCommands', false)
    try {
      const res = await supertest(app).get('/api/v1/categories').timeout(4000)
      assert.ok(res.status >= 500)
      assert.equal(res.body.message, 'Internal Server Error')
      assert.equal(res.body.stack, undefined)
    } finally {
      process.env.NODE_ENV = previous
      mongoose.set('bufferCommands', true)
    }
  })
})
