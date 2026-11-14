import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HonjinRuntime } from '../app/runtime'
import { TornApiError } from '../api/torn/client'
import { usePersonalTargets, type PersonalTargetsPhase } from '../features/targets/usePersonalTargets'
import PersonalTargetButton from '../features/targets/PersonalTargetButton'
import PersonalTargetsNotice from '../features/targets/PersonalTargetsNotice'
import AppShell from '../features/shell/AppShell'

afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks() })
const clock = () => Date.now()
const snapshot = (ownerId: number, ids = [7]) => ({ ownerId, ids: new Set(ids), observedAt: clock() })
const runtimeWith = (load: ReturnType<typeof vi.fn>) => ({ loadPersonalTargets: load }) as unknown as HonjinRuntime
const flush = async () => { await act(async () => { await Promise.resolve() }) }

describe('personal Torn Targets synchronisation', () => {
  it('rechecks added and removed membership on return, coalescing focus and visibility events', async () => {
    vi.useFakeTimers()
    let ids: number[] = []
    const load = vi.fn(async (ownerId: number) => snapshot(ownerId, ids))
    const runtime = runtimeWith(load)
    const { result } = renderHook(() => usePersonalTargets(runtime, 101, clock))
    await flush()
    expect(result.current.view.phase).toBe('ready')
    expect(result.current.view.ids.has(7)).toBe(false)
    ids = [7]
    act(() => { fireEvent.focus(window); fireEvent(document, new Event('visibilitychange')) })
    expect(result.current.view.phase).toBe('unknown')
    await act(async () => { await vi.advanceTimersByTimeAsync(200) })
    expect(load).toHaveBeenCalledTimes(2)
    expect(load).toHaveBeenLastCalledWith(101, 'explicit')
    expect(result.current.view.ids.has(7)).toBe(true)
    ids = []
    await act(async () => { await vi.advanceTimersByTimeAsync(1_000) })
    act(() => { fireEvent.focus(window); fireEvent(document, new Event('visibilitychange')) })
    await act(async () => { await vi.advanceTimersByTimeAsync(200) })
    expect(load).toHaveBeenCalledTimes(3)
    expect(result.current.view.phase).toBe('ready')
    expect(result.current.view.ids.has(7)).toBe(false)
  })

  it('isolates changed users and sessions, ignoring the previous session completion', async () => {
    let finish!: (value: ReturnType<typeof snapshot>) => void
    const firstLoad = vi.fn(() => new Promise<ReturnType<typeof snapshot>>(resolve => { finish = resolve }))
    const secondLoad = vi.fn(async (id: number) => snapshot(id, [9]))
    const first = runtimeWith(firstLoad), second = runtimeWith(secondLoad)
    const { result, rerender } = renderHook(({ runtime, id }) => usePersonalTargets(runtime, id, clock), { initialProps: { runtime: first, id: 101 } })
    rerender({ runtime: second, id: 202 })
    expect(result.current.view.ids.size).toBe(0)
    await flush()
    expect([...result.current.view.ids]).toEqual([9])
    await act(async () => { finish(snapshot(101, [7])) })
    expect([...result.current.view.ids]).toEqual([9])
    rerender({ runtime: runtimeWith(vi.fn(() => new Promise(() => {}))), id: 202 })
    expect(result.current.view.ids.size).toBe(0) // Same user with a replacement key is also isolated.
  })

  it('invalidates hidden data and waits for an authoritative post-return scan if one was already running', async () => {
    vi.useFakeTimers()
    let visibility: DocumentVisibilityState = 'visible'
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
    let finish!: (value: ReturnType<typeof snapshot>) => void
    const load = vi.fn().mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
      .mockImplementation(async (id: number) => snapshot(id, [9]))
    const runtime = runtimeWith(load)
    const { result } = renderHook(() => usePersonalTargets(runtime, 101, clock))
    visibility = 'hidden'
    act(() => fireEvent(document, new Event('visibilitychange')))
    visibility = 'visible'
    act(() => { fireEvent.focus(window); fireEvent(document, new Event('visibilitychange')) })
    await act(async () => { await vi.advanceTimersByTimeAsync(200) })
    expect(load).toHaveBeenCalledTimes(1)
    await act(async () => { finish(snapshot(101, [7])) })
    expect(load).toHaveBeenCalledTimes(2)
    expect([...result.current.view.ids]).toEqual([9])
  })

  it('uses the existing clock for bounded refresh and does not retain stale membership after failure', async () => {
    vi.useFakeTimers()
    const load = vi.fn().mockImplementationOnce(async () => snapshot(101))
      .mockRejectedValue(new TornApiError('Unavailable', 'network'))
    const runtime = runtimeWith(load)
    const { result } = renderHook(() => usePersonalTargets(runtime, 101, clock))
    await flush()
    await act(async () => { await vi.advanceTimersByTimeAsync(119_999); result.current.tick() })
    expect(load).toHaveBeenCalledTimes(1)
    await act(async () => { await vi.advanceTimersByTimeAsync(1); result.current.tick() })
    expect(result.current.view.phase).toBe('error')
    expect(result.current.view.ids.size).toBe(0)
    await act(async () => { await vi.advanceTimersByTimeAsync(299_999); result.current.tick() })
    expect(load).toHaveBeenCalledTimes(2)
    await act(async () => { await vi.advanceTimersByTimeAsync(1); result.current.tick() })
    expect(load).toHaveBeenCalledTimes(3)
  })

  it('keeps missing list permissions optional without continuously retrying', async () => {
    vi.useFakeTimers()
    const load = vi.fn().mockRejectedValue(new TornApiError('Missing selection', 'permission', 200, 16))
    const runtime = runtimeWith(load)
    const { result } = renderHook(() => usePersonalTargets(runtime, 101, clock))
    await flush()
    expect(result.current.view.phase).toBe('permission')
    await act(async () => { await vi.advanceTimersByTimeAsync(600_000); result.current.tick() })
    expect(load).toHaveBeenCalledTimes(1)
    await act(async () => { result.current.refresh(); result.current.refresh() })
    // An overlapping explicit retry receives a trailing authoritative recheck, never concurrent scans.
    expect(load.mock.calls.every(call => call[0] === 101)).toBe(true)
    expect(result.current.view.phase).toBe('permission')
  })

  it.each(['stale', 'wrong-owner'] as const)('does not confirm a %s snapshot', async reason => {
    const load = vi.fn(async () => ({ ...snapshot(reason === 'wrong-owner' ? 202 : 101), observedAt: clock() - (reason === 'stale' ? 120_000 : 0) }))
    const runtime = runtimeWith(load)
    const { result } = renderHook(() => usePersonalTargets(runtime, 101, clock))
    await flush()
    expect(result.current.view.phase).toBe('error')
    expect(result.current.view.ids.size).toBe(0)
  })
})

