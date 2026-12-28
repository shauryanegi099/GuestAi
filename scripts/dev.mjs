// pnpm dev: the site while it is being written. Every saved file shows at once.
import { script, site } from './site.mjs'

await script(() => site('dev'))
