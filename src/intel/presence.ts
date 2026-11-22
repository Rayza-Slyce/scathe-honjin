import { isObservationFresh } from './availability'

export type PlayerPresence = 'online' | 'idle' | 'offline' | 'unknown'

// Same live-status window used by the shell. Presence is the explicit Torn
// last_action status, never inferred from travel/hospital state or action age.
export const PRESENCE_MAX_AGE_SECONDS = 30

export function normalisePlayerPresence(status: string | null | undefined): PlayerPresence {
  const value = status?.trim().toLowerCase()
  return value === 'online' || value === 'idle' || value === 'offline' ? value : 'unknown'
}

export function observedPlayerPresence(status: string | null | undefined, observedAt: number | null | undefined,
  now: number | null | undefined, stale = false): PlayerPresence {
  if (stale || typeof observedAt !== 'number' || typeof now !== 'number' ||
    !isObservationFresh(observedAt, now, PRESENCE_MAX_AGE_SECONDS)) return 'unknown'
  return normalisePlayerPresence(status)
}
