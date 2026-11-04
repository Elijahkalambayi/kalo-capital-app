import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { AppShell, PublicShell } from './components/Layout'
import { useKalo } from './lib/store'
import { AboutPrototype, LogIn, NotFound, SignUp, Welcome } from './pages/Public'
import { Onboarding } from './pages/Onboarding'
import { ActivityPage, Dashboard } from './pages/Dashboard'
import { Invest, OpportunityPage, Portfolio } from './pages/Invest'
import { Credit } from './pages/Credit'
import { Trust } from './pages/Trust'
import { Wallet } from './pages/Wallet'
import { Settings } from './pages/Settings'

function RequireAuth({ onboarded }: { onboarded: boolean }) {
  const { account, data } = useKalo()
  const loc = useLocation()
  if (!account || !data) return <Navigate to="/login" replace state={{ from: loc.pathname }} />
  if (onboarded && !data.profile.onboarded) return <Navigate to="/onboarding" replace />
  return <Outlet />
}

function GuestOnly() {
  const { account, data } = useKalo()
  if (account && data) return <Navigate to={data.profile.onboarded ? '/app' : '/onboarding'} replace />
  return <Outlet />
}

export default function App() {
  return (
    <Routes>
      <Route element={<PublicShell />}>
        <Route path="/" element={<Welcome />} />
        <Route path="/about-prototype" element={<AboutPrototype />} />
        <Route element={<GuestOnly />}>
          <Route path="/signup" element={<SignUp />} />
          <Route path="/login" element={<LogIn />} />
        </Route>
        <Route element={<RequireAuth onboarded={false} />}>
          <Route path="/onboarding" element={<Onboarding />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Route>
      <Route element={<RequireAuth onboarded />}>
        <Route element={<AppShell />}>
          <Route path="/app" element={<Dashboard />} />
          <Route path="/activity" element={<ActivityPage />} />
          <Route path="/invest" element={<Invest />} />
          <Route path="/invest/portfolio" element={<Portfolio />} />
          <Route path="/invest/:id" element={<OpportunityPage />} />
          <Route path="/credit" element={<Credit />} />
          <Route path="/trust" element={<Trust />} />
          <Route path="/wallet" element={<Wallet />} />
          <Route path="/settings" element={<Settings />} />
        </Route>
      </Route>
    </Routes>
  )
}
