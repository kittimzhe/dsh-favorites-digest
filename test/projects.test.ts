import { describe, expect, it } from 'vitest'
import { extractProjectCandidates, parseStoredProjects, verifyOnGitHub } from '../src/projects.ts'
import { renderMarkdown } from '../src/export.ts'
import { emptyItem, type CollectionResult } from '../src/models.ts'

function result(platform: 'douyin' | 'xiaohongshu', items: CollectionResult['items']): CollectionResult {
  return { platform, collected_at: 't', items, warnings: [], source: 'test' }
}

describe('project candidate extraction', () => {
  it('finds dashed tokens like open-code-review and Windows-MCP', () => {
    const results = [result('xiaohongshu', [
      emptyItem({ platform: 'xiaohongshu', item_id: '1', title: '阿里把内部 AI 代码审查工具 open-code-review 开源了', url: 'https://x.example/1' }),
      emptyItem({ platform: 'xiaohongshu', item_id: '2', title: 'Windows-MCP 开源了！AI 帮你操作电脑', url: 'https://x.example/2' }),
    ])]
    const candidates = [...extractProjectCandidates(results).keys()]
    expect(candidates).toContain('open-code-review')
    expect(candidates).toContain('windows-mcp')
  })

  it('keeps explicit github.com owner/repo URLs and drops the bare tail token', () => {
    const results = [result('xiaohongshu', [
      emptyItem({
        platform: 'xiaohongshu', item_id: '3', title: '神器', url: 'https://x.example/3',
        extra: { desc: '项目地址 github.com/alibaba/open-code-review 快看' },
      }),
    ])]
    const candidates = [...extractProjectCandidates(results).keys()]
    expect(candidates).toContain('alibaba/open-code-review')
    expect(candidates).not.toContain('open-code-review')
  })

  it('filters generic hashtag tokens like ai-tools', () => {
    const results = [result('xiaohongshu', [
      emptyItem({ platform: 'xiaohongshu', item_id: '4', title: '一键生成 #ai-tools #howto', url: 'https://x.example/4' }),
    ])]
    const candidates = [...extractProjectCandidates(results).keys()]
    expect(candidates).not.toContain('ai-tools')
    expect(candidates).not.toContain('howto')
  })
})

describe('github verification', () => {
  function fakeFetch(hits: Array<{ full_name: string; stargazers_count: number; description: string }>) {
    return (async () =>
      new Response(JSON.stringify({ items: hits }), { status: 200, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch
  }

  it('confirms a candidate whose repo name matches', async () => {
    const candidates = new Map([['open-code-review', [{ platform: 'xiaohongshu', title: '阿里开源' }]]])
    const report = await verifyOnGitHub(candidates, {
      fetchImpl: fakeFetch([{ full_name: 'alibaba/open-code-review', stargazers_count: 46312, description: 'AI code review' }]),
      gapMs: 0,
    })
    expect(report.projects).toHaveLength(1)
    expect(report.projects[0]?.repo).toBe('alibaba/open-code-review')
    expect(report.projects[0]?.stars).toBe(46312)
    expect(report.projects[0]?.mentionedIn[0]?.title).toBe('阿里开源')
  })

  it('skips candidates whose top hits do not match the name', async () => {
    const candidates = new Map([['teamai', [{ platform: 'xiaohongshu', title: '腾讯' }]]])
    const report = await verifyOnGitHub(candidates, {
      fetchImpl: fakeFetch([{ full_name: 'someone/unrelated-project', stargazers_count: 10, description: '' }]),
      gapMs: 0,
    })
    expect(report.projects).toHaveLength(0)
  })

  it('degrades gracefully on rate limit (403)', async () => {
    const candidates = new Map([
      ['a-project', [{ platform: 'xiaohongshu', title: 'x' }]],
      ['b-project', [{ platform: 'xiaohongshu', title: 'y' }]],
    ])
    const calls: string[] = []
    const fetchImpl = (async (url: string | URL | Request) => {
      calls.push(String(url))
      return new Response('rate limited', { status: 403 })
    }) as unknown as typeof fetch
    const report = await verifyOnGitHub(candidates, { fetchImpl, gapMs: 0 })
    expect(report.projects).toHaveLength(0)
    expect(report.note).toContain('限流')
    expect(calls.length).toBeLessThanOrEqual(2)
  })
})

describe('markdown rendering with projects', () => {
  it('renders an 开源项目 section with repo, stars and provenance', () => {
    const results = [result('xiaohongshu', [
      emptyItem({ platform: 'xiaohongshu', item_id: '1', title: '阿里开源 open-code-review', url: 'https://x.example/1' }),
    ])]
    const md = renderMarkdown(results, undefined, new Date('2026-10-11T10:00:00'), [
      {
        name: 'open-code-review',
        repo: 'alibaba/open-code-review',
        stars: 46312,
        description: 'AI code review',
        url: 'https://github.com/alibaba/open-code-review',
        mentionedIn: [{ platform: 'xiaohongshu', title: '阿里开源 open-code-review' }],
      },
    ])
    expect(md).toContain('## 开源项目')
    expect(md).toContain('[alibaba/open-code-review](https://github.com/alibaba/open-code-review)')
    expect(md).toContain('⭐46312')
    expect(md).toContain('出自：小红书《阿里开源 open-code-review》')
  })
})

describe('parseStoredProjects', () => {
  it('reads projects back from a stored export bundle', () => {
    const payload = {
      generated_at: 't',
      platforms: [],
      projects: [
        {
          name: 'open-code-review',
          repo: 'alibaba/open-code-review',
          stars: 46312,
          description: 'AI code review',
          url: 'https://github.com/alibaba/open-code-review',
          mentioned_in: [{ platform: 'xiaohongshu', title: '阿里开源' }],
        },
      ],
    }
    const projects = parseStoredProjects(payload)
    expect(projects).toHaveLength(1)
    expect(projects?.[0]?.repo).toBe('alibaba/open-code-review')
    expect(projects?.[0]?.mentionedIn[0]?.platform).toBe('xiaohongshu')
  })

  it('returns undefined when the bundle has no projects', () => {
    expect(parseStoredProjects({ generated_at: 't', platforms: [] })).toBeUndefined()
  })
})
