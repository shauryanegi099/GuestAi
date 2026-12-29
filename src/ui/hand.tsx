'use client'
import { useEffect } from 'react'

/** Whether somebody works with the hand or with the keyboard right now. base.css draws the cursor of the keyboard only for the keyboard. */
export function ByHand() {
  useEffect(() => {
    const { dataset } = document.documentElement
    const hand = () => void (dataset.by = 'hand')
    const keys = (e: KeyboardEvent) => {
      // A browser that fills something in by itself sends a key without a name, and that was no hand on the keyboard.
      if (e.key && !['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) delete dataset.by
    }
    addEventListener('pointerdown', hand, true)
    addEventListener('keydown', keys, true)
    return () => {
      removeEventListener('pointerdown', hand, true)
      removeEventListener('keydown', keys, true)
    }
  }, [])
  return null
}
