// What a key of Cloudbeds looks like. Next to it stand a client ID and a client secret, which are easily taken for it, and to those Cloudbeds only answers that it knows nobody.
import { PRACTICE } from './practice'

const WHOLE = /^[\x21-\x7e]{12,400}$/
/** Every key begins with these letters, says their guide. */
const BEGINS = 'cbat_'
/** Why this cannot be a key, or empty. */
export function noKey(text: string): string {
  if (text === PRACTICE) return ''
  if (!WHOLE.test(text)) return 'This is not a whole key. It is one long word without blanks.'
  return text.startsWith(BEGINS) ? '' : `This is not the key itself, which always begins with ${BEGINS}. It may be the client ID or the client secret. In Cloudbeds, find your credentials under API Credentials and press Create in the column API Key.`
}
