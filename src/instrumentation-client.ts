// Next runs this in the browser before the rest of the site.
import { config } from 'zod'

// zod would build faster checks out of text. The security policy forbids that, and the browser would report the attempt as an error.
config({ jitless: true })
