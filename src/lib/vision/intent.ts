/** Does the user want Jarvis to look at something? No imports, so the rules are easy to test. */
export type Look = 'camera' | 'screen';

const LOOK =
  /\b(?:what|what's|whats|see|look|check|read|explain|tell|watch|find|kya|kaun|dekh\w*|dikh\w*|padh\w*|bata\w*|samjha\w*)\b|क्या|कौन|देख|दिख|पढ़|बता|समझा/i;
const SCREEN = /\b(?:screen|desktop|monitor)\b|स्क्रीन|डेस्कटॉप/i;
/** "full screen karo", "screen lock karo", "desktop folder kholo" are commands, not questions */
const SCREEN_COMMAND = /\b(?:full\s*screen|screen\s*(?:shot|lock|off|saver|time|size|recording)|lock|brightness|folder|files?|band|desktop\s+(?:kholo|open|app))\b|फुल\s*स्क्रीन|स्क्रीन\s*शॉट|लॉक|बंद|फ़ोल्डर|फोल्डर/i;

const CAMERA = /\b(?:camera|webcam)\b|कैमरा|कैमरे/i;
const CAMERA_COMMAND = /\b(?:open|kholo|band|off|close|start|chalu|app)\b|खोलो|बंद|चालू/i;
const SHOWING =
  /\b(?:i\s*(?:am|'m)?\s*(?:showing|holding|wearing)|in my hands?|look at (?:me|this)|(?:can|do) you see|see me|mere ha+th|main(?:e|ne)? (?:kya )?(?:dikha|pakd|pehn|pahn)\w*|kya dikh|kaisa lag raha|kaisi lag rahi|(?:mujhe|mujhko|idhar|yahan|ye|yeh|isko|ise) dekh\w*|dekho (?:ye|yeh|isko|ise|mujhe|idhar))\b|मेरे हाथ|दिखा रहा|दिखा रही|(?:मुझे|इधर|यह|ये|इसे|इसको) देख|क्या दिख|कैसा लग रहा|कैसी लग रही/i;
/** The whole message, because "what is this error in my code" is about something else */
const WHAT_IS_THIS =
  /^(?:(?:hey|ok|okay|jarvis|sir|achha|accha|bata\w*|tell me)[\s,]+)*(?:what(?:'s| is| are) (?:this|that|these|it)|(?:ye|yeh|yah) (?:kya|kaun|kaunsa|kaunsi) (?:hai|he|h|cheez hai|chiz hai)|(?:ये|यह) (?:क्या|कौन|कौन सा|कौन सी) (?:है|चीज़ है|चीज है))(?:[\s,]+(?:jarvis|sir|batao|bataiye|जार्विस|बताओ))*[\s?.!।]*$/i;
/** With the camera already on, a picture costs nothing extra to ask for */
const POINTING = /\b(?:this|these|here|ye|yeh|isko|ise|isme|iska|iske|iski|dekh\w*|dikh\w*|look|see|watch)\b|ये|यह|इसे|इसको|इसमें|इसका|इसके|इसकी|देख|दिख/i;

/** What the user clearly asks Jarvis to look at. The permission question may open for it. */
export function readLook(message: string): Look | null {
  const text = message.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (SCREEN.test(text) && LOOK.test(text) && !SCREEN_COMMAND.test(text)) return 'screen';
  if (CAMERA.test(text) && LOOK.test(text) && !CAMERA_COMMAND.test(text)) return 'camera';
  return SHOWING.test(text) || WHAT_IS_THIS.test(text) ? 'camera' : null;
}

/** May be about something in front of the camera. Only for a camera that is already on. */
export const mayPointAtSomething = (message: string) => POINTING.test(message.normalize('NFC'));
