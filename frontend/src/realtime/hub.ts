import { HubConnectionBuilder, HubConnectionState, LogLevel } from '@microsoft/signalr'
import type { HubConnection } from '@microsoft/signalr'
import { apiBaseUrl, getAccessToken, refreshSession, session } from '../api/client'

type Listener = (payload: unknown) => void

let connection: HubConnection | null = null
let activeConsumers = 0
let stopTimer: number | null = null
let retryTimer: number | null = null
const listeners = new Map<string, Set<Listener>>()

async function resolveFreshToken(): Promise<string> {
  const s = session.get()
  if (!s) return ''
  const exp = Date.parse(s.accessTokenExpiresAt)
  if (!Number.isNaN(exp) && exp - Date.now() < 60_000) {
    await refreshSession()
  }
  return getAccessToken() ?? ''
}

function scheduleRetry() {
  if (activeConsumers <= 0 || retryTimer !== null || !getAccessToken()) return
  retryTimer = window.setTimeout(() => {
    retryTimer = null
    if (activeConsumers > 0 && getAccessToken()) {
      void connectIfNeeded()
    }
  }, 5000)
}

function ensureConnection(): HubConnection {
  if (connection) return connection
  const url = new URL('/hubs/crm', apiBaseUrl()).toString()
  connection = new HubConnectionBuilder()
    .withUrl(url, {
      accessTokenFactory: () => resolveFreshToken(),
      withCredentials: true,
    })
    .withAutomaticReconnect([0, 2000, 5000, 15000, 30000])
    .configureLogging(LogLevel.Warning)
    .build()

  for (const eventName of ['NotificationUpdated', 'PipelineUpdated', 'QuoteApprovalRequested', 'SessionRevoked']) {
    connection.on(eventName, (payload: unknown) => {
      listeners.get(eventName)?.forEach((fn) => fn(payload))
    })
  }
  connection.onclose(() => {
    if (activeConsumers > 0 && getAccessToken()) scheduleRetry()
  })
  return connection
}

async function connectIfNeeded(): Promise<void> {
  const conn = ensureConnection()
  if (conn.state === HubConnectionState.Disconnecting) {
    scheduleRetry()
    return
  }
  if (conn.state === HubConnectionState.Disconnected) {
    try {
      await conn.start()
    } catch {
      scheduleRetry()
    }
  }
}

export async function startRealtime(): Promise<void> {
  if (!getAccessToken()) return
  activeConsumers += 1
  if (stopTimer !== null) {
    window.clearTimeout(stopTimer)
    stopTimer = null
  }
  await connectIfNeeded()
}

export async function stopRealtime(): Promise<void> {
  activeConsumers = Math.max(0, activeConsumers - 1)
  if (activeConsumers > 0) return
  if (retryTimer !== null) {
    window.clearTimeout(retryTimer)
    retryTimer = null
  }
  if (stopTimer !== null) window.clearTimeout(stopTimer)
  stopTimer = window.setTimeout(() => {
    stopTimer = null
    if (activeConsumers === 0 && connection && connection.state !== HubConnectionState.Disconnected) {
      void connection.stop().catch(() => {})
    }
  }, 150)
}

export async function restartRealtime(): Promise<void> {
  if (connection && connection.state !== HubConnectionState.Disconnected) {
    await connection.stop().catch(() => {})
  }
  if (activeConsumers > 0 && getAccessToken()) {
    await connectIfNeeded()
  }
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
