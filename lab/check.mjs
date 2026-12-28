// Tries the 3D hotel in a real browser and looks at the pixels. Ends with an error code when something is wrong.
// node lab/check.mjs            everything, about ten minutes
// node lab/check.mjs shots life only these parts
import { begin, failures, must, stop } from './bench.mjs'
import moves from './checks/moves.mjs'
import page from './checks/page.mjs'
import picture from './checks/picture.mjs'
import speed from './checks/speed.mjs'

const parts = { ...picture, ...moves, ...page, ...speed }
const wanted = process.argv.slice(2)
for (const name of wanted) if (!parts[name]) must(false, `there is no part called ${name}`)
try {
  for (const [name, run] of Object.entries(parts)) {
    if (wanted.length && !wanted.includes(name)) continue
    begin(name)
    const start = Date.now()
    console.log(name)
    try {
      await run()
    } catch (e) {
      must(false, `stopped: ${/** @type {Error} */ (e).stack?.slice(0, 700)}`)
    }
    console.log(`  ${((Date.now() - start) / 1000).toFixed(0)} s`)
  }
} finally {
  await stop()
}
console.log(failures.length ? `\n${failures.length} problems` : '\nAll good')
process.exitCode = failures.length ? 1 : 0
