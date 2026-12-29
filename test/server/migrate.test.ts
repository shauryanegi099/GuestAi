import { execFile } from 'node:child_process'
import path from 'node:path'
import { promisify } from 'node:util'
import { Db } from 'mongodb'
import { afterEach, expect, test, vi } from 'vitest'
import { databaseAddress } from '@/server/address'
import { raw } from '@/server/db'
import { migrate, SHAPES, type Shape } from '@/server/migrate'
import { FIELDS } from '@/server/rows'
import { root } from '../../scripts/db.mjs'
import { ownDatabase } from './database'

const own = ownDatabase({ empty: true })
const mongo = () => raw('news').db
afterEach(async () => void (await mongo().dropDatabase()))

const text = { bsonType: 'string' }
const first: Record<string, Shape> = { cats: { fields: { name: text }, indexes: [{ name: 'cats_name', on: { name: 1 }, once: true }] }, dogs: { fields: { age: { bsonType: ['int', 'double'], minimum: 0 } } } }
let n = 0
const cat = (row: object) => ({ _id: `${++n}` as never, ...row })
const indexes = async (name: string) => (await mongo().collection(name).listIndexes().toArray()).map(i => i['name'] as string).sort()

test('sets up what is missing, once', async () => {
  expect(await migrate(own.url, first)).toEqual(['cats', 'dogs'])
  expect(await migrate(own.url, first)).toEqual([])
  expect(await indexes('cats')).toEqual(['_id_', 'cats_name'])
  await mongo().collection('cats').insertOne(cat({ name: 'Mia' }))
  await expect(mongo().collection('cats').insertOne(cat({ name: 'Mia' }))).rejects.toMatchObject({ code: 11000 })
  await expect(mongo().collection('cats').insertOne(cat({ name: 5 }))).rejects.toMatchObject({ code: 121 })
  await expect(mongo().collection('dogs').insertOne(cat({ age: -1 }))).rejects.toMatchObject({ code: 121 })
})

test('changes only what is another now, and keeps what is in there', async () => {
  await migrate(own.url, first)
  await mongo().collection('cats').insertOne(cat({ name: 'Mia' }))
  const next: Record<string, Shape> = { ...first, cats: { fields: { name: text }, indexes: [{ name: 'cats_name', on: { name: -1 } }, { name: 'cats_colour', on: { colour: 1 }, where: 'colour' }] }, birds: { fields: { name: text } } }
  expect(await migrate(own.url, next)).toEqual(['birds', 'cats'])
  expect(await indexes('cats')).toEqual(['_id_', 'cats_colour', 'cats_name'])
  await mongo().collection('cats').insertOne(cat({ name: 'Mia' }))
  expect(await mongo().collection('cats').countDocuments()).toBe(2)
  expect(await migrate(own.url, next)).toEqual([])
})

test('two servers that start in the same moment do not disturb each other', async () => {
  const all = await Promise.all([1, 2, 3, 4].map(() => migrate(own.url, first)))
  expect(all.flat()).toEqual(expect.arrayContaining(['cats', 'dogs']))
  expect(await indexes('cats')).toEqual(['_id_', 'cats_name'])
  expect(await migrate(own.url, first)).toEqual([])
})

test('a database user that may not change rules does not stop the site, and it is made up for later', async () => {
  await migrate(own.url, first)
  const next: Record<string, Shape> = { ...first, dogs: { fields: { age: { bsonType: 'int' } }, indexes: [{ name: 'dogs_age', on: { age: 1 } }] } }
  // As with the user that Vercel gets from MongoDB Atlas.
  const real = Db.prototype.command
  const refuse = vi.spyOn(Db.prototype, 'command').mockImplementation(function (this: Db, what, ...rest) {
    return 'collMod' in what ? Promise.reject(Object.assign(new Error('not authorized'), { code: 13 })) : real.call(this, what, ...rest)
  })
  const said: string[][] = []
  expect(await migrate(own.url, next, names => said.push(names))).toEqual(['dogs'])
  // Everybody who starts at the same time makes nothing worse, and needs no more rights than that.
  expect(await migrate(own.url, next, names => said.push(names))).toEqual([])
  expect(said).toEqual([['dogs'], ['dogs']])
  expect(await indexes('dogs')).toEqual(['_id_', 'dogs_age'])
  await mongo().dropDatabase()
  await Promise.all([1, 2, 3, 4].map(() => migrate(own.url, first, names => said.push(names))))
  expect(said).toHaveLength(2)
  refuse.mockRestore()
  expect(await migrate(own.url, next)).toContain('dogs')
  expect(await migrate(own.url, next)).toEqual([])
})

