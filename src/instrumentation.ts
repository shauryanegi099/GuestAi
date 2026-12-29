// Next runs this once when the server starts, before anybody gets an answer.
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    // Every page then says what is missing, see src/proxy.ts.
    if (!process.env.MONGODB_URI) return console.error('No database is connected yet: MONGODB_URI is not set.')
    const { prepare } = await import('./server/migrate')
    await prepare()
    // Something can be left of a removal that was going on when the server stopped.
    const { goOn } = await import('./server/forget')
    void goOn()
  }
}
