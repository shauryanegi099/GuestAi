'use client'
import { Button } from '@/ui/button'
import { Door } from './public/door'

/** The whole page is loaded again. Drawing it once more would not help where a newer version of the website is the reason. */
export default function Failed() {
  return (
    <Door title="This page did not open" say="Something went wrong on our side. Everything that was saved is still there.">
      <Button kind="go" size="tall" onClick={() => location.reload()}>
        Load it again
      </Button>
    </Door>
  )
}
