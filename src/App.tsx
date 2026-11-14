import Onboarding from './features/onboarding/Onboarding'
import AppErrorBoundary from './app/AppErrorBoundary'

function App() {
  return <AppErrorBoundary><Onboarding /></AppErrorBoundary>
}

export default App
