import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import { ConfirmContext } from './useConfirm'
import type { ConfirmOptions } from './useConfirm'
import { Modal } from './ui'

type Pending = ConfirmOptions & { resolve: (ok: boolean) => void }

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null)

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setPending((prev) => {
        if (prev) prev.resolve(false)
        return { ...options, resolve }
      })
    })
  }, [])

  function close(ok: boolean) {
    if (!pending) return
    pending.resolve(ok)
    setPending(null)
  }

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {pending && (
        <Modal variant="dialog" title={pending.title} onClose={() => close(false)}>
          <p style={{ margin: '0 0 8px', lineHeight: 1.55 }}>{pending.message}</p>
          <div className="modal-foot">
            <button type="button" className="btn" autoFocus={Boolean(pending.danger)} onClick={() => close(false)}>{pending.cancelText ?? 'Huỷ'}</button>
            <button
              type="button"
              className={`btn ${pending.danger ? 'danger-fill' : 'primary'}`}
              autoFocus={!pending.danger}
              onClick={() => close(true)}
            >
              {pending.confirmText ?? 'Xác nhận'}
            </button>
          </div>
        </Modal>
      )}
    </ConfirmContext.Provider>
  )
}
