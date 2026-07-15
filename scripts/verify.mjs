/**
 * Launch the headless verification entry point under a real Electron runtime.
 *
 * Editor-hosted terminals (VS Code, and anything else built on Electron) export
 * ELECTRON_RUN_AS_NODE=1. Inheriting that makes the electron binary boot as plain Node, where
 * `require('electron')` yields a path string instead of the API — so `app` is undefined and
 * nothing runs. Strip it before spawning.
 */
import { spawn } from 'node:child_process'
import electron from 'electron'

const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE

const child = spawn(electron, ['out/main/verify.js', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env
})

child.on('exit', (code) => process.exit(code ?? 1))
