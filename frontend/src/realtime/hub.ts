import { HubConnectionBuilder, LogLevel } from '@microsoft/signalr'
import type { HubConnection } from '@microsoft/signalr'
import { apiBaseUrl, getAccessToken } from '../api/client'

type Listener = (payload: unknown) => void

let connection: HubConnection | null = null
let activeConsumers = 0
let stopTimer: number | null = null
const listeners = new Map<string, Set<Listener>>()

function ensureConnection(): HubConnection {
  if (connection) return connection
  const url = new URL('/hubs/crm', apiBaseUrl()).toString()
  connection = new HubConnectionBuilder()
    .withUrl(url, {
      accessTokenFactory: () => getAccessToken() ?? '',
      withCredentials: true,
    })
    .withAutomaticReconnect([0, 2000, 5000, 15000])
    .configureLogging(LogLevel.Warning)
    .build()

  for (const eventName of ['NotificationUpdated', 'PipelineUpdated', 'QuoteApprovalRequested']) {
    connection.on(eventName, (payload: unknown) => {
      listeners.get(eventName)?.forEach((fn) => fn(payload))
    })
  }
  return connection
}

export async function startRealtime(): Promise<void> {
  if (!getAccessToken()) return
  activeConsumers += 1
  if (stopTimer !== null) {
    window.clearTimeout(stopTimer)
    stopTimer = null
  }
  const conn = ensureConnection()
  if (conn.state === 'Disconnected') {
    try {
      await conn.start()
    } catch {
      // Sẽ tự kết nối lại khi backend sẵn sàng
    }
  }
}

export async function stopRealtime(): Promise<void> {
  activeConsumers = Math.max(0, activeConsumers - 1)
  if (activeConsumers > 0) return
  if (stopTimer !== null) window.clearTimeout(stopTimer)
  stopTimer = window.setTimeout(() => {
    stopTimer = null
    if (activeConsumers === 0 && connection && connection.state !== 'Disconnected') {
      void connection.stop().catch(() => {})
    }
  }, 150)
}

export function subscribeRealtime(eventName: string, handler: Listener): () => void {
  let set = listeners.get(eventName)
  if (!set) {
    set = new Set()
    listeners.set(eventName, set)
  }
  set.add(handler)
  return () => {
    set?.delete(handler)
  }
}
