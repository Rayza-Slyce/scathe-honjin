import { describe, expect, it, vi } from 'vitest'
import { collectPersonalTargets, normalisePersonalTargetsPage } from '../api/torn/personal-targets'
import { createHonjinRuntime } from '../app/runtime'
import { RequestCoordinator } from '../app/request-coordinator'
import { TORN_CUSTOM_KEY_SELECTIONS, REQUIRED_TORN_EXPLICIT_SELECTIONS } from '../api/torn/onboarding'

const page = (ids: number[], next: number | null = null) => ({
  list: ids.map(id => ({ id })),
  _metadata: { links: { next: next === null ? null : `https://api.torn.com/v2/user/list?cat=Targets&limit=50&sort=ASC&offset=${next}`, prev: null } },
})

describe('personal Torn Targets API', () => {
  it('normalises numeric player IDs into a canonical Set, including empty lists', () => {
    expect([...normalisePersonalTargetsPage(page([7, 7, 9]), 0).ids]).toEqual([7, 9])
    expect([...normalisePersonalTargetsPage(page([]), 0).ids]).toEqual([])
  })

  it('retrieves all 501 players using the official offset links', async () => {
    const load = vi.fn(async (offset: number) => {
      const ids = Array.from({ length: Math.min(50, 501 - offset) }, (_, i) => offset + i + 1)
      return page(ids, offset + ids.length < 501 ? offset + ids.length : null)
    })
    const result = await collectPersonalTargets(load)
    expect(result.size).toBe(501)
    expect(result.has(501)).toBe(true)
    expect(load).toHaveBeenCalledTimes(11)
    expect(load.mock.calls.map(c => c[0])).toEqual([0, 50, 100, 150, 200, 250, 300, 350, 400, 450, 500])
  })

  it('does not return a partial Set if a later page fails', async () => {
    const load = vi.fn().mockResolvedValueOnce(page([1], 1)).mockRejectedValueOnce(new Error('unavailable'))
    await expect(collectPersonalTargets(load)).rejects.toThrow('unavailable')
  })

  it.each([
    { list: [] },
    { list: [], _metadata: { links: {} } },
    page([0]),
    page([-1]),
    { list: [{ id: '7' }], _metadata: { links: { next: null } } },
    page([1], 0),
    page([1], 50),
    { ...page([1]), _metadata: { links: { next: 'https://evil.example/v2/user/list?offset=1' } } },
    { ...page([1]), _metadata: { links: { next: 'https://api.torn.com/v2/user/list?cat=Enemies&offset=1' } } },
    { ...page([1]), _metadata: { links: { next: 'https://api.torn.com/v2/user/list?cat=Targets&offset=NaN' } } },
  ])('rejects malformed/incomplete or unsafe pagination: %#', value => {
    expect(() => normalisePersonalTargetsPage(value, 0)).toThrow('could not be verified completely')
  })

  it('rejects a shifting list rather than confirming absence from overlapping pages', async () => {
    const load = vi.fn().mockResolvedValueOnce(page([1, 2], 2)).mockResolvedValueOnce(page([2, 3]))
    await expect(collectPersonalTargets(load)).rejects.toThrow('could not be verified completely')
  })

  it('uses the existing coordinator per page and deduplicates full-list callers', async () => {
    const urls: URL[] = []
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input)); urls.push(url)
      return new Response(JSON.stringify(url.searchParams.get('offset') === '0' ? page([1], 1) : page([2])))
    })
    const runtime = createHonjinRuntime('0'.repeat(16), { fetchImpl: fetchImpl as typeof fetch, now: () => 1_800_000_000_000 })
    const first = runtime.loadPersonalTargets!(101, 'optional')
    const second = runtime.loadPersonalTargets!(101, 'explicit')
    expect(first).toBe(second)
    const result = await first
    expect(result.ownerId).toBe(101)
    expect([...result.ids]).toEqual([1, 2])
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(urls.map(u => u.searchParams.get('offset'))).toEqual(['0', '1'])
    for (const url of urls) {
      expect(url.origin + url.pathname).toBe('https://api.torn.com/v2/user/list')
      expect(url.searchParams.get('cat')).toBe('Targets')
      expect(url.searchParams.get('limit')).toBe('50')
      expect(url.searchParams.get('sort')).toBe('ASC')
      expect(url.searchParams.has('key')).toBe(false)
    }
    await runtime.loadPersonalTargets!(101)
    expect(fetchImpl).toHaveBeenCalledTimes(4) // A return recheck is never served from old page cache.
  })

  it('charges every page to the unchanged shared Torn budget', async () => {
    vi.useFakeTimers()
    try {
      const fetchImpl = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify(page([1], 1))))
        .mockResolvedValueOnce(new Response(JSON.stringify(page([2]))))
      const coordinator = new RequestCoordinator({ maxRequestsPerMinute: 1, windowMs: 1_000 })
      const runtime = createHonjinRuntime('0'.repeat(16), { coordinator, fetchImpl })
      const pending = runtime.loadPersonalTargets!(101)
      await vi.advanceTimersByTimeAsync(999)
      expect(fetchImpl).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(1)
      expect((await pending).ids.size).toBe(2)
      expect(fetchImpl).toHaveBeenCalledTimes(2)
    } finally { vi.useRealTimers() }
  })

  it('requests optional user/list on new custom keys without making it required', () => {
    expect(TORN_CUSTOM_KEY_SELECTIONS.user).toContain('list')
    expect(REQUIRED_TORN_EXPLICIT_SELECTIONS.user).not.toContain('list')
  })
})
