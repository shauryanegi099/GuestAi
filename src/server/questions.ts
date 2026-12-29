// How often something was asked today that costs money. It stands in the database, so that a restart or a second server does not begin again.
import 'server-only'
import { Clash, db } from './db'

/** Counts one more, or says no when there are `most` already. */
export async function oneMore(who: string, day: number, most: number): Promise<boolean> {
  const _id = `${who} ${day}`
  const add = (put: boolean) => db.of('questions').changeOne({ _id, asked: { $lt: most } }, { $inc: { asked: 1 }, $setOnInsert: { who, day } }, { put })
  if (most < 1) return false
  // The day is there but full, or somebody has begun it in this very moment.
  return !!(await add(true).catch((e: unknown) => {
    if (!(e instanceof Clash)) throw e
    return add(false)
  }))
}
