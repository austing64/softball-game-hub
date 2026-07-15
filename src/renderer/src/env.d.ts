/// <reference types="vite/client" />
import type { Api } from '../../shared/api'

declare global {
  interface Window {
    /** Put here by the preload inside Electron, or built over HTTP in a phone browser. */
    api: Api
  }
}

export {}
