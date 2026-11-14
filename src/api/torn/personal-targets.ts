import { TornApiError } from './client'

export interface PersonalTargetsSnapshot {
  ownerId: number
  ids: ReadonlySet<number>
  observedAt: number
}

export const PERSONAL_TARGETS_MAX_AGE_MS = 120_000
const PAGE_SIZE = 50
const MAX_PAGES = 200

function invalid(): never {
  throw new TornApiError('Torn Targets could not be verified completely. Retry the list check.', 'invalid-response')
}

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) invalid()
  return value as Record<string, unknown>
}

export function normalisePersonalTargetsPage(value: unknown, offset: number): {
  ids: ReadonlySet<number>
  nextOffset: number | null
} {
  const body = record(value)
  if (!Array.isArray(body.list) || body.list.length > PAGE_SIZE) invalid()
  const ids = new Set<number>()
  for (const row of body.list) {
    const id = record(row).id
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) invalid()
    ids.add(id)
  }
  const links = record(record(body._metadata).links)
  if (links.next === null) return { ids, nextOffset: null }
  if (typeof links.next !== 'string' || body.list.length === 0) invalid()
  // Never send credentials to a returned URL. Validate it and extract only offset;
  // each following request is rebuilt against our existing fixed Torn API client.
  let next: URL
  try { next = new URL(links.next, 'https://api.torn.com/v2/user/list') } catch { invalid() }
  if (next.origin !== 'https://api.torn.com' || next.pathname !== '/v2/user/list' ||
    next.username || next.password || next.hash ||
    (next.searchParams.has('cat') && next.searchParams.get('cat') !== 'Targets') ||
    (next.searchParams.has('sort') && next.searchParams.get('sort') !== 'ASC')) invalid()
  const raw = next.searchParams.get('offset')
  if (raw === null || !/^\d+$/.test(raw)) invalid()
  const nextOffset = Number(raw)
  // An unexpected jump could skip players and falsely confirm absence.
  if (!Number.isSafeInteger(nextOffset) || nextOffset !== offset + body.list.length) invalid()
  return { ids, nextOffset }
}

export async function collectPersonalTargets(
  loadPage: (offset: number) => Promise<unknown>,
): Promise<ReadonlySet<number>> {
  const ids = new Set<number>()
  let offset = 0
  for (let page = 0; page < MAX_PAGES; page++) {
    const result = normalisePersonalTargetsPage(await loadPage(offset), offset)
    for (const id of result.ids) {
      // Offset pages can shift if the list changes during collection. Duplicate
      // players across pages are evidence of that; do not confirm any absences.
      if (ids.has(id)) invalid()
      ids.add(id)
    }
    if (result.nextOffset === null) return ids
    offset = result.nextOffset
  }
  // Safety bound, never a silently truncated/confirmed list.
  invalid()
}
