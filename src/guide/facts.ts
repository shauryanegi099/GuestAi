// What Guest AI knows about itself before anybody has signed in. Without Claude these are its answers, and with Claude they are what it may tell. Nothing here may promise more than the product does.
export interface Fact {
  /** The words that somebody uses when they ask for it. */
  is: RegExp
  say: string
}
export const FACTS: readonly Fact[] = [
  { is: /\bhow (?:are|r) (?:you|u)\b|\bhow(?:'s| is) it going\b|\bwhat'?s up\b/i, say: 'I am well, thank you.' },
  { is: /\b(?:hear me|you there|is this (?:on|working)|microphone|mic)\b/i, say: 'When the microphone is on, I hear you. Just talk, and I am silent as soon as you begin.' },
  { is: /\b(?:your name|who are you)\b/i, say: 'I am Guest AI. I run a hotel together with you.' },
  { is: /\b(price|cost|costs|pay for|how much|expensive|subscription|fee for|free)\b/i, say: 'The price is agreed with the person who offers you Guest AI, I do not know it. Looking around costs nothing.' },
  { is: /\b(keys?|api|credentials?|token)\b/i, say: 'You make the key in Cloudbeds: open Account, then Apps and Marketplace, then API Credentials. It only lets me read, and I do not keep it.' },
  { is: /\b(cloud ?-?(?:beds?|bets?|bits?|bids?|bads?)|clouds|import|bring|move (?:over|from)|transfer|switch|migrat\w*|existing (?:data|bookings))\b/i, say: 'I can bring rooms, guests, bookings, prices and taxes over from Cloudbeds. You see everything before it is taken over, and Cloudbeds itself is not changed.' },
  { is: /\b(safe|secure|security|privacy|private|data|gdpr|who can see|protected)\b/i, say: 'Every hotel is separate, and only its own team can see it. Cleaners see rooms and no guests\' details, and a password is never stored in a readable form.' },
  { is: /\b(mistake|wrong|undo|undone|trust|by itself|without asking|control|permission|allowed)\b/i, say: 'I show you every change before I make it, and you say yes. Everything stands in a record, and you can undo it there.' },
  { is: /\b(3d|three d|model|building|look like|shape|draw|colou?rs?|amber|yellow|orange|green|blue|gr[ae]y|windows?)\b/i, say: 'You see your own building in 3D. Every room is a window: amber is taken, green is free, blue is being cleaned and grey is closed.' },
  { is: /\b(phone|mobile|tablet|ipad|iphone|android|app|install|computer)\b/i, say: 'It works in the browser of a computer, a tablet and a phone. There is nothing to install.' },
  { is: /\b(long|minutes|set ?up|begin|start|register|difficult|hard)\b/i, say: 'Setting up takes a few minutes: the building, the room numbers, the prices, and your name.' },
  { is: /\b(messages?|e-?mail|whats ?app|sms|answer guests|reply)\b/i, say: 'I read what guests write and prepare the answer in your tone. You look at it before it goes out.' },
  { is: /\b(clean\w*|house ?keeping|maid)\b/i, say: 'I put the rooms in order by who arrives first. Cleaners tick them off on their phones, and the building changes its colours at once.' },
  { is: /\b(rates?|prices for|revenue|seasons?|discount)\b/i, say: 'I look at every night ahead, tell you where a price should change and why, and change it when you say yes.' },
  { is: /\b(team|staff|roles?|manager|colleagues?|employees?|people|users?)\b/i, say: 'Everybody in your team gets their own way in: managers see everything, the front desk works with bookings, and cleaners see their rooms.' },
  { is: /\b(claude|chat ?gpt|gpt|which ai|what ai|robot|real person|human|are you)\b/i, say: 'I am Guest AI, a program and not a person. I read simple sentences by myself, and for harder ones I can be connected to Claude.' },
  { is: /\b(language|german|spanish|french|hindi|translate)\b/i, say: 'I speak English for now.' },
  { is: /\b(use|work|works|do i|talk|speak|type|say|command)\b/i, say: 'You write or say it in your own words, such as "Who arrives today?" or "Move Callum Reid to 204". I show you what I will do, and you say yes.' },
  { is: /\b(do|help|good at|features?|can you|what is|who are|about|guest ai)\b/i, say: 'I run a hotel together with you: bookings, rooms, cleaning, messages, prices and bills. You say what you need, and I do the work.' },
]
/** The best answer that is ready, or an honest sentence. */
export function factFor(text: string): string {
  return FACTS.find(f => f.is.test(text))?.say ?? 'I am not sure about that one. You will find out quickest when you look around.'
}
