import { afterEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import app from '../src/app.js'

const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
})

describe('GET /sub', () => {
  it('returns 400 when url is missing', async () => {
    const res = await app.fetch(new Request('http://localhost/sub?target=clash'))
    assert.equal(res.status, 400)
    assert.match(res.headers.get('content-type') ?? '', /^application\/json/i)
    const body = await res.json()
    assert.equal(body.error, 'Missing required query parameter: url')
  })

  it('passthroughs raw subscription when client is not recognized', async () => {
    globalThis.fetch = async () => new Response('raw-subscription-body', { status: 200 })

    const res = await app.fetch(
      new Request('http://localhost/sub?url=http%3A%2F%2Fsource.local%2Fsub', {
        headers: { 'user-agent': 'curl/8.0.1' },
      }),
    )

    assert.equal(res.status, 200)
    assert.equal(res.headers.get('content-type'), 'text/plain; charset=utf-8')
    assert.equal(await res.text(), 'raw-subscription-body')
  })

  it('converts subscription to clash yaml when target=clash', async () => {
    globalThis.fetch = async () =>
      new Response('ss://aes-128-gcm:password@example.com:8388#SS-Node', { status: 200 })

    const res = await app.fetch(
      new Request('http://localhost/sub?url=http%3A%2F%2Fsource.local%2Fsub&target=clash'),
    )

    assert.equal(res.status, 200)
    assert.equal(res.headers.get('content-type'), 'application/yaml; charset=utf-8')
    assert.equal(res.headers.get('profile-title'), 'source.local')
    assert.match(res.headers.get('content-disposition') ?? '', /filename="source\.local\.yaml"/)
    const body = await res.text()
    assert.match(body, /^proxies:/m)
    assert.match(body, /name: SS-Node/)
  })

  it('uses upstream domain as profile title and allows filename override', async () => {
    globalThis.fetch = async () =>
      new Response('ss://aes-128-gcm:password@example.com:8388#SS-Node', { status: 200 })

    const auto = await app.fetch(
      new Request(
        'http://192.168.31.8:15500/sub?url=https%3A%2F%2Fjmssub.net%2Fmembers%2Fgetsub.php&target=surfboard',
      ),
    )
    assert.equal(auto.headers.get('profile-title'), 'jmssub.net')
    assert.match(auto.headers.get('content-disposition') ?? '', /filename="jmssub\.net\.conf"/)

    const named = await app.fetch(
      new Request(
        'http://192.168.31.8:15500/sub?url=https%3A%2F%2Fjmssub.net%2Fsub&target=surfboard&filename=%E6%88%91%E7%9A%84%E8%AE%A2%E9%98%85',
      ),
    )
    assert.equal(named.status, 200)
    assert.equal(
      named.headers.get('profile-title'),
      `base64:${Buffer.from('我的订阅', 'utf8').toString('base64')}`,
    )
    assert.match(named.headers.get('content-disposition') ?? '', /filename\*=UTF-8''%E6%88%91%E7%9A%84%E8%AE%A2%E9%98%85\.conf/)
  })

  it('uses query ua when fetching subscription', async () => {
    let upstreamUa = ''
    globalThis.fetch = async (_input, init) => {
      const headers = new Headers(init?.headers)
      upstreamUa = headers.get('user-agent') ?? ''
      return new Response('ss://aes-128-gcm:password@example.com:8388#SS-Node', { status: 200 })
    }

    const res = await app.fetch(
      new Request(
        'http://localhost/sub?url=http%3A%2F%2Fsource.local%2Fsub&target=clash&ua=clash-verge%2Fv2.5.1',
        { headers: { 'user-agent': 'Surfboard/2.4' } },
      ),
    )

    assert.equal(res.status, 200)
    assert.equal(upstreamUa, 'clash-verge/v2.5.1')
  })
})
