import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import PlayerName from '../features/shell/PlayerName'
import { normalisePlayerPresence, observedPlayerPresence } from '../intel/presence'

afterEach(cleanup)

describe('shared explicit player presence', () => {
  it.each([
    ['Online', 'online'], [' Idle ', 'idle'], ['OFFLINE', 'offline'],
    [null, 'unknown'], [undefined, 'unknown'], ['Hospital', 'unknown'], ['Travelling', 'unknown'],
  ] as const)('normalises %s without inferring presence from player state', (input, expected) => {
    expect(normalisePlayerPresence(input)).toBe(expected)
  })

  it.each([null, undefined, NaN, -1, 969, 1001])('does not confirm online for missing/invalid/old/future observation %s', observedAt => {
    expect(observedPlayerPresence('Online', observedAt, 1000)).toBe('unknown')
  })

  it('uses observation freshness, not the age of the last action', () => {
    expect(observedPlayerPresence('Online', 1000, 1030)).toBe('online')
    expect(observedPlayerPresence('Online', 1000, 1031)).toBe('unknown')
    expect(observedPlayerPresence('Online', 1000, 1000, true)).toBe('unknown')
    expect(observedPlayerPresence('Online', 1000, null)).toBe('unknown')
  })

  it.each(['online', 'idle', 'offline'] as const)('renders exactly one %s dot immediately before the name', presence => {
    render(<PlayerName name="A long player name" presence={presence} observedAt={1000} now={1000} />)
    const dot = screen.getByRole('img')
    expect(dot).toHaveClass(`presence--${presence}`)
    expect(dot.nextElementSibling).toHaveTextContent('A long player name')
    expect(document.querySelectorAll('.presence')).toHaveLength(1)
  })

  it('downgrades the dot as the existing UI clock advances or a snapshot becomes stale', () => {
    const { rerender } = render(<PlayerName name="Opponent" presence="online" observedAt={1000} now={1000} />)
    expect(screen.getByRole('img', { name: 'Online' })).toBeInTheDocument()
    rerender(<PlayerName name="Opponent" presence="online" observedAt={1000} now={1031} />)
    expect(screen.getByRole('img', { name: 'Presence unknown' })).toHaveClass('presence--unknown')
    rerender(<PlayerName name="Opponent" presence="online" observedAt={1031} now={1031} stale />)
    expect(screen.getByRole('img', { name: 'Presence unknown' })).toBeInTheDocument()
  })
})
