/**
 * Identify open-source projects mentioned in the collected favorites and
 * verify them against GitHub, so the digest lists concrete repos with star
 * counts instead of bare descriptions.
 *
 * Two candidate sources, in confidence order:
 *  1. explicit `github.com/<owner>/<repo>` URLs found in item text;
 *  2. dashed/camelCase latin tokens from titles and descriptions
 *     (open-code-review, Windows-MCP, TeamAI, …), filtered against a
 *     stoplist so generic tags like #ai-tools do not become queries.
 *
 * Verification uses the anonymous GitHub search API (10 req/min), capped at
 * 8 queries with spacing; on rate limit it degrades gracefully and returns
 * whatever was confirmed so far.
 */
import type { CollectionResult } from './models.ts'

export interface ProjectMention {
  platform: string
  title: string
}

export interface IdentifiedProject {
  readonly name: string
  readonly repo: string
  readonly stars: number
  readonly description: string
  readonly url: string
  readonly mentionedIn: readonly ProjectMention[]
}

export interface ProjectsReport {
  readonly projects: readonly IdentifiedProject[]
  readonly note?: string
}

const GITHUB_URL = /github\.com\/([A-Za-z0-9][A-Za-z0-9_.-]*\/[A-Za-z0-9_.-]+)/gu
const DASHED_TOKEN = /\b[A-Za-z][A-Za-z0-9]*(?:[-_][A-Za-z0-9]+)+\b/gu
const CAMEL_TOKEN = /\b[A-Z][a-z]+[A-Z][A-Za-z]*\b/gu

const STOPWORDS = new Set([
  // bare words that must never become GitHub queries on their own; note
  // that open/code/review/windows/mcp are deliberately NOT here — the
  // composed-segment rule below only needs the *generic* halves, and
  // real projects like open-code-review / windows-mcp are built from
  // exactly these words.
  'ai', 'github', 'app', 'llm', 'sdk', 'api', 'gpt', 'claude', 'agent',
  'tool', 'tools', 'coding', 'howto', 'mac', 'linux', 'douyin', 'deepseek',
  'prompt', 'open-source', 'ai-tools', 'ai-coding', 'claude-app', 'vibecoding',
  'roomtour', 'self-study',
])

function tokenIsJunk(token: string): boolean {
  const lower = token.toLowerCase()
  if (lower.length < 3 || lower.length > 40) return true
  if (STOPWORDS.has(lower)) return true
  const segments = lower.split(/[-_]/u)
  if (segments.length > 1 && segments.every((s) => STOPWORDS.has(s) || s === '')) return true
  return false
}

export function extractProjectCandidates(results: readonly CollectionResult[]): Map<string, ProjectMention[]> {
  const candidates = new Map<string, ProjectMention[]>()
  const add = (token: string, mention: ProjectMention): void => {
    const key = token.toLowerCase()
    const list = candidates.get(key) ?? []
    if (!list.some((m) => m.title === mention.title)) list.push(mention)
    candidates.set(key, list)
  }
  for (const result of results) {
    for (const item of result.items) {
      const mention: ProjectMention = { platform: result.platform, title: item.title }
      const text = `${item.title} ${(item.extra?.desc as string | undefined) ?? ''}`
      for (const match of text.matchAll(GITHUB_URL)) {
        if (match[1] !== undefined) add(match[1], mention)
      }
      for (const match of text.matchAll(DASHED_TOKEN)) {
        if (match[0] !== undefined && !tokenIsJunk(match[0])) add(match[0], mention)
      }
      for (const match of text.matchAll(CAMEL_TOKEN)) {
        if (match[0] !== undefined && !tokenIsJunk(match[0])) add(match[0], mention)
      }
    }
  }
  // Direct GitHub URLs win over same-name token guesses: drop token keys
  // that are the tail of an explicit owner/repo candidate.
  const repoTails = new Set<string>()
  for (const key of candidates.keys()) {
    if (key.includes('/')) {
      const tail = key.split('/')[1]
      if (tail !== undefined) repoTails.add(tail)
    }
  }
  for (const key of [...candidates.keys()]) {
    if (!key.includes('/') && repoTails.has(key)) candidates.delete(key)
  }
  return candidates
}