test('something that does not fit is said, and the next start tries again', async () => {
  await mongo().collection('cats').insertMany([cat({ name: 'Mia' }), cat({ name: 'Mia' })])
  await expect(migrate(own.url, first)).rejects.toThrow('duplicate key')
  await mongo().collection('cats').deleteOne({ name: 'Mia' })
  expect(await migrate(own.url, first)).toContain('cats')
  expect(await migrate(own.url, first)).toEqual([])
})

test('the command line sets up everything of the project, and says so', async () => {
  const run = async () => (await promisify(execFile)(process.execPath, [path.join(root, 'scripts/db.mjs'), 'migrate'], { env: { ...process.env, MONGODB_URI: own.url } })).stdout
  expect(await run()).toBe(`Set up ${Object.keys(SHAPES).sort().join(', ')}.\n`)
  expect(await run()).toMatch('up to date')
})

test('MongoDB knows every field that the program writes, and no other one', () => {
  /** What only the server needs. */
  const more: Record<string, string[]> = { guests: ['search', 'mail'], threads: ['search'], bookings: ['owes', 'refText', 'outsideNumber'], hotels: ['version', 'madeAt', 'savedAt', 'usedAt', 'turn'] }
  for (const [t, fields] of Object.entries(FIELDS)) {
    const name = t === 'hotel' ? 'hotels' : t
    expect(Object.keys(SHAPES[name]!.fields).filter(f => f !== 'hotel' && f !== 'id').sort(), t).toEqual([...fields, ...(more[name] ?? [])].sort())
  }
})

test('on Vercel the name of the address may have a word in front', () => {
  const [a, b] = ['mongodb+srv://a:b@one.test/?w=majority', 'mongodb+srv://a:b@two.test/']
  const VERCEL = '1'
  expect(databaseAddress({ VERCEL, BOSS_MONGODB_URI: a })).toBe(a)
  expect(databaseAddress({ VERCEL, BOSS_MONGODB_URI: a, MONGODB_URI: b })).toBe(b)
  expect(databaseAddress({ VERCEL, ONE_MONGODB_URI: a, TWO_MONGODB_URI: a })).toBe(a)
  // Nobody guesses between two databases, or takes something that is no address.
  expect(databaseAddress({ VERCEL, ONE_MONGODB_URI: a, TWO_MONGODB_URI: b })).toBeUndefined()
  expect(databaseAddress({ VERCEL, BOSS_MONGODB_URI: '', MONGODB_URI: '' })).toBeUndefined()
  // At home it could belong to another project.
  expect(databaseAddress({ BOSS_MONGODB_URI: a })).toBeUndefined()
})

test('where there is no database, every page says what is missing', async () => {
  const { hasDatabase, UNREADY } = await import('@/server/unready')
  vi.stubEnv('MONGODB_URI', '')
  expect(hasDatabase()).toBe(false)
  const { proxy } = await import('@/proxy')
  const { NextRequest } = await import('next/server')
  const answer = proxy(new NextRequest('https://hotel.test/'))
  expect(answer.status).toBe(503)
  expect(await answer.text()).toBe(UNREADY)
  vi.unstubAllEnvs()
  expect(proxy(new NextRequest('https://hotel.test/')).status).toBe(200)
})
