/**
 * Start electron-vite in dev mode with a clean environment.
 *
 * Editor-hosted terminals (VS Code, Cursor — anything that is itself an Electron app) export
 * ELECTRON_RUN_AS_NODE=1. electron-vite passes its environment down to the electron it spawns,
 * and that variable makes electron boot as plain Node: no window appears and `require('electron')`
 * hands back a path string instead of the API. Dropping it here means `npm run dev` behaves the
 * same inside the editor as it does in a normal shell.
 */
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE

const cli = require.resolve('electron-vite/bin/electron-vite.js')
const child = spawn(process.execPath, [cli, ...(process.argv.slice(2).length ? process.argv.slice(2) : ['dev'])], {
  stdio: 'inherit',
  env
})

child.on('exit', (code) => process.exit(code ?? 1))
