import { Suspense, type ReactNode } from 'react'
import { setTimeout as pause } from 'node:timers/promises'
import { HotelBones } from '@/hotel/frame/bones'
import { Hotel } from '@/hotel/hotel'
import { admit, begin } from '@/server/enter'

/** Whatever takes no longer than this comes in one piece, so that nothing flickers. */
const SOON = 250

/** The hotel. If the server needs longer than a moment to read it, its outline goes ahead. */
export async function Arrive({ demo, children }: { demo: boolean; children: ReactNode }) {
  const guest = await admit(demo)
  const coming = begin(guest)
  const here = await Promise.race([coming, pause(SOON, null)])
  if (here) return <Hotel {...here}>{children}</Hotel>
  return (
    <Suspense fallback={<HotelBones page={guest.page} />}>
      <Late coming={coming}>{children}</Late>
    </Suspense>
  )
}
const Late = async ({ coming, children }: { coming: ReturnType<typeof begin>; children: ReactNode }) => <Hotel {...await coming}>{children}</Hotel>
