import NinjaStar from './NinjaStar'
import type { PersonalTargetsView } from './usePersonalTargets'

export default function PersonalTargetButton({ id, name, view }: {
  id: number
  name: string
  view?: PersonalTargetsView
}) {
  const confirmed = view?.phase === 'ready'
  const saved = confirmed && view.ids.has(id)
  const state = confirmed ? saved ? 'filled' : 'hollow' : 'unknown'
  const membership = confirmed
    ? saved ? 'On your Torn Targets list' : 'Not on your Torn Targets list'
    : 'Torn Targets membership unconfirmed'
  const label = `${name}: ${membership}. Open Torn profile to ${confirmed ? saved ? 'remove from' : 'add to' : 'manage'} your personal Torn Targets.`
  return (
    <a className={`personal-target-button personal-target-button--${state}`}
      href={`https://www.torn.com/profiles.php?XID=${id}`} target="_blank" rel="noopener noreferrer"
      aria-label={label} title={label} aria-busy={view?.phase === 'loading' || undefined}
      onClick={event => event.stopPropagation()}>
      <NinjaStar filled={saved} />
      {!confirmed && <span className="personal-target-button__unknown" aria-hidden="true">{view?.phase === 'loading' ? '…' : '?'}</span>}
    </a>
  )
}
