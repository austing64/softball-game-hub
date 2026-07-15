import { contextBridge, ipcRenderer } from 'electron'
import { createApi, type Invoke } from '../shared/api'

/**
 * Inside Electron, calls go over IPC. The API surface itself lives in shared/api.ts, because
 * the phone build has to expose exactly the same one over HTTP.
 */
const invoke: Invoke = <T,>(channel: string, ...args: unknown[]): Promise<T> =>
  ipcRenderer.invoke(channel, ...args) as Promise<T>

contextBridge.exposeInMainWorld('api', createApi(invoke))

export type { Api } from '../shared/api'
