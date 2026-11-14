import { StrictMode } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { readStoredTornApiKey, storeTornApiKey } from '../security/api-key-storage'
import { HonjinSession } from '../app/session'
import { THEME_STORAGE_KEY } from '../theme/theme'

// Exercise App -> real onboarding/session/coordinator/runtime -> LiveAppShell,
// including real usage diagnostics. Only network responses are synthetic.
const TEST_KEY = 'SYNTHETICKEY0001'
let hasList = false
let connectedId = 7
let listIds = [9001]
const paths: string[] = []
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })
const profile = (id: number) => ({ id, name: id === 7 ? 'SyntheticMember' : id === 8 ? 'SyntheticReplacement' : 'SyntheticOpponent', faction_id: id < 9 ? 48572 : 202,
  level: 10, position: 'Member', status: { state: 'Okay', description: 'Okay', details: null, until: null, plane_image_type: null },
  last_action: { status: 'Online', relative: 'now', timestamp: Math.floor(Date.now() / 1000) }, life: { current: 100, maximum: 100 } })

beforeEach(() => {
  localStorage.clear(); sessionStorage.clear(); paths.length = 0
  connectedId = 7; listIds = [9001]
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const u = new URL(String(input)), now = Math.floor(Date.now() / 1000)
    paths.push(u.pathname)
    switch (u.pathname) {
      case '/v2/key/info': return json({ info: { user: { id: connectedId, company_id: 0 }, selections: {
        user: ['basic', 'battlestats', 'property', 'attacks', 'hof', 'profile', 'search', ...(hasList ? ['list'] : [])], faction: ['chain'],
      } } })
      case '/v2/user/7/profile': return json({ profile: profile(7) })
      case '/v2/user/8/profile': return json({ profile: profile(8) })
      case '/v2/user/9001/profile': return json({ profile: profile(9001) })
      case '/v2/faction/48572/wars': return json({ wars: { ranked: { war_id: 777, start: now - 60, end: null, target: 7500, winner: null,
        factions: [{ id: 48572, name: 'SCATHE', score: 1200, chain: 23 }, { id: 202, name: 'Synthetic Enemy', score: 900, chain: 12 }],
      } } })
      case '/v2/faction/48572/members': return json({ members: [profile(connectedId)] })
      case '/v2/faction/202/members': return json({ members: [profile(9001)] })
      case '/v2/user/basic': return json({ profile: { id: connectedId, name: profile(connectedId).name } })
      case '/v2/user/battlestats': return json({ battlestats: { total: 100 } })
      case '/v2/faction/48572/basic': return json({ basic: { id: 48572, name: 'SCATHE' } })
      case '/v2/user/search': case '/v2/faction/search': return json({ search: [] })
      case '/v2/user/list': return json(hasList ? { list: listIds.map(id => ({ id })), _metadata: { links: { next: null, prev: null } } }
        : { error: { code: 16, error: 'Missing optional user/list selection' } })
      case '/api/v1/check-key': return json({ is_registered: true, policy_update_required: false })
      case '/api/v1/get-stats': return json([{ player_id: 9001, available_estimates: { bss: { bss_public: 20, bs_estimate: 70, fair_fight: 2, last_updated: now } } }])
      case '/v1/usage': return new Response(null, { status: 204 })
      case '/v1/travel/observations': return json({ observations: [] })
      default: throw new Error(`Unexpected synthetic path: ${u.pathname}`)
    }
  }))
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('authenticated application startup', () => {
  // Real StrictMode startup plus all five screens can exceed the default 5s
  // under shared-runner CPU load. Keep a bounded integration-test deadline.
  it.each([
    ['manual-http', false], ['manual-http', true],
    ['remembered-http', false], ['remembered-http', true],
    ['remembered-secure', false], ['remembered-secure', true],
  ] as const)('enters the actual %s application with optional list=%s', async (mode, permission) => {
    hasList = permission
    vi.stubGlobal('isSecureContext', mode === 'remembered-secure')
    if (mode !== 'remembered-secure') vi.stubGlobal('crypto', {})
    if (mode !== 'manual-http') storeTornApiKey(TEST_KEY, 'device')
    render(<StrictMode><App /></StrictMode>)
    if (mode === 'manual-http') {
      fireEvent.change(screen.getByLabelText('Torn API key'), { target: { value: TEST_KEY } })
      fireEvent.click(screen.getByRole('button', { name: 'CONNECT' }))
      fireEvent.click(await screen.findByRole('button', { name: 'ENTER HONJIN' }))
    }
    await screen.findByRole('navigation', { name: 'Primary' })
    await waitFor(() => expect(screen.getByText('Synthetic Enemy')).toBeInTheDocument())
    await waitFor(() => {
      expect(document.querySelector(permission ? '.personal-target-button--filled' : '.personal-target-button--unknown')).not.toBeNull()
    })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(readStoredTornApiKey()?.apiKey).toBe(TEST_KEY)
    if (!permission) expect(screen.getByText('NEW — TORN TARGETS NINJA STARS')).toBeInTheDocument()
    expect(paths).toContain('/v2/user/list')
    expect(paths.includes('/v1/usage')).toBe(mode === 'remembered-secure')
    for (const title of ['TARGETS', 'HOSPITAL', 'TRAVEL', 'TEAM', 'WAR']) {
      fireEvent.click(within(screen.getByRole('navigation', { name: 'Primary' })).getByRole('button', { name: title }))
      expect(screen.getByRole('heading', { name: title })).toBeInTheDocument()
    }
    fireEvent.click(screen.getByRole('button', { name: 'TARGETS' }))
    fireEvent.click(screen.getByRole('button', { name: 'SPY ROOM' }))
    expect(screen.getByRole('button', { name: 'INDIVIDUAL' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Primary' })).toBeInTheDocument()
  }, 10_000)

  it.each([
    ['updated-key', 'session'], ['updated-key', 'device'],
    ['header', 'session'], ['header', 'device'], ['team', 'device'],
  ] as const)('%s reuses authoritative teardown for %s storage and supports a replacement identity', async (action, persistence) => {
    hasList = action !== 'updated-key'
    vi.stubGlobal('isSecureContext', false)
    const disconnect = vi.spyOn(HonjinSession.prototype, 'disconnect')
    storeTornApiKey(TEST_KEY, persistence)
    localStorage.setItem(THEME_STORAGE_KEY, 'light')
    localStorage.setItem('honjin-non-secret-test-state', 'saved reconnaissance preferences')
    sessionStorage.setItem('honjin-non-secret-session-state', 'retained')
    render(<StrictMode><App /></StrictMode>)
    await screen.findByRole('navigation', { name: 'Primary' })
    await waitFor(() => expect(document.querySelector(hasList ? '.personal-target-button--filled' : '.personal-target-button--unknown')).not.toBeNull())
    // Simulate a stale copy in the other storage mode: both must be removed.
    localStorage.setItem('scathe-honjin:torn-api-key', TEST_KEY)
    sessionStorage.setItem('scathe-honjin:torn-api-key', TEST_KEY)
    if (action === 'updated-key') {
      fireEvent.click(screen.getByText('NEW — TORN TARGETS NINJA STARS'))
      fireEvent.click(screen.getByRole('link', { name: 'CREATE UPDATED CUSTOM KEY' }))
      expect(disconnect).not.toHaveBeenCalled()
      expect(readStoredTornApiKey()?.apiKey).toBe(TEST_KEY)
      expect(screen.getByRole('navigation', { name: 'Primary' })).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'CONNECT UPDATED KEY' }))
    } else if (action === 'header') {
      fireEvent.click(screen.getByRole('button', { name: 'About HONJIN' }))
      const about = screen.getByRole('dialog', { name: 'README / ABOUT' })
      expect(within(about).getByRole('heading', { name: 'CONNECTION' })).toBeInTheDocument()
      expect(within(about).getByText('SyntheticMember')).toBeInTheDocument()
      expect(about).toHaveTextContent('Why HONJIN?')
      expect(about).toHaveTextContent('Your Torn API key is never stored on the HONJIN backend or sent to the Recon Engine.')
      expect(about).toHaveTextContent('Removes your Torn API key from this browser and returns you to the connection screen. Your saved HONJIN preferences and reconnaissance remain intact.')
      fireEvent.click(within(about).getByRole('button', { name: 'DISCONNECT / FORGET KEY' }))
    } else {
      fireEvent.click(within(screen.getByRole('navigation', { name: 'Primary' })).getByRole('button', { name: 'TEAM' }))
      fireEvent.click(screen.getByRole('button', { name: 'DISCONNECT / FORGET DEVICE' }))
    }
    expect(disconnect).toHaveBeenCalledOnce()
    expect(localStorage.getItem('scathe-honjin:torn-api-key')).toBeNull()
    expect(sessionStorage.getItem('scathe-honjin:torn-api-key')).toBeNull()
    expect(screen.getByLabelText('Torn API key')).toHaveValue('')
    expect(screen.queryByRole('navigation', { name: 'Primary' })).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(document.querySelector('.personal-target-button')).toBeNull()
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light')
    expect(localStorage.getItem('honjin-non-secret-test-state')).toBe('saved reconnaissance preferences')
    expect(sessionStorage.getItem('honjin-non-secret-session-state')).toBe('retained')
    connectedId = 8; hasList = true; listIds = []
    fireEvent.change(screen.getByLabelText('Torn API key'), { target: { value: 'SYNTHETICKEY0002' } })
    fireEvent.click(screen.getByRole('button', { name: 'CONNECT' }))
    fireEvent.click(await screen.findByRole('button', { name: 'ENTER HONJIN' }))
    await screen.findByRole('navigation', { name: 'Primary' })
    await waitFor(() => expect(document.querySelector('.personal-target-button--hollow')).not.toBeNull())
    expect(screen.getByRole('button', { name: /Battle stats for SyntheticReplacement/ })).toBeInTheDocument()
    expect(document.querySelector('.personal-target-button--filled')).toBeNull()
    expect(readStoredTornApiKey()?.apiKey).toBe('SYNTHETICKEY0002')
    expect(disconnect).toHaveBeenCalledOnce()
  })
})
