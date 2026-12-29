// Whose turn it is in a conversation. Nobody says "over" at the end of a sentence, so it has to be told from the words and from the pause behind them.

const each = (words: string) => new RegExp(`^(?:(?:${words})(?:[\\s,.!-]+|$))+$`, 'i')
/** What people say while they listen. They do not want to interrupt. */
const NOD = each("m+h+m+|mm+|hm+|uh[ -]?huh|ah+|oh+|ok(?:ay)?|yes|yeah|yep|yup|right|sure|good|great|nice|cool|wow|perfect|fine|exactly|al+ ?right|(?:i )?(?:see|got it|understand)|interesting|haan|acha|achha|accha")
export const isNod = (text: string) => NOD.test(text.trim())
/** With one of these somebody takes the word at once. */
const STRONG = /^(?:no+|nope|wait|stop|hold on|hang on|hello|hey|hi|sorry|excuse me|pardon|skip|back|next|again|repeat|quiet|enough|what|why|how|who|when|where|which|can|could|do|does|is|are|but|one (?:moment|second|sec|minute)|just a|listen)\b/i

/** Guest AI never says these. */
const STOPS = /^(?:wait|stop|no+|hold on|hang on|sorry|excuse me)\b/i

export type Meant = 'nothing' | 'maybe' | 'speech'
/** Somebody is heard while Guest AI speaks. maybe: if it is still there in a moment, it was a person. echoes: it hears itself here, so any word can be a misheard one of its own, or null when it does not know. answers: a "yes" would be an answer to what it is just asking. */
export function meant(text: string, { echoes, answers }: { echoes: boolean | null; answers: boolean }): Meant {
  const t = text.trim()
  if (!t) return 'nothing'
  if (isNod(t)) return answers ? 'speech' : 'nothing'
  if (echoes) return STOPS.test(t) ? 'speech' : 'maybe'
  if (STRONG.test(t)) return 'speech'
  const letters = t.replace(/[^\p{L}\p{N}]/gu, '').length
  if (echoes === null) return /\s/.test(t) && letters > 5 ? 'speech' : 'maybe'
  return letters > 2 ? 'speech' : 'maybe'
}

/** More has to come after one of these. */
const UNFINISHED = /(?:^|\s)(?:and|or|but|so|because|then|if|the|a|an|my|our|your|his|her|is|are|was|were|am|i'?m|it'?s|we'?re|he'?s|called|named|name|with|from|for|of|at|in|on|to|by|about|like|than|that|um+|uh+|er+|erm|hm+|well|actually|let me (?:see|think)|i think|i guess|maybe|(?:we|i|they) (?:use|have|run|own|manage|need|want|would)|mr|mrs|ms|dr|saint|st|san|hotel de|le|la|el)[\s.,]*$/i
/** So long nobody may say anything until a sentence is over. */
const [WHOLE, USUAL, OPEN] = [620, 1050, 2300]
/** whole: these words are an answer, and nothing is missing in it. */
export const pauseFor = (text: string, whole: boolean): number => (UNFINISHED.test(text) ? OPEN : whole ? WHOLE : USUAL)

/** wait: be silent. again: say that once more. on: enough of this, go on. back: the question before. type: close the microphone. all: skip everything. */
export type Wish = 'wait' | 'again' | 'on' | 'back' | 'type' | 'all'
const POLITE = '(?:(?:please|sorry|ok(?:ay)?|no|well|hey|guest ai|can you|could you|can we|would you|just|let me|let us|let\'?s|i want to|i\'?d like to)[\\s,]*)*'
const only = (words: string) => new RegExp(`^${POLITE}(?:${words})(?:[\\s,]+(?:please|now|thanks?|thank you|again))*[\\s.!?]*$`, 'i')
const WISHES: readonly (readonly [Wish, RegExp])[] = [
  ['type', only('(?:stop|quit) listening(?: to me)?|(?:turn|switch) off (?:the |your )?(?:mic|microphone)|(?:turn|switch) (?:the |your )?(?:mic|microphone) off|mute(?: (?:the )?(?:mic|microphone)| yourself)?|(?:i(?:\'?d| would) )?rather type|type(?: instead| it)?|i(?:\'?ll| will) type(?: it)?')],
  ['wait', only('(?:wait|stop|hold on|hang on|pause|quiet|be quiet|silence|shut up|enough|that is enough|stop (?:it|talking|speaking)|think|(?:just )?(?:one|a|give me a|give me one) (?:moment|second|sec|minute|bit))(?:[\\s,]+(?:wait|stop|a (?:moment|second|sec|minute|bit)|one (?:moment|second|minute)))*')],
  ['again', only('(?:say|repeat)(?: (?:that|it|this|the question))?|again|once more|one more time|come again|pardon(?: me)?|excuse me|what(?: did you (?:say|ask)| was (?:that|the question))?|sorry|i (?:did ?n\'?t|did not|could not|couldn\'?t) (?:hear|get|catch|understand)(?: (?:that|you|it))?')],
  ['on', only('skip(?: (?:it|this|that))?|next(?: one| question)?|go on|(?:go|move) ahead|move on|continue|come on|get to the point|i(?: a|\'?)m (?:back|ready|here)')],
  ['back', only('(?:go )?back|(?:the )?(?:last|previous) (?:one|question)|undo(?: that)?')],
  ['all', only('skip (?:all|everything|it all|the (?:questions|intro|introduction|rest|whole thing)|all (?:of )?(?:this|that|the questions))|no more questions')],
]
/** What somebody wants from the conversation itself, and not from the hotel. */
export const wishIn = (text: string): Wish | null => WISHES.find(([, is]) => is.test(text.trim()))?.[0] ?? null

/** Guest AI has answered too early, and somebody only finishes their sentence: "Maya", and then "Lind". */
export const goesOn = (text: string): boolean => {
  const t = text.trim()
  return !isNod(t) && !wishIn(t) && t.split(/\s+/).length <= 5 && !/^(?:yes|no|nope|yeah|i|we|it|my|our|what|how|why|who|when|where|which|can|could|do|does|is|are)\b/i.test(t)
}
