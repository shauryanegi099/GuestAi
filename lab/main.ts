// The bench: every function of the 3D hotel behind a button, and every picture behind an address.
// ?shot=building|arrival|floors|floor|room|board|mini &floor=2 &room=209 &building=presque &size=800x500 &hour=11 &still &quality=high &bare
// ?shot=arrival plays the opening. With &still it is only the picture that the opening begins with. ?shot=floors&opening plays it to another picture.
import { frame, mixPose } from '../src/stage/camera'
import { planOf } from '../src/stage/plan'
import { Stage } from '../src/stage/stage'
import type { RoomState, Shot, StageOptions, StageRoom } from '../src/stage/types'
import { HOTELS, hotelFrom, roomsOf, statesOf } from './hotels'

const q = new URLSearchParams(location.search)
const canvas = document.querySelector('canvas')!
const hand = document.querySelector<HTMLElement>('#hand')!
const tip = document.querySelector<HTMLElement>('#tip')!
const panel = document.querySelector<HTMLFormElement>('#panel')!
document.body.classList.toggle('bare', q.has('bare'))
document.body.classList.toggle('long', q.has('long'))

const stage = new Stage({ canvas, background: '#E3DEE1', still: q.has('still'), quality: (q.get('quality') ?? 'auto') as NonNullable<StageOptions['quality']> })
let rooms: StageRoom[] = []
let states: Record<string, RoomState> = {}
let hotel = q.get('building') ?? 'presque'
let floor = Number(q.get('floor') ?? 2)
const seen: Record<string, unknown[]> = { pick: [], hover: [], lost: [], ready: [] }

const rect = () => {
  const [w, h] = (q.get('size') ?? '').split('x').map(Number)
  const [W, H] = [innerWidth, innerHeight]
  return w && h ? { x: (W - w) / 2, y: (H - h) / 2, width: w, height: h } : { x: 0, y: 0, width: W, height: H }
}
const idOf = (n: string | null) => rooms.find(r => r.number === n)?.id ?? rooms[Math.floor(rooms.length / 3)]?.id ?? ''
const shotOf = (kind: string): Shot => (kind === 'floor' ? { kind, floor } : kind === 'room' ? { kind, id: idOf(q.get('room')) } : ({ kind } as Shot))
function load(name: string, instant = false) {
  hotel = name
  const b = hotelFrom(name)
  rooms = roomsOf(b)
  states = statesOf(rooms)
  floor = Math.min(floor, b.floors)
  stage.setRooms(states, { instant })
  stage.load(b, rooms, { instant })
}

for (const e of ['pick', 'hover', 'lost', 'ready'] as const) stage.on(e, v => seen[e]!.push(v))
stage.resize(innerWidth, innerHeight)
stage.setRect(rect(), { instant: true })
stage.setHour(Number(q.get('hour') ?? 11))
load(hotel, true)
const first = q.get('shot') ?? 'building'
if (q.has('opening') || (first === 'arrival' && !q.has('still'))) void stage.begin(first === 'arrival' ? { kind: 'building' } : shotOf(first))
else void stage.setShot(shotOf(first), { instant: true })
stage.bind(hand, { hover: true, pick: true, turn: true, zoom: true })
addEventListener('resize', () => {
  stage.resize(innerWidth, innerHeight)
  stage.setRect(rect(), { instant: true })
})

let hovered: string | null = null
const place = () => {
  const at = hovered ? stage.where(hovered) : null
  tip.hidden = !at
  if (at) tip.style.transform = `translate(${at.x + 10}px, ${at.y - 30}px)`
}
stage.on('hover', id => {
  hovered = id
  tip.textContent = id ? `${id.slice(1)} ${states[id]}` : ''
  place()
})
stage.on('move', place)
stage.on('pick', p => {
  if (p.room) {
    stage.select(p.room)
    void stage.setShot({ kind: 'room', id: p.room })
  } else if (p.floor) void stage.setShot({ kind: 'floor', floor: (floor = p.floor) })
})

const button = (label: string, run: () => void) => {
  const b = document.createElement('button')
  b.type = 'button'
  b.textContent = label
  b.addEventListener('click', run)
  panel.append(b)
}
const choose = document.createElement('select')
for (const name of Object.keys(HOTELS)) choose.add(new Option(name, name, name === hotel, name === hotel))
choose.addEventListener('change', () => load(choose.value))
panel.append(choose)
button('opening', () => void stage.begin({ kind: 'building' }))
for (const kind of ['arrival', 'building', 'floors', 'board', 'mini']) button(kind, () => void stage.setShot({ kind } as Shot))
button('floor -', () => void stage.setShot({ kind: 'floor', floor: (floor = Math.max(1, floor - 1)) }))
button('floor +', () => void stage.setShot({ kind: 'floor', floor: (floor = Math.min(30, floor + 1)) }))
button('room', () => void stage.setShot(shotOf('room')))
let seed = 3
button('other day', () => stage.setRooms((states = statesOf(rooms, ++seed))))
let sliding = 0
button('slide days', () => {
  clearInterval(sliding)
  let n = 60
  sliding = window.setInterval(() => (n-- ? stage.setRooms((states = statesOf(rooms, 3 + (n >> 3)))) : clearInterval(sliding)), 33)
})
const pair = () => {
  const from = rooms.find(r => states[r.id] === 'occupied' && r.floor === floor) ?? rooms[0]!
  const to = [...rooms].reverse().find(r => states[r.id] === 'available' && r.floor === floor) ?? rooms[rooms.length - 1]!
  return { from: from.id, to: to.id }
}
button('propose', () => stage.propose(pair()))
button('no', () => stage.propose(null))
button('carry', () => {
  const p = pair()
  states[p.from] = 'service'
  states[p.to] = 'occupied'
  void stage.carry(p.from, p.to)
})
button('only free', () => stage.highlight(rooms.filter(r => states[r.id] === 'available').map(r => r.id)))
button('all', () => stage.highlight(null))
button('small', () => stage.setRect({ x: innerWidth - 220, y: 30, width: 180, height: 130 }))
button('left', () => stage.setRect({ x: 40, y: 60, width: innerWidth * 0.5, height: innerHeight * 0.7 }))
button('full', () => stage.setRect({ x: 0, y: 0, width: innerWidth, height: innerHeight }))
let there = true
button('show', () => stage.show((there = !there)))
const hour = document.createElement('input')
Object.assign(hour, { type: 'range', min: '0', max: '24', step: '0.1', value: q.get('hour') ?? '11' })
hour.addEventListener('input', () => stage.setHour(Number(hour.value)))
panel.append(hour)
const out = document.createElement('output')
panel.append(out)
if (!q.has('bare')) setInterval(() => (out.textContent = `${stage.stats().frames} frames, ${stage.stats().ms} ms, x${stage.stats().pixelRatio}, ${stage.stats().quality}`), 500)

const lab = { stage, seen, frame, planOf, mixPose, hotel: () => hotel, rooms: () => rooms, states: () => states, load, shotOf, statesOf, roomsOf, hotelFrom, Stage }
export type Lab = typeof lab
declare global {
  interface Window {
    lab: Lab
  }
}
window.lab = lab
