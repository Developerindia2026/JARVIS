/** "Hey Jarvis" in what Chrome understood, in Latin or Devanagari script. No imports, so it is easy to test. */
const NAME = 'jarvis|jarwis|jarvish|jervis|jarves|javis|जार्विस|जारविस|जर्विस|जार्विश|जाविस|जरविस';
const CALL = 'hey+|hay|hi+|hello|ok|okay|oye|हे|हेय|हाय|हैलो|हेलो|ओके|ओए';
// "है" is how Chrome often writes "hey", but inside a sentence it means "is"
const WAKE = new RegExp(`(?:(?:^|[\\s,.!?।])(?:${CALL})|^है)[\\s,]+(?:${NAME})(?=$|[\\s,.!?।])`, 'i');

/**
 * Null: not called. Otherwise what was said after it:
 * "hey jarvis" → "", "hey jarvis youtube kholo" → "youtube kholo"
 */
export function readWakePhrase(text: string): string | null {
  const said = text.normalize('NFC').trim();
  const match = WAKE.exec(said);
  if (!match) return null;
  const rest = said.slice(match.index + match[0].length).replace(/^[\s,.!?।]+/, '');
  // "hey jarvis, hey jarvis"
  return readWakePhrase(rest) ?? rest;
}