interface RepoHit {
  full_name: string
  stargazers_count: number
  description: string | null
}

export async function verifyOnGitHub(
  candidates: ReadonlyMap<string, ProjectMention[]>,
  options: { fetchImpl?: typeof fetch; maxQueries?: number; gapMs?: number } = {},
): Promise<ProjectsReport> {
  const doFetch = options.fetchImpl ?? fetch
  const maxQueries = options.maxQueries ?? 8
  const gapMs = options.gapMs ?? 1200
  const projects: IdentifiedProject[] = []
  let rateLimited = false
  let queried = 0
  for (const [key, mentions] of candidates) {
    if (queried >= maxQueries || rateLimited) break
    if (queried > 0) await new Promise((resolve) => setTimeout(resolve, gapMs))
    queried += 1
    const query = key.includes('/') ? `repo:${key}` : key
    const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=5`
    let hits: RepoHit[]
    try {
      const response = await doFetch(url, {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'dsh-favorites-digest' },
        signal: AbortSignal.timeout(15_000),
      })
      if (response.status === 403 || response.status === 429) {
        rateLimited = true
        break
      }
      if (!response.ok) continue
      const payload = (await response.json()) as { items?: RepoHit[] }
      hits = payload.items ?? []
    } catch {
      continue
    }
    const wanted = key.includes('/') ? key.split('/')[1] : key
    const hit = hits.find((h) => h.full_name.toLowerCase().endsWith(`/${wanted}`) || h.full_name.toLowerCase() === key)
    if (hit === undefined) continue
    projects.push({
      name: hit.full_name.split('/')[1] ?? hit.full_name,
      repo: hit.full_name,
      stars: hit.stargazers_count,
      description: (hit.description ?? '').slice(0, 120),
      url: `https://github.com/${hit.full_name}`,
      mentionedIn: mentions,
    })
  }
  const note = rateLimited ? 'GitHub 匿名搜索限流，仅核实了部分候选。' : undefined
  return { projects: projects.sort((a, b) => b.stars - a.stars), note }
}

export async function identifyProjects(results: readonly CollectionResult[]): Promise<ProjectsReport> {
  const candidates = extractProjectCandidates(results)
  if (candidates.size === 0) return { projects: [] }
  return verifyOnGitHub(candidates)
}

/** Read projects back from a stored export JSON (digest rebuild path). */
export function parseStoredProjects(payload: unknown): readonly IdentifiedProject[] | undefined {
  if (typeof payload !== 'object' || payload === null) return undefined
  const raw = (payload as { projects?: unknown }).projects
  if (!Array.isArray(raw)) return undefined
  const out: IdentifiedProject[] = []
  for (const entry of raw) {
    if (typeof entry !== 'object' || entry === null) continue
    const rec = entry as Record<string, unknown>
    if (typeof rec.repo !== 'string' || typeof rec.url !== 'string') continue
    const mentionedIn: ProjectMention[] = []
    if (Array.isArray(rec.mentioned_in)) {
      for (const m of rec.mentioned_in) {
        if (typeof m === 'object' && m !== null &&
            typeof (m as Record<string, unknown>).platform === 'string' &&
            typeof (m as Record<string, unknown>).title === 'string') {
          mentionedIn.push({ platform: String((m as Record<string, unknown>).platform), title: String((m as Record<string, unknown>).title) })
        }
      }
    }
    out.push({
      name: typeof rec.name === 'string' ? rec.name : rec.repo,
      repo: rec.repo,
      stars: typeof rec.stars === 'number' ? rec.stars : 0,
      description: typeof rec.description === 'string' ? rec.description : '',
      url: rec.url,
      mentionedIn,
    })
  }
  return out
}
