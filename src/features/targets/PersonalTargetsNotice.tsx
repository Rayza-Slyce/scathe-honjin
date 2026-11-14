import { TORN_CUSTOM_KEY_URL } from '../onboarding/links'
import type { PersonalTargetsView } from './usePersonalTargets'

export default function PersonalTargetsNotice({ view, onRefresh, onConnectUpdatedKey }: {
  view?: PersonalTargetsView
  onRefresh?: () => void
  onConnectUpdatedKey?: () => void
}) {
  if (view?.phase !== 'permission' && view?.phase !== 'error') return null
  const missing = view.phase === 'permission'
  return (
    <details className="personal-targets-notice">
      <summary>{missing ? 'NEW — TORN TARGETS NINJA STARS' : 'Torn Targets unconfirmed — list check unavailable'}</summary>
      <p>{missing
        ? "Tap a ninja star to open a player's Torn profile and add them to your Targets list. The star fills automatically when that player is on your Torn Targets list."
        : 'The complete personal Torn Targets list could not be verified. Stars remain unconfirmed; you can still open Torn profiles. HONJIN will retry while visible.'}</p>
      {missing ? <>
        <p>To enable automatic star updates, create an updated HONJIN key with the optional user → list permission. Your existing key still works for all other features.</p>
        <div className="personal-targets-notice__actions">
          <a href={TORN_CUSTOM_KEY_URL} target="_blank" rel="noopener noreferrer">CREATE UPDATED CUSTOM KEY</a>
          {onConnectUpdatedKey && <button type="button" onClick={onConnectUpdatedKey}>CONNECT UPDATED KEY</button>}
        </div>
      </> : <>
        <p>Use Torn’s native Add to Targets or Remove from Targets action on the player profile. HONJIN rechecks when you return.</p>
        {onRefresh && <div className="personal-targets-notice__actions"><button type="button" onClick={onRefresh}>RECHECK TORN TARGETS</button></div>}
      </>}
    </details>
  )
}
