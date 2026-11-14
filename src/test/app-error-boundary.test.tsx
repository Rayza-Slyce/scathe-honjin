import { useEffect } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AppErrorBoundary from '../app/AppErrorBoundary'
import { readStoredTornApiKey, storeTornApiKey } from '../security/api-key-storage'

afterEach(() => { cleanup(); localStorage.clear(); sessionStorage.clear(); vi.restoreAllMocks() })
function Broken({ effect = false }: { effect?: boolean }) {
  useEffect(() => { if (effect) throw new Error('Synthetic private failure details') }, [effect])
  if (!effect) throw new Error('Synthetic private failure details')
  return <p>Authenticated content</p>
}

describe('application recovery boundary', () => {
  it.each([false, true])('replaces an unexpected render/effect failure with safe recovery controls (effect=%s)', effect => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    storeTornApiKey('SYNTHETICKEY0001', 'device')
    const reload = vi.fn()
    render(<AppErrorBoundary reload={reload}><Broken effect={effect} /></AppErrorBoundary>)
    expect(screen.getByRole('alert')).toHaveTextContent('HONJIN could not display this session')
    expect(document.body).not.toHaveTextContent('Synthetic private failure details')
    expect(document.body).not.toHaveTextContent('SYNTHETICKEY0001')
    fireEvent.click(screen.getByRole('button', { name: 'RELOAD HONJIN' }))
    expect(reload).toHaveBeenCalledOnce()
    expect(readStoredTornApiKey()?.apiKey).toBe('SYNTHETICKEY0001')
    fireEvent.click(screen.getByRole('button', { name: 'FORGET KEY AND RECONNECT' }))
    expect(reload).toHaveBeenCalledTimes(2)
    expect(readStoredTornApiKey()).toBeNull()
  })

  it('renders a healthy app normally', () => {
    render(<AppErrorBoundary><p>Normal authenticated interface</p></AppErrorBoundary>)
    expect(screen.getByText('Normal authenticated interface')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
