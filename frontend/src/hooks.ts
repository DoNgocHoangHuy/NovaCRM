import { useCallback, useEffect, useState } from 'react'
import type { DependencyList } from 'react'
import { errorMessage, isAbortError } from './api/client'

/** Tải dữ liệu với AbortController thực thụ để huỷ HTTP request cũ khi tham số đổi hoặc unmount. */
export function useApi<T>(loader: (signal: AbortSignal) => Promise<T>, deps: DependencyList) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    loader(controller.signal)
      .then((d) => {
        if (!controller.signal.aborted) {
          setData(d)
          setError(null)
        }
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted && !isAbortError(e)) {
          setError(errorMessage(e))
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => {
      controller.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])

  const reload = useCallback(() => setTick((t) => t + 1), [])
  return { data, error, loading, reload }
}

/** Trì hoãn cập nhật giá trị khi người dùng gõ liên tục (tránh spam API). */
export function useDebounce<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs)
    return () => window.clearTimeout(timer)
  }, [value, delayMs])
  return debounced
}
