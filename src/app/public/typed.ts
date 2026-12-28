// The email address somebody has typed goes along to the page for signing in and to the one for a forgotten password. It never stands in the address of a page.
let typed = ''
export const addressTyped = () => typed
export const keepAddress = (email: string) => (typed = email)
