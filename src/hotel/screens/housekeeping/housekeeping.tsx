'use client'
// Two pages in one: the desk sees the day of everybody who cleans, and whoever cleans sees one room after the other.
import { useMe } from '../../app'
import { Desk } from './desk'
import { Mine } from './mine'

export function Housekeeping() {
  return useMe().role === 'cleaner' ? <Mine /> : <Desk />
}
