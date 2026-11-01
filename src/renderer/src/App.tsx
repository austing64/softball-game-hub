import { useEffect, useState } from 'react'
import { HashRouter, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import QRCode from 'qrcode'
import GamePage from './pages/GamePage'
import MyTeam, { MyTeamHome } from './pages/MyTeam'
import Offseason from './pages/Offseason'
import PlayerProfile from './pages/PlayerProfile'
import Players from './pages/Players'
import Regions, { restartIn } from './pages/Regions'
import SeasonDetail from './pages/SeasonDetail'
import Seasons from './pages/Seasons'
import Stats from './pages/Stats'
import TeamProfile from './pages/TeamProfile'
import Teams from './pages/Teams'
import { useApi } from './lib/useApi'
import type { Region } from '@shared/types'
import { ConfirmHost, Loading } from './components/ui'

const NAV = [
  { to: '/my-team', label: 'My Team' },
  { to: '/seasons', label: 'Seasons' },
  { to: '/teams', label: 'Teams' },
  { to: '/players', label: 'Players' },
  { to: '/stats', label: 'Stats' }
]

/** Are we in the desktop app, or a phone browser pointed at it? */
const isDesktop = (): boolean => navigator.userAgent.includes('Electron')

/** The phone address as a QR code: point the phone's camera at it to open the app. */
function PhoneQr({ url, size }: { url: string; size: number }): JSX.Element | null {
  const [svg, setSvg] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    QRCode.toString(url, { type: 'svg', margin: 2, errorCorrectionLevel: 'M', color: { dark: '#0f1a15', light: '#ffffff' } })
      .then((s) => live && setSvg(s))
      .catch(() => live && setSvg(null))
    return () => {
      live = false
    }
  }, [url])
  if (!svg) return null
  return (
    <div
      className="overflow-hidden rounded bg-white [&>svg]:h-full [&>svg]:w-full"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`QR code for ${url}`}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}

function PhoneHint(): JSX.Element | null {
  const url = useApi(() => window.api.app.phoneUrl())
  const [big, setBig] = useState(false)
  // Only worth showing on the desktop — on the phone you are already here.
  if (!isDesktop() || !url.data) return null

  return (
    <div className="mt-auto hidden rounded border border-field-800 p-3 md:block">
      <p className="text-xs uppercase tracking-wider text-chalk/40">Play on your phone</p>
      <button onClick={() => setBig(true)} className="mt-2 block" title="Show a bigger code">
        <PhoneQr url={url.data} size={120} />
      </button>
      <p className="mt-2 break-all font-score text-xs text-chalk/70">{url.data}</p>
      <p className="mt-1 text-xs text-chalk/30">Scan with your phone&apos;s camera. Same Wi-Fi; keep this app open.</p>
      {big && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-black/80"
          onClick={() => setBig(false)}
        >
          <PhoneQr url={url.data} size={360} />
          <p className="font-score text-lg text-chalk">{url.data}</p>
          <p className="text-sm text-chalk/50">Point your phone&apos;s camera at the code. Click anywhere to close.</p>
        </div>
      )}
    </div>
  )
}

function Nav({ region }: { region: Region }): JSX.Element {
  const path = useLocation().pathname
  // The hub lives under /seasons/:id/my-team, but it belongs to the My Team tab.
  const onHub = path.endsWith('/my-team')
  const onRegions = path === '/regions'
  return (
    <nav className="flex shrink-0 flex-col gap-2 border-b border-field-800 bg-field-900 p-3 md:w-52 md:gap-1 md:border-b-0 md:border-r md:p-4">
      <div className="hidden px-2 md:mb-4 md:block">
        <p className="text-lg font-semibold tracking-tight">Softball Hub</p>
        <p className="text-xs text-chalk/40">Local scorekeeping</p>
      </div>

      {/* The open region, and the way to the others. */}
      <NavLink
        to="/regions"
        title="Switch region"
        className={`flex items-center justify-between gap-2 rounded border px-3 py-1.5 text-sm md:mb-4 md:py-2 ${
          onRegions ? 'border-field-600 bg-field-700' : 'border-field-800 hover:bg-field-800'
        }`}
      >
        <span className="min-w-0 truncate">
          <span className="mr-1 text-xs uppercase tracking-wider text-chalk/40 md:block">Region</span>
          <span className="md:block md:truncate">{region.name}</span>
        </span>
        <span className="shrink-0 text-xs text-chalk/40">Switch</span>
      </NavLink>

      <ul className="flex gap-1 md:flex-none md:flex-col md:space-y-1">
        {NAV.map((item) => (
          <li key={item.to} className="flex-1 md:flex-none">
            <NavLink
              to={item.to}
              className={({ isActive: matched }) => {
                const isActive = item.to === '/my-team' ? matched || onHub : matched && !(onHub && item.to === '/seasons')
                return `block rounded px-3 py-2 text-center text-sm transition-colors md:text-left ${
                  isActive ? 'bg-field-700 text-chalk' : 'text-chalk/60 hover:bg-field-800'
                }`
              }}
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

/** How often a phone checks the desktop hasn't switched region under it. */
const REGION_CHECK_MS = 10_000

export default function App(): JSX.Element {
  const current = useApi(() => window.api.regions.current())
  const region = current.data

  // The desktop can switch region while a phone is open on another. Start over in the new one
  // rather than show one region's pages with another's data.
  useEffect(() => {
    if (current.loading) return
    const check = (): void => {
      if (document.visibilityState !== 'visible') return
      void window.api.regions.current().then((now) => {
        if ((now?.id ?? null) !== (region?.id ?? null)) restartIn(now ? '/seasons' : '/regions')
      })
    }
    const timer = window.setInterval(check, REGION_CHECK_MS)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [current.loading, region?.id])

  if (current.loading && current.data === undefined) {
    return (
      <div className="p-8">
        <Loading />
      </div>
    )
  }

  // Nothing is open: the regions are the whole app until one is.
  if (!region) {
    return (
      <HashRouter>
        <div className="h-screen overflow-y-auto p-4 md:p-8">
          <div className="mx-auto max-w-4xl">
            <p className="mb-6 text-lg font-semibold tracking-tight">Softball Hub</p>
            <Regions />
          </div>
        </div>
        <ConfirmHost />
      </HashRouter>
    )
  }

  return (
    <HashRouter>
      {/* Sidebar on a desktop, a top bar on a phone. */}
      <div className="flex h-screen flex-col overflow-hidden md:flex-row">
        <Nav region={region} />
        <main className="flex-1 overflow-y-auto p-4 md:p-8">
          <Routes>
            <Route path="/regions" element={<Regions />} />
            <Route path="/" element={<Navigate to='/seasons' replace />} />
            <Route path='/seasons' element={<Seasons />} />
            <Route path="/seasons/:seasonId" element={<SeasonDetail />} />
            <Route path="/seasons/:seasonId/offseason" element={<Offseason />} />
            <Route path="/seasons/:seasonId/my-team" element={<MyTeam />} />
            <Route path='/my-team' element={<MyTeamHome />} />
            <Route path="/games/:gameId" element={<GamePage />} />
            <Route path="/teams" element={<Teams />} />
            <Route path="/teams/:teamId" element={<TeamProfile />} />
            <Route path="/players" element={<Players />} />
            <Route path="/players/:playerId" element={<PlayerProfile />} />
            <Route path="/stats" element={<Stats />} />
          </Routes>
        </main>
      </div>
      <ConfirmHost />
    </HashRouter>
  )
}
