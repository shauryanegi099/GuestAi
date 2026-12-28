'use client'
import { Button } from '@/ui/button'
import { Acts } from '@/ui/say'
import { useApp, useLook, useMe, usePlace } from '../app'
import { OpenBooking } from '../open/booking/booking'
import { NewBooking } from '../open/new/new'
import { OpenRoom } from '../open/room/room'
import { Panel } from './panel'

/** What stands beside or over the page. */
export function Open({ what }: { what: 'booking' | 'room' | 'new' }) {
  const { params } = usePlace()
  const me = useMe()
  // Housekeeping knows rooms, not guests.
  if (me.role === 'cleaner' && what !== 'room') return <ForTheDesk />
  switch (what) {
    case 'booking': return <OpenBooking number={params.b ?? ''} />
    case 'room': return <OpenRoom number={params.room ?? ''} />
    case 'new': return <NewBooking key={params.new} what={params.new ?? '1'} />
  }
}

/** Somebody has sent them the address of a booking. Its room is what they can work with. */
function ForTheDesk() {
  const { places } = useApp()
  const look = useLook()
  const { params } = usePlace()
  const b = look.bookingNumbered(params.b)
  const room = b?.status === 'in' ? look.roomOf(b) : undefined
  if (room) return <OpenRoom number={room.number} />
  return (
    <Panel
      id="desk"
      room={null}
      title="For the front desk"
      foot={
        <Acts>
          <Button kind="go" onClick={() => places.go('housekeeping')}>
            Open Housekeeping
          </Button>
        </Acts>
      }
    >
      <p>Bookings and guests belong to the front desk. Your rooms are in Housekeeping.</p>
    </Panel>
  )
}
