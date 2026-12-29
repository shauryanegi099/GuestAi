// Where the database is. It stands on its own, because the proxy needs it too.
/**
 * The address in MONGODB_URI. On Vercel, somebody who connects a database can choose a word that comes in front of the name, such as SHOP_MONGODB_URI. That one counts as well, if there is only one.
 * Not on other computers: there it could belong to another project.
 */
export function databaseAddress(env: Record<string, string | undefined> = process.env): string | undefined {
  if (env['MONGODB_URI'] || !env['VERCEL']) return env['MONGODB_URI'] || undefined
  const all = new Set(Object.keys(env).filter(k => k.endsWith('_MONGODB_URI') && /^mongodb(\+srv)?:\/\//.test(env[k] ?? '')).map(k => env[k]))
  return all.size === 1 ? [...all][0] : undefined
}
