// The page that failed says why, and gives nothing away.
import { expect, it } from 'vitest'
import { reason } from '@/server/db'

it('names the reason without addresses and passwords', () => {
  expect(reason(Object.assign(new Error('bad auth : authentication failed'), { name: 'MongoServerError', code: 8000, codeName: 'AtlasError' }))).toBe('database MongoServerError 8000 AtlasError bad auth : authentication failed')
  const said = reason(new Error('getaddrinfo ENOTFOUND shard-00.abc.mongodb.net mongodb+srv://me:secret@abc.mongodb.net/x 10.0.0.7:27017 "secret"\nat me'))
  expect(said).toContain('ENOTFOUND')
  for (const no of ['secret', 'mongodb', 'abc', '10.0', 'at me']) expect(said).not.toContain(no)
})
