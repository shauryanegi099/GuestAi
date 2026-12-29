import { drop, leave, names, start } from '../../scripts/db.mjs'

/** Starts MongoDB if it is not running. The last program that needs it stops it again. */
export default async function setup() {
  await start()
  // Databases that were left behind an hour ago or more, by a test run that was cut off.
  for (const name of await names()) if (name.startsWith('test_') && Date.now() - parseInt(name.split('_')[1] ?? '', 36) > 3_600_000) await drop(name)
  return leave
}
