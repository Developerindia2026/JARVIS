/** Does a message need the position of the user? No imports, so the rules are easy to test. */

const PLACE_QUESTION =
  /\b(?:near(?:by|est)?|around me|closest|paas|pass (?:me|mein|wala|wali)|nazdeek\w*|nazdik\w*|distance|how far|(?:kitn[aeiy]\w*|kitta) (?:door|dur)|doori|duri|route|raa?sta|directions?|kaise (?:jau|jaun|jaaun|jana|jaana|pahuch\w*)|where am i|(?:my|meri|mera) (?:current )?location|(?:main|mai) (?:abhi )?(?:kahan|kaha) (?:hoon|hu|hun))\b|पास|नज़दीक|नजदीक|दूरी|कितनी दूर|कितना दूर|रास्ता|लोकेशन|मैं कहाँ/i;
const WEATHER = /\b(?:weather|mausam|barish|baarish|rain|temperature|forecast|aqi|pollution)\b|मौसम|बारिश/i;
/** "Delhi se Agra", "from Delhi to Agra": the start is already known */
const NAMED_START = /\bfrom (?!here\b|my\b|me\b)\S+.*\bto\b|(?:^|\s)(?!(?:yahan|yaha|idhar|ghar|location|mujh|jarvis|kahan|kaha|yahin)\s)\S+ (?:se|से) \S+/i;

/** "ask": the permission question may open. "known": use the position only if permission was given before. */
export function readLocationNeed(message: string): 'ask' | 'known' | null {
  const text = message.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (PLACE_QUESTION.test(text)) return NAMED_START.test(text) ? 'known' : 'ask';
  return WEATHER.test(text) ? 'known' : null;
}
