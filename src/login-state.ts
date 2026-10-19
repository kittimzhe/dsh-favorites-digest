/**
 * Strict login detection shared by `/favorites login` and the collectors.
 *
 * The original heuristics produced false positives:
 *  - douyin: the logged-out homepage still contains 我/消息 strings and a
 *    /user/self anchor, so DOM probing "proved" login within seconds.
 *  - xiaohongshu: anonymous visitors receive a 38-char placeholder
 *    `web_session` cookie plus `a1`/`webId`, so cookie names prove nothing.
 *
 * Hard signals used instead:
 *  - douyin: the `sessionid` / `sessionid_ss` cookies only exist after a
 *    real login.
 *  - xiaohongshu: UI-level check — anonymous pages show a visible 登录
 *    button; logged-in pages show the avatar instead.
 */
import type { BrowserContext, Page } from 'playwright'

export const DOUYIN_LOGIN_ERROR =
  '抖音未登录（没有 sessionid cookie）。请先运行 /favorites login 扫码，' +
  '或用 --cdp-url 挂载一个已登录的 Chrome。'

export const XHS_LOGIN_ERROR =
  '小红书未登录（页面仍显示登录按钮）。请先运行 /favorites login 扫码，' +
  '或用 --cdp-url 挂载一个已登录的 Chrome。'

/** Douyin: sessionid / sessionid_ss only exist after a real login. */
export async function isLoggedInDouyin(context: BrowserContext): Promise<boolean> {
  const cookies = await context.cookies('https://www.douyin.com')
  return cookies.some((cookie) => cookie.name === 'sessionid' || cookie.name === 'sessionid_ss')
}

/**
 * Xiaohongshu: cookie presence proves nothing (anonymous web_session is also
 * 38 chars), so probe the UI: a visible 登录 entry means logged out, an
 * avatar element plus no 登录 entry means logged in.
 *
 * Render race guard: on slow hydration the header 登录 button may not exist
 * yet while feed avatars already do — a single probe then reads as logged in.
 * A positive probe is therefore re-confirmed after a settle delay; the race
 * window collapses because the button renders within that delay.
 */
export async function isLoggedInXiaohongshu(page: Page, settleMs = 800): Promise<boolean> {
  if (!page.url().includes('xiaohongshu.com')) return false
  const probe = (): Promise<boolean> =>
    page.evaluate(() => {
      const loginVisible = [...document.querySelectorAll('button, a, div, span')].some(
        (element) => (element.textContent ?? '').trim() === '登录' && (element as HTMLElement).offsetParent !== null,
      )
      if (loginVisible) return false
      return document.querySelector('.user.image, img[class*="avatar" i], [class*="avatar" i]') !== null
    })
  const first = await probe()
  if (!first || settleMs <= 0) return first
  await new Promise((resolve) => setTimeout(resolve, settleMs))
  return probe()
}
