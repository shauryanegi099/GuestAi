'use client'
import { useApp } from '../app'

/** What a page has kept for the next visit, for something that only wants to read it. */
export const useKeptNow = <T>(key: string) => useApp().kept.get(key) as T | undefined
