import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { join } from 'path'
import { closeDb } from './db'
import { callHandler, handlers } from './handlers'
import { restore } from './services/regions'
import { startServer, stopServer } from './server'

// userData is derived from the app name, and an unpackaged Electron defaults that to
// "Electron" — which would put the development regions in a different folder from the packaged
// ones. Pin it so there is one set of regions wherever the app is run from.
app.setName('Softball Hub')

/** The desktop window talks to the same handler table the phone does, just over IPC. */
function registerIpc(): void {
  for (const channel of Object.keys(handlers)) {
    ipcMain.handle(channel, (_event, ...args) => callHandler(channel, args))
  }
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#0f172a',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  win.on('ready-to-show', () => win.show())

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  // electron-vite serves the renderer from a dev server while developing, and from the
  // bundled output once packaged.
  if (process.env.ELECTRON_RENDERER_URL) {
    win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  // Reopen (and migrate) the region that was open last, up front, so a failure here surfaces at
  // launch rather than on the first click. With none, the app opens on the Regions page.
  restore()
  registerIpc()

  // The phone loads the built renderer over HTTP. In dev that bundle may not exist yet — the
  // desktop window is served by Vite instead — so phone access needs `npm run build` once.
  startServer(join(__dirname, '../renderer'), callHandler)

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('will-quit', () => {
  stopServer()
  closeDb()
})
