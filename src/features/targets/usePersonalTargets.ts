import { useCallback, useEffect, useRef, useState } from 'react'
import type { HonjinRuntime } from '../../app/runtime'
import { TornApiError } from '../../api/torn/client'
import { PERSONAL_TARGETS_MAX_AGE_MS, type PersonalTargetsSnapshot } from '../../api/torn/personal-targets'

export type PersonalTargetsPhase = 'unknown' | 'loading' | 'ready' | 'permission' | 'error'
export interface PersonalTargetsView {
  phase: PersonalTargetsPhase
  ids: ReadonlySet<number>
}
const UNKNOWN: PersonalTargetsView = { phase: 'unknown', ids: new Set() }
const RETRY_MS = 300_000

/** One user/session-owned snapshot, driven by the shell's existing clock. */
export function usePersonalTargets(runtime: HonjinRuntime, ownerId: number, now: () => number) {
  const [state, setState] = useState<{ runtime: HonjinRuntime; ownerId: number; view: PersonalTargetsView } | null>(null)
  const controls = useRef<{ tick: () => void; refresh: () => void }>({ tick() {}, refresh() {} })

  useEffect(() => {
    const load = runtime.loadPersonalTargets
    if (!load) return
    let active = true
    let pending = false
    let revision = 0
    let again = false
    let due = -Infinity
    let permissionDenied = false
    let lastForeground = -Infinity
    let debounce: ReturnType<typeof setTimeout> | undefined
    const visible = () => document.visibilityState !== 'hidden'
    const publish = (view: PersonalTargetsView) => {
      if (active) setState({ runtime, ownerId, view })
    }
    const refresh = async (explicit = false): Promise<void> => {
      if (!active || !visible() || (!explicit && permissionDenied)) return
      if (pending) return
      pending = true
      again = false
      const version = revision
      publish({ ...UNKNOWN, phase: 'loading' })
      try {
        const result: PersonalTargetsSnapshot = await load(ownerId, explicit ? 'explicit' : 'optional')
        if (!active) return
        if (version !== revision) { again = true; return }
        const age = now() - result.observedAt
        if (result.ownerId !== ownerId || age < 0 || age >= PERSONAL_TARGETS_MAX_AGE_MS) {
          throw new Error('Unconfirmed Torn Targets snapshot.')
        }
        permissionDenied = false
        due = result.observedAt + PERSONAL_TARGETS_MAX_AGE_MS
        publish({ phase: 'ready', ids: result.ids })
      } catch (error) {
        if (!active) return
        if (version !== revision) { again = true; return }
        permissionDenied = error instanceof TornApiError && error.kind === 'permission'
        due = now() + RETRY_MS
        publish({ ...UNKNOWN, phase: permissionDenied ? 'permission' : 'error' })
      } finally {
        pending = false
        if (again && active && visible()) { again = false; void refresh(true) }
      }
    }
    const invalidate = () => {
      revision++
      publish(UNKNOWN)
      if (pending) again = true
    }
    const foreground = () => {
      if (!visible() || now() - lastForeground < 1_000) return
      lastForeground = now()
      invalidate()
      clearTimeout(debounce)
      debounce = setTimeout(() => void refresh(true), 200)
    }
    const visibility = () => {
      if (visible()) foreground()
      else { clearTimeout(debounce); invalidate(); again = false }
    }
    const ownedControls = {
      tick() { if (now() >= due) void refresh() },
      refresh() { invalidate(); void refresh(true) },
    }
    controls.current = ownedControls
    void refresh()
    window.addEventListener('focus', foreground)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      active = false
      clearTimeout(debounce)
      window.removeEventListener('focus', foreground)
      document.removeEventListener('visibilitychange', visibility)
      if (controls.current === ownedControls) controls.current = { tick() {}, refresh() {} }
    }
  }, [runtime, ownerId, now])

  const tick = useCallback(() => controls.current.tick(), [])
  const refresh = useCallback(() => controls.current.refresh(), [])
  // Mask the old identity synchronously, before effect cleanup or a new fetch.
  const view = state?.ownerId === ownerId && state.runtime === runtime ? state.view : UNKNOWN
  return { view, tick, refresh }
}
