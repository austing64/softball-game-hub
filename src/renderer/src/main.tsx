import React from 'react'
import ReactDOM from 'react-dom/client'
import { createApi, httpInvoke } from '@shared/api'
import App from './App'
import './index.css'

/**
 * Inside Electron the preload already put `api` on the window, backed by IPC. Opened from a
 * phone browser there is no preload, so we build the identical API over HTTP against whichever
 * host served the page. Every screen below is written against `window.api` and neither knows
 * nor cares which of the two it got.
 */
if (!window.api) {
  window.api = createApi(httpInvoke(window.location.origin))
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
