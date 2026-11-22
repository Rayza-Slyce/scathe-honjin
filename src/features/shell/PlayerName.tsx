import { observedPlayerPresence, type PlayerPresence } from '../../intel/presence'

export default function PlayerName({ name, presence, observedAt, now, stale = false }: {
  name: string
  presence?: PlayerPresence
  observedAt?: number | null
  now?: number | null
  stale?: boolean
}) {
  const state = observedPlayerPresence(presence, observedAt, now, stale)
  const label = state === 'unknown' ? 'Presence unknown' : state[0].toUpperCase() + state.slice(1)
  return <bdi className="player-name">
    <span className={`presence presence--${state}`} role="img" aria-label={label} title={label} />
    <bdi className="player-name__text">{name}</bdi>
  </bdi>
}
