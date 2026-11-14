import { Component, type ReactNode } from 'react'
import { clearStoredTornApiKey } from '../security/api-key-storage'
import './app-recovery.css'

interface Props {
  children: ReactNode
  reload?: () => void
}

/** A last-resort recovery surface; never render or transmit raw errors/keys. */
export default class AppErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() { return { failed: true } }

  private reload = () => {
    if (this.props.reload) this.props.reload()
    else window.location.reload()
  }

  private forget = () => {
    clearStoredTornApiKey()
    this.reload()
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="app-recovery">
        <section role="alert" aria-labelledby="recovery-heading">
          <img src="/icons/pwa-192.png" width="64" height="64" alt="" />
          <h1 id="recovery-heading">HONJIN could not display this session</h1>
          <p>Reload to retry. If the problem returns, forget the saved key and reconnect.</p>
          <div className="app-recovery__actions">
            <button type="button" onClick={this.reload}>RELOAD HONJIN</button>
            <button type="button" onClick={this.forget}>FORGET KEY AND RECONNECT</button>
          </div>
        </section>
      </main>
    )
  }
}
