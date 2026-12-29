import { databaseAddress } from './address'

// What everybody sees as long as this site has no database. It stands on its own, because nothing else works yet.
export const hasDatabase = () => !!databaseAddress()

export const UNREADY = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Guest AI needs a database</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #ffffff; color: #2b2930; font: 17px/1.6 system-ui, sans-serif; }
  main { max-width: 34rem; padding: 2rem 1.5rem; }
  h1 { font-size: 1.9rem; font-weight: 500; line-height: 1.2; margin: 0 0 .75rem; }
  ol { margin: 1.5rem 0; padding-left: 1.4rem; }
  li { margin: .5rem 0; }
  p { margin: 0; }
</style>
</head>
<body>
<main>
<h1>One more step: connect a database</h1>
<p>Guest AI is online, but it has no place yet to keep a hotel.</p>
<ol>
<li>Open this project on Vercel and choose <b>Storage</b>.</li>
<li>Choose <b>MongoDB Atlas</b>, create a database, and connect it to this project.</li>
<li>Open <b>Deployments</b> and choose <b>Redeploy</b> for the newest one.</li>
</ol>
<p>After that this page is gone, and Guest AI sets up its database by itself.</p>
</main>
</body>
</html>
`
