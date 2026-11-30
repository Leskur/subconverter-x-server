import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  extensionForClient,
  profileTitleHeaders,
  resolveProfileTitle,
  titleFromSubscriptionUrl,
} from '../src/utils/profile-title.js'

describe('titleFromSubscriptionUrl', () => {
  it('uses full upstream hostname', () => {
    assert.equal(
      titleFromSubscriptionUrl('https://jmssub.net/members/getsub.php?service=1'),
      'jmssub.net',
    )
    assert.equal(titleFromSubscriptionUrl('https://www.example.com/sub'), 'example.com')
    assert.equal(titleFromSubscriptionUrl('https://cdn.airport.example/sub'), 'cdn.airport.example')
  })

  it('falls back for IP hosts', () => {
    assert.equal(titleFromSubscriptionUrl('http://192.168.1.8:8080/sub'), 'subscription')
  })
})

describe('resolveProfileTitle', () => {
  it('prefers filename/title query over upstream host', () => {
    assert.equal(
      resolveProfileTitle('https://jmssub.net/sub', '我家机场'),
      '我家机场',
    )
  })
})

describe('profileTitleHeaders', () => {
  it('sets Profile-Title and Content-Disposition', () => {
    const headers = profileTitleHeaders('jmssub', 'conf')
    assert.equal(headers['Profile-Title'], 'jmssub')
    assert.match(headers['Content-Disposition'], /filename="jmssub\.conf"/)
    assert.match(headers['Content-Disposition'], /filename\*=UTF-8''jmssub\.conf/)
  })

  it('base64-encodes non-ascii Profile-Title', () => {
    const headers = profileTitleHeaders('我家机场', 'conf')
    assert.equal(
      headers['Profile-Title'],
      `base64:${Buffer.from('我家机场', 'utf8').toString('base64')}`,
    )
    assert.match(headers['Content-Disposition'], /filename="subscription\.conf"/)
    assert.match(headers['Content-Disposition'], /filename\*=UTF-8''%E6%88%91%E5%AE%B6%E6%9C%BA%E5%9C%BA\.conf/)
  })
})

describe('extensionForClient', () => {
  it('maps clients to file extensions', () => {
    assert.equal(extensionForClient('clash'), 'yaml')
    assert.equal(extensionForClient('surfboard'), 'conf')
    assert.equal(extensionForClient(null), 'txt')
  })
})
