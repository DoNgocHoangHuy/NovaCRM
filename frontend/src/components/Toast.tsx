import { useCallback, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Icon } from './icons'
import { ToastContext } from './useToast'
import type { ToastContextValue, ToastType } from './useToast'

type ToastItem = { id: number; message: string; type: ToastType }
let nextToastId = 1

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])

  const dismiss = useCallback((id: number) => {
    setItems((cur) => cur.filter((x) => x.id !== id))
  }, [])

  const notify = useCallback((message: string, type: ToastType = 'info') => {
    const id = nextToastId++
    setItems((cur) => [...cur.slice(-4), { id, message, type }])
    window.setTimeout(() => dismiss(id), 3800)
  }, [dismiss])

  const value = useMemo<ToastContextValue>(
    () => ({
      notify,
      success: (m) => notify(m, 'success'),
      error: (m) => notify(m, 'error'),
      info: (m) => notify(m, 'info'),
    }),
    [notify],
  )

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-stack">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.type}`} role={t.type === 'error' ? 'alert' : 'status'} aria-live={t.type === 'error' ? 'assertive' : 'polite'}>
            <Icon name={t.type === 'success' ? 'check' : t.type === 'info' ? 'info' : 'alert'} size={16} />
            <span>{t.message}</span>
            <button type="button" className="toast-close" onClick={() => dismiss(t.id)} aria-label="Đóng thông báo">
              <Icon name="x" size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
