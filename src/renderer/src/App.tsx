import { HashRouter, NavLink, Navigate, Route, Routes } from 'react-router-dom'
import GamePage from './pages/GamePage'
import Offseason from './pages/Offseason'
import Players from './pages/Players'
import SeasonDetail from './pages/SeasonDetail'
import Seasons from './pages/Seasons'
import Stats from './pages/Stats'
import Teams from './pages/Teams'
import { useApi } from './lib/useApi'

const NAV = [
  { to: '/seasons', label: 'Seasons' },
  { to: '/teams', label: 'Teams' },
  { to: '/players', label: 'Players' },
  { to: '/stats', label: 'Stats' }
]

/** Are we in the desktop app, or a phone browser pointed at it? */
const isDesktop = (): boolean => navigator.userAgent.includes('Electron')

function PhoneHint(): JSX.Element | null {
  const url = useApi(() => window.api.app.phoneUrl())
  // Only worth showing on the desktop — on the phone you are already here.
  if (!isDesktop() || !url.data) return null

  return (
    <div className="mt-auto hidden rounded border border-field-800 p-3 md:block">
      <p className="text-xs uppercase tracking-wider text-chalk/40">Play on your phone</p>
      <p className="mt-1 break-all font-score text-xs text-chalk/70">{url.data}</p>
      <p className="mt-1 text-xs text-chalk/30">Same Wi-Fi. Keep this app open.</p>
    </div>
  )
}

function Nav(): JSX.Element {
  return (
    <nav className="flex shrink-0 gap-1 border-b border-field-800 bg-field-900 p-3 md:w-52 md:flex-col md:border-b-0 md:border-r md:p-4">
      <div className="mb-0 hidden px-2 md:mb-8 md:block">
        <p className="text-lg font-semibold tracking-tight">Softball Hub</p>
        <p className="text-xs text-chalk/40">Local scorekeeping</p>
      </div>

      <ul className="flex flex-1 gap-1 md:flex-none md:flex-col md:space-y-1">
        {NAV.map((item) => (
          <li key={item.to} className="flex-1 md:flex-none">
            <NavLink
              to={item.to}
              className={({ isActive }) =>
                `block rounded px-3 py-2 text-center text-sm transition-colors md:text-left ${
                  isActive ? 'bg-field-700 text-chalk' : 'text-chalk/60 hover:bg-field-800'
                }`
              }
            >
              {item.label}
            </NavLink>
          </li>
        ))}
      </ul>

      <PhoneHint />
    </nav>
  )
}

export default function App(): JSX.Element {
  return (
    <HashRouter>
      {/* Sidebar on a desktop, a top bar on a phone. */}
      <div className="flex h-screen flex-col overflow-hidden md:flex-row">
        <Nav />
        <main className="flex-1 overflow-y-auto p-4 md:p-8">
          <Routes>
            <Route path="/" element={<Navigate to="/seasons" replace />} />
            <Route path="/seasons" element={<Seasons />} />
            <Route path="/seasons/:seasonId" element={<SeasonDetail />} />
            <Route path="/seasons/:seasonId/offseason" element={<Offseason />} />
            <Route path="/games/:gameId" element={<GamePage />} />
            <Route path="/teams" element={<Teams />} />
            <Route path="/players" element={<Players />} />
            <Route path="/stats" element={<Stats />} />
          </Routes>
        </main>
      </div>
    </HashRouter>
  )
}
