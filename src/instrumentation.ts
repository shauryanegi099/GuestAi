// Next runs this once when the server starts, before anybody gets an answer.
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    // Some databases on Vercel come under these names.
    process.env.DATABASE_URL ||= process.env.POSTGRES_URL ?? ''
    process.env.DATABASE_URL_UNPOOLED ||= process.env.POSTGRES_URL_NON_POOLING ?? ''
    // Every page then says what is missing, see src/proxy.ts.
    if (!process.env.DATABASE_URL) return console.error('No database is connected yet: DATABASE_URL is not set.')
    const { prepare } = await import('./server/migrate')
    await prepare()
    // Something can be left of a removal that was going on when the server stopped.
    const { goOn } = await import('./server/forget')
    void goOn()
  }
}
