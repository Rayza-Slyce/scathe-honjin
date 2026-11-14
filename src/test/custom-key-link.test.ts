import { describe, expect, it } from 'vitest'
import { TORN_CUSTOM_KEY_URL } from '../features/onboarding/links'
import { REQUIRED_TORN_EXPLICIT_SELECTIONS, TORN_CUSTOM_KEY_SELECTIONS, getMissingRequiredTornSelections } from '../api/torn/onboarding'

const expectedUser = ['basic', 'battlestats', 'property', 'attacks', 'hof', 'profile', 'search', 'list']
const expectedFaction = ['wars', 'chain', 'members', 'search']
const creation = () => new URLSearchParams(new URL(TORN_CUSTOM_KEY_URL).hash.slice('#tab=api?'.length))

describe('complete HONJIN and FFScouter custom-key creation', () => {
  it('retains every previous selection plus Targets and current FFScouter core requirements', () => {
    expect([...TORN_CUSTOM_KEY_SELECTIONS.user]).toEqual(expectedUser)
    expect([...TORN_CUSTOM_KEY_SELECTIONS.faction]).toEqual(expectedFaction)
    expect(expectedUser).toEqual(expect.arrayContaining(['basic', 'battlestats', 'hof', 'attacks']))
    expect(creation().get('user')?.split(',')).toEqual(expectedUser)
    expect(creation().get('faction')?.split(',')).toEqual(expectedFaction)
    expect(new Set(creation().get('user')!.split(',')).size).toBe(expectedUser.length)
  })

  it('enables the official sensitive-data option alongside hof, rather than requesting a broader key', () => {
    const url = new URL(TORN_CUSTOM_KEY_URL), params = creation()
    expect(url.origin + url.pathname).toBe('https://www.torn.com/preferences.php')
    expect(url.search).toBe('')
    expect(url.hash.startsWith('#tab=api?')).toBe(true)
    expect(params.get('step')).toBe('addNewKey')
    expect(params.get('title')).toBe('SCATHE-HONJIN')
    expect(params.getAll('sensitiveData')).toEqual(['1'])
    expect([...params.keys()]).toEqual(['step', 'title', 'user', 'faction', 'sensitiveData'])
    // No access-level override, full-access logs, extra scopes or faction AA selections.
    expect(params.has('access')).toBe(false)
    expect(params.has('level')).toBe(false)
    expect(params.has('torn')).toBe(false)
    expect(params.get('user')?.split(',')).not.toContain('log')
    expect(params.get('user')?.split(',')).not.toContain('personalstats') // Optional for registration, per FFScouter's current OpenAPI.
    expect(params.get('faction')?.split(',')).toEqual(expectedFaction)
  })

  it('keeps list optional and does not require the optional FFScouter personalstats selection', () => {
    expect(REQUIRED_TORN_EXPLICIT_SELECTIONS).toEqual({
      user: ['basic', 'battlestats', 'property', 'attacks', 'hof'], faction: ['chain'],
    })
    expect(getMissingRequiredTornSelections({ info: {
      user: { id: 7, company_id: 0 }, selections: { user: [...REQUIRED_TORN_EXPLICIT_SELECTIONS.user], faction: ['chain'] },
    } })).toEqual([])
  })
})
