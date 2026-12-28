'use client'
import { useCallback } from 'react'
import { useApp } from '../app'

/** Asks the server something that is not part of the hotel in this browser, such as what was done last month. */
export function useServer(): (path: string, body?: unknown) => Promise<unknown> {
  const { store } = useApp()
  return useCallback((path, body) => store.ask(path, body), [store])
}
