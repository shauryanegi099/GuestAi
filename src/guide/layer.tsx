'use client'
// Where the golden ball lives: above every page, and in none of them.
import { useEffect, useRef, type RefObject } from 'react'
import { usePathname } from 'next/navigation'
import { useStore } from 'zustand'
import { ball } from './ball'
import { useTour } from './tour-store'
import s from './layer.module.css'

export function GuideLayer() {
  const veil = useRef<HTMLDivElement>(null)
  const el = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => ball.start({ veil: veil.current!, ball: el.current!, canvas: canvas.current! }), [])
  const { there, plain } = useStore(ball.state)
  const path = usePathname()
  // Behind the white another page has come. As soon as it has a place for the ball, or at once if it wants none, the light goes back into it.
  useEffect(() => {
    if (path === '/' || path === '/welcome' || !ball.state.getState().covers) return
    void ball.wanted(useTour.getState().at === null ? 60 : 2500).then(() => ball.uncover())
  }, [path])
  return (
    <div aria-hidden="true" data-guide-layer="">
      <div ref={veil} className={s.veil} />
      <div ref={el} className={s.ball} data-there={there} data-plain={plain}>
        <canvas ref={canvas} className={s.canvas} />
      </div>
    </div>
  )
}
/** The golden ball belongs here for as long as this is on the page. */
export function useBall(place: RefObject<HTMLElement | null>, seconds?: number) {
  useEffect(() => {
    void ball.load()
    return ball.put(place.current!, seconds)
  }, [place, seconds])
}
