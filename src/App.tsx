import { StoreProvider, useStore } from './lib/store'
import { Skeleton, Toasts } from './components/ui'
import { PublicHome, PublicHolder, PublicShell } from './pages/Public'
import Login from './pages/Login'
import AdminShell from './pages/AdminShell'
import Dashboard from './pages/Dashboard'
import Ledger, { AgentDetail, HolderLedger } from './pages/Ledger'
import Remittances from './pages/Remittances'
import Registration from './pages/Registration'
import Plans from './pages/Plans'
import AgentManagement from './pages/AgentManagement'
import Reports from './pages/Reports'
import { AgentCollections, AgentHolderLedger, AgentShell } from './pages/AgentPortal'

function Router() {
  const { route: r, user, authReady, dataVersion } = useStore()

  if (r.name === 'home') {
    return (
      <PublicShell>
        <PublicHome />
      </PublicShell>
    )
  }
  if (r.name === 'public-holder') {
    return (
      <PublicShell>
        <PublicHolder id={r.id} />
      </PublicShell>
    )
  }
  if (!authReady) {
    return (
      <div className="mx-auto max-w-xl p-10">
        <Skeleton rows={4} />
      </div>
    )
  }
  if (r.name === 'login' || !user) {
    return <Login />
  }

  if (user.role === 'agent') {
    return (
      <AgentShell>
        {r.name === 'agent-holder' ? <AgentHolderLedger key={r.id} id={r.id} /> : <AgentCollections />}
      </AgentShell>
    )
  }

  return (
    <AdminShell>
      {r.name === 'ledger' && <Ledger key={`l-${dataVersion}`} tab={r.tab} />}
      {r.name === 'dashboard' && <Dashboard key={`d-${dataVersion}`} />}
      {r.name === 'remittances' && <Remittances key={`rem-${dataVersion}`} focusAgentId={r.agentId} />}
      {r.name === 'holder' && <HolderLedger key={`${r.id}-${dataVersion}`} id={r.id} />}
      {r.name === 'agent' && <AgentDetail key={`${r.id}-${dataVersion}`} id={r.id} />}
      {r.name === 'registration' && <Registration tab={r.tab} />}
      {r.name === 'plans' && <Plans />}
      {r.name === 'agent-management' && <AgentManagement key={`am-${dataVersion}`} />}
      {r.name === 'reports' && <Reports initialTab={r.tab} />}
    </AdminShell>
  )
}

export default function App() {
  return (
    <StoreProvider>
      <Router />
      <Toasts />
    </StoreProvider>
  )
}
