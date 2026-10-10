import { describe, expect, it } from 'vitest'
import { isLoggedInDouyin, isLoggedInXiaohongshu } from '../src/login-state.ts'

function fakeContext(cookieNames: string[]) {
  return {
    async cookies() {
      return cookieNames.map((name) => ({ name, value: 'x', domain: '.douyin.com', path: '/' }))
    },
  } as never
}

function fakeXhsPage(options: { url?: string; loginVisible?: boolean; avatar?: boolean }) {
  const url = options.url ?? 'https://www.xiaohongshu.com/explore'
  return {
    url: () => url,
    async evaluate(fn: () => unknown) {
      // Mirror the in-page probe: a visible 登录 entry means logged out;
      // an avatar element plus no 登录 entry means logged in.
      const loginVisible = options.loginVisible ?? true
      const avatar = options.avatar ?? false
      return !loginVisible && avatar
    },
  } as never
}

describe('strict login detection', () => {
  it('douyin: sessionid cookie means logged in', async () => {
    expect(await isLoggedInDouyin(fakeContext(['ttwid', 'sessionid']))).toBe(true)
    expect(await isLoggedInDouyin(fakeContext(['ttwid', 'sessionid_ss']))).toBe(true)
  })

  it('douyin: anonymous device cookies do not count as login', async () => {
    expect(await isLoggedInDouyin(fakeContext(['ttwid', 's_v_web_id', 'UIFID_TEMP']))).toBe(false)
    expect(await isLoggedInDouyin(fakeContext([]))).toBe(false)
  })

  it('xiaohongshu: visible 登录 button means logged out even with cookies', async () => {
    expect(await isLoggedInXiaohongshu(fakeXhsPage({ loginVisible: true, avatar: true }))).toBe(false)
  })

  it('xiaohongshu: avatar without 登录 button means logged in', async () => {
    expect(await isLoggedInXiaohongshu(fakeXhsPage({ loginVisible: false, avatar: true }))).toBe(true)
  })

  it('xiaohongshu: neither marker means not logged in', async () => {
    expect(await isLoggedInXiaohongshu(fakeXhsPage({ loginVisible: false, avatar: false }))).toBe(false)
  })

  it('xiaohongshu: off-site pages are never logged in', async () => {
    expect(await isLoggedInXiaohongshu(fakeXhsPage({ url: 'about:blank' }))).toBe(false)
  })
})
