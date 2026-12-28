// pnpm start: the finished site, built first if something has changed.
import { build } from './build.mjs'
import { portIsFree, script, site } from './site.mjs'

await script(async () => {
  // A site that is running reads its files from the folder that a new build empties.
  await portIsFree()
  await build({ ifNeeded: true })
  await site('start')
})