describe('metallic personal Targets control', () => {
  it('shows filled/hollow from confirmed membership and opens the correct profile independently', () => {
    const parentClick = vi.fn()
    const { rerender } = render(<div onClick={parentClick}><PersonalTargetButton id={7} name="Opponent" view={{ phase: 'ready', ids: new Set([7]) }} /></div>)
    const link = screen.getByRole('link', { name: /On your Torn Targets list/ })
    expect(link).toHaveClass('personal-target-button--filled')
    expect(link).toHaveAttribute('href', 'https://www.torn.com/profiles.php?XID=7')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    const outline = link.querySelector('path')!.getAttribute('d')
    expect(link.querySelector('path')).toHaveAttribute('fill-rule', 'evenodd')
    fireEvent.click(link)
    expect(parentClick).not.toHaveBeenCalled()
    rerender(<PersonalTargetButton id={7} name="Opponent" view={{ phase: 'ready', ids: new Set() }} />)
    expect(screen.getByRole('link')).toHaveClass('personal-target-button--hollow')
    expect(screen.getByRole('link')).toHaveAccessibleName(/Not on your Torn Targets list/)
    expect(screen.getByRole('link').querySelector('path')!.getAttribute('d')).toBe(outline)
  })

  it.each<PersonalTargetsPhase>(['unknown', 'loading', 'permission', 'error'])('represents %s honestly, even when supplied IDs were formerly saved', phase => {
    render(<PersonalTargetButton id={7} name="Opponent" view={{ phase, ids: new Set([7]) }} />)
    const link = screen.getByRole('link', { name: /membership unconfirmed/ })
    expect(link).toHaveClass('personal-target-button--unknown')
    expect(link).not.toHaveClass('personal-target-button--hollow', 'personal-target-button--filled')
    expect(link).toHaveAttribute('href', 'https://www.torn.com/profiles.php?XID=7')
  })

  it('explains the optional upgrade without disconnecting until CONNECT UPDATED KEY is chosen', () => {
    const retry = vi.fn()
    const disconnect = vi.fn()
    render(<PersonalTargetsNotice view={{ phase: 'permission', ids: new Set() }} onRefresh={retry} onConnectUpdatedKey={disconnect} />)
    const summary = screen.getByText('NEW — TORN TARGETS NINJA STARS')
    expect(summary.closest('details')).not.toHaveAttribute('open')
    fireEvent.click(summary)
    expect(screen.getByText("Tap a ninja star to open a player's Torn profile and add them to your Targets list. The star fills automatically when that player is on your Torn Targets list.")).toBeInTheDocument()
    expect(screen.getByText('To enable automatic star updates, create an updated HONJIN key with the optional user → list permission. Your existing key still works for all other features.')).toBeInTheDocument()
    const create = screen.getByRole('link', { name: 'CREATE UPDATED CUSTOM KEY' })
    const url = new URL(create.getAttribute('href')!)
    expect(new URLSearchParams(url.hash.slice(1)).get('user')?.split(',')).toContain('list')
    expect(new URLSearchParams(url.hash.slice(1)).get('user')?.split(',')).toEqual(expect.arrayContaining(['basic', 'battlestats', 'hof', 'attacks']))
    expect(new URLSearchParams(url.hash.slice(1)).get('sensitiveData')).toBe('1')
    expect(create).toHaveAttribute('target', '_blank')
    fireEvent.click(create)
    expect(disconnect).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'RECHECK TORN TARGETS' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'CONNECT UPDATED KEY' }))
    expect(disconnect).toHaveBeenCalledOnce()
    expect(retry).not.toHaveBeenCalled()
  })

  it('keeps a simple recheck for transient list failures', () => {
    const retry = vi.fn()
    render(<PersonalTargetsNotice view={{ phase: 'error', ids: new Set() }} onRefresh={retry} />)
    fireEvent.click(screen.getByText('Torn Targets unconfirmed — list check unavailable'))
    expect(screen.queryByRole('link', { name: 'CREATE UPDATED CUSTOM KEY' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'RECHECK TORN TARGETS' }))
    expect(retry).toHaveBeenCalledTimes(1)
  })

  it('keeps the information drawer independent and excludes friendly Team cards', () => {
    const connection = { user: { id: 101, name: 'Rayza', faction: { id: 501, name: 'SCATHE' }, battleStatsTotal: 10_000 }, ffscouter: { status: 'registered' as const } }
    render(<AppShell connection={connection} onDisconnect={vi.fn()} personalTargets={{ phase: 'ready', ids: new Set([410021]) }} />)
    const star = screen.getByRole('link', { name: /On your Torn Targets list/ })
    const card = star.closest('.target-card') as HTMLElement
    fireEvent.click(star)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', { name: /Intel for/ }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: /^TEAM$/ }))
    expect(document.querySelector('.personal-target-button')).toBeNull()
  })
})
