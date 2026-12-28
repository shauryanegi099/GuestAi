import { it } from 'vitest'
import { demo } from './kit'
import { play } from './play'

it('hundreds of random things leave the demo hotel correct', () => {
  const start = demo()
  for (let seed = 1; seed <= 6; seed++) play(start, seed, 60)
}, 60_000)
