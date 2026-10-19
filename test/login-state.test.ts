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

/** Page whose probe result flips after the first call (render race). */
function racingXhsPage(first: boolean, second: boolean) {
  let calls = 0
  return {
    url: () => 'https://www.xiaohongshu.com/explore',
    async evaluate(fn: () => unknown) {
      calls += 1
      return calls === 1 ? first : second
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

  it('xiaohongshu: positive probe is re-confirmed — race where 登录 renders late rejects', async () => {
    // First probe: feed avatars visible, 登录 button not yet hydrated → true.
    // Second probe after settle: button rendered → false. The guard must win.
    expect(await isLoggedInXiaohongshu(racingXhsPage(true, false), 10)).toBe(false)
  })

  it('xiaohongshu: stable positive probe survives the re-confirmation', async () => {
    expect(await isLoggedInXiaohongshu(racingXhsPage(true, true), 10)).toBe(true)
  })

  it('xiaohongshu: neither marker means not logged in', async () => {
    expect(await isLoggedInXiaohongshu(fakeXhsPage({ loginVisible: false, avatar: false }))).toBe(false)
  })

  it('xiaohongshu: off-site pages are never logged in', async () => {
    expect(await isLoggedInXiaohongshu(fakeXhsPage({ url: 'about:blank' }))).toBe(false)
  })
})
