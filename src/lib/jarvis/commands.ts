/**
 * Instant commands: understood without the AI model, so they run in milliseconds.
 * ------------------------------------------------------------------------------
 * Pure functions only (no OS access), so they are easy to test.
 * Rule: match the WHOLE sentence or return null. Anything unusual
 * ("youtube mat kholo", "how do I open a file") goes to the AI model instead.
 */

export type InstantCommand =
  | { type: 'open_site'; name: string; url: string; newTab?: boolean }
  | { type: 'open_folder'; name: string; folder: KnownFolder }
  | { type: 'open_settings'; name: string; page: string }
  | { type: 'open_app'; name: string }
  | { type: 'youtube_play'; query: string; newTab?: boolean }
  | { type: 'youtube_search'; query: string; newTab?: boolean }
  | { type: 'google_search'; query: string; newTab?: boolean }
  | { type: 'media'; action: MediaAction }
  | { type: 'screenshot' }
  | { type: 'lock' }
  | { type: 'time' }
  | { type: 'date' };

export type KnownFolder =
  | 'home'
  | 'desktop'
  | 'downloads'
  | 'documents'
  | 'pictures'
  | 'music'
  | 'videos'
  | 'project';

export const MEDIA_ACTIONS = [
  'volume_up',
  'volume_down',
  'mute',
  'play_pause',
  'next',
  'previous',
] as const;
export type MediaAction = (typeof MEDIA_ACTIONS)[number];

const SITES: Record<string, [name: string, url: string]> = {
  youtube: ['YouTube', 'https://www.youtube.com'],
  google: ['Google', 'https://www.google.com'],
  gmail: ['Gmail', 'https://mail.google.com'],
  github: ['GitHub', 'https://github.com'],
  chatgpt: ['ChatGPT', 'https://chatgpt.com'],
  claude: ['Claude', 'https://claude.ai'],
  instagram: ['Instagram', 'https://www.instagram.com'],
  facebook: ['Facebook', 'https://www.facebook.com'],
  linkedin: ['LinkedIn', 'https://www.linkedin.com'],
  twitter: ['X', 'https://x.com'],
  whatsapp: ['WhatsApp Web', 'https://web.whatsapp.com'],
  'whatsapp web': ['WhatsApp Web', 'https://web.whatsapp.com'],
  amazon: ['Amazon', 'https://www.amazon.in'],
  flipkart: ['Flipkart', 'https://www.flipkart.com'],
  netflix: ['Netflix', 'https://www.netflix.com'],
  'google maps': ['Google Maps', 'https://maps.google.com'],
  maps: ['Google Maps', 'https://maps.google.com'],
  'google drive': ['Google Drive', 'https://drive.google.com'],
  'google docs': ['Google Docs', 'https://docs.google.com'],
  'google sheets': ['Google Sheets', 'https://sheets.google.com'],
  'google calendar': ['Google Calendar', 'https://calendar.google.com'],
  'stack overflow': ['Stack Overflow', 'https://stackoverflow.com'],
  reddit: ['Reddit', 'https://www.reddit.com'],
  shopify: ['Shopify', 'https://admin.shopify.com'],
};

/** Words that the tab title of a site contains: "mail.google.com" → ["Gmail", "google"] */
export function siteNames(site: string): string[] {
  const known = Object.values(SITES).filter(([, url]) => new URL(url).hostname.replace(/^www\./, '') === site);
  const label = site.split('.').at(-2) ?? site;
  return [...new Set([...known.map(([name]) => name), label])];
}

const FOLDERS: Record<string, KnownFolder> = {
  desktop: 'desktop',
  download: 'downloads',
  downloads: 'downloads',
  document: 'documents',
  documents: 'documents',
  picture: 'pictures',
  pictures: 'pictures',
  photos: 'pictures',
  music: 'music',
  videos: 'videos',
  home: 'home',
  project: 'project',
};

export const SETTINGS_PAGES: Record<string, string> = {
  settings: 'ms-settings:',
  wifi: 'ms-settings:network-wifi',
  network: 'ms-settings:network',
  bluetooth: 'ms-settings:bluetooth',
  display: 'ms-settings:display',
  sound: 'ms-settings:sound',
  battery: 'ms-settings:batterysaver',
  storage: 'ms-settings:storagesense',
  apps: 'ms-settings:appsfeatures',
  privacy: 'ms-settings:privacy',
  update: 'ms-settings:windowsupdate',
  notifications: 'ms-settings:notifications',
  background: 'ms-settings:personalization-background',
  mouse: 'ms-settings:mousetouchpad',
  keyboard: 'ms-settings:keyboard',
  date: 'ms-settings:dateandtime',
};

/** Chrome's hi-IN recogniser returns Devanagari, even for English words. */
const HINDI_WORDS: Record<string, string> = {
  ओके: 'okay', हे: 'hey', हाय: 'hey', हाई: 'hey', अरे: 'hey', हेलो: 'hello',
  जार्विस: 'jarvis', जारविस: 'jarvis', जर्विस: 'jarvis', जार्विश: 'jarvis',
  यूट्यूब: 'youtube', युटुब: 'youtube', यूटयूब: 'youtube', यूट्यूूब: 'youtube',
  गूगल: 'google', क्रोम: 'chrome', जीमेल: 'gmail', गिटहब: 'github',
  व्हाट्सएप: 'whatsapp', व्हाट्सऐप: 'whatsapp', वॉट्सऐप: 'whatsapp',
  इंस्टाग्राम: 'instagram', फेसबुक: 'facebook', चैटजीपीटी: 'chatgpt',
  नोटपैड: 'notepad', कैलकुलेटर: 'calculator', कैमरा: 'camera',
  सेटिंग: 'settings', सेटिंग्स: 'settings', वाईफाई: 'wifi', ब्लूटूथ: 'bluetooth',
  डाउनलोड: 'downloads', डाउनलोड्स: 'downloads', डेस्कटॉप: 'desktop', डॉक्यूमेंट्स: 'documents',
  फोल्डर: 'folder', ऐप: 'app', एप: 'app',
  टैब: 'tab', नया: 'new', नए: 'new', नये: 'new', नई: 'new',
  ओपन: 'open', खोलो: 'open', खोल: 'open', खोलना: 'open', खोलिए: 'open', खोलें: 'open',
  सर्च: 'search', प्ले: 'play', चलाओ: 'play', चला: 'play', चलाना: 'play', बजाओ: 'play', सुनाओ: 'play', लगाओ: 'play',
  गाना: 'song', गाने: 'song', सॉन्ग: 'song', म्यूजिक: 'music', वीडियो: 'video',
  पर: 'pe', पे: 'pe', में: 'me', और: 'aur', फिर: 'phir',
  करो: 'karo', करना: 'karo', कर: 'karo', करें: 'karo', दो: 'do', दे: 'do', देना: 'do', दीजिए: 'do',
  ज़रा: 'zara', जरा: 'zara', प्लीज: 'please', तो: 'to', ना: 'na', को: 'ko', मेरा: 'mera', मेरे: 'mera',
  वॉल्यूम: 'volume', आवाज़: 'volume', आवाज: 'volume', बढ़ाओ: 'up', बढ़ा: 'up', तेज: 'up', तेज़: 'up',
  कम: 'down', घटाओ: 'down', म्यूट: 'mute',
  स्क्रीनशॉट: 'screenshot', लो: 'lo', लेना: 'lo', ले: 'lo', लॉक: 'lock', कंप्यूटर: 'computer', लैपटॉप: 'laptop',
  टाइम: 'time', समय: 'time', क्या: 'kya', हुआ: 'hua', है: 'hai', कितने: 'kitne', बजे: 'baje', आज: 'aaj', डेट: 'date', तारीख: 'date',
};
// Unicode has two encodings of letters such as "ज़"; compare them in one form.
const HINDI = new Map(Object.entries(HINDI_WORDS).map(([k, v]) => [k.normalize('NFC'), v]));

const OPEN = new Set(['open', 'kholo', 'khol', 'kholna', 'kholiye', 'launch', 'start']);
const PLAY = 'play|chalao|chala|chalana|bajao|baja|sunao|suna|lagao|laga';
/** Words that carry no meaning in a short command. */
const FILLER = new Set(
  ('karo kro kar kr karna krna kare karde krde kardo krdo do de dena dedo dijiye na to toh please plz pls ' +
    'zara jara jra ek the my mera mere meri ko sir bhai can could you will would me for up now abhi app website site').split(' ')
);

function words(text: string): string[] {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[,!?।"“”]/g, ' ')
    .replace(/\.(?=\s|$)/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => HINDI.get(word) ?? word);
}

/** "Okay Jarvis, jra youtube kholo" → "jra youtube kholo" (canonical words). */
export function normalizeCommand(text: string): string {
  return words(text)
    .join(' ')
    .replace(/^(?:(?:ok|okay|hey+|hye|hay|hy|hi+|hello|helo|hlo|are|arre|oye|suno|sun|yo)\s+)*(?:jarvis|jarwis|jarvish|jervis|jarves|javis)\b\s*/, '')
    .replace(/\s+jarvis$/, '')
    .trim();
}

const TRAILING = /(?:\s+(?:karo|kro|kar|kr|karna|krna|kardo|krdo|do|de|dena|na|please|zara))+$/;

/** A second task hides in the query ("lofi search karo aur pehla chalao"). */
const hasSecondTask = (query: string) => /(?:^|\s)(?:aur|phir|then|uske baad)(?:\s|$)/.test(query);

/** "play this song": only the conversation tells which song, so the AI model must answer. */
const POINTS_BACK =
  /^(?:this|that|it|same|ye|yeh|wo|woh|wahi|yahi|is|us|isko|usko|ise|use|यह|ये|वह|वो|वही|यही|इस|उस|इसे|उसे|इसको|उसको)(?: (?:wala|wali|one|song|songs|gaana|gana|gaane|video|music))*$/;

function parseSearch(text: string): InstantCommand | null {
  const site = '(youtube|google)';
  const verb = `(search|dhundo|${PLAY})`;
  const forms: [RegExp, site: number, query: number, verb: number][] = [
    // youtube pe X search karo | youtube kholo aur X chalao
    [new RegExp(`^${site} (?:(?:open|kholo|khol)(?: (?:karo|kar|karke|ke|do))* (?:aur|and|phir) |(?:pe|par|me|mein|on) )(.+?) ${verb}$`), 1, 2, 3],
    // youtube pe search karo X
    [new RegExp(`^${site} (?:pe|par|me|mein|on) ${verb}(?: karo| kro)? (.+)$`), 1, 3, 2],
    // X youtube pe chalao
    [new RegExp(`^(.+?) ${site} (?:pe|par|me|mein|on) ${verb}$`), 2, 1, 3],
    // search X on youtube
    [new RegExp(`^${verb} (?:for )?(.+) (?:on|in) ${site}$`), 3, 2, 1],
  ];

  const body = text.replace(TRAILING, '');
  for (const [pattern, siteIndex, queryIndex, verbIndex] of forms) {
    const match = pattern.exec(body);
    if (!match) continue;
    // "search this song kesariya on youtube": the name is there, so "this song" adds nothing
    const query = match[queryIndex]
      .replace(TRAILING, '')
      .replace(/^(?:this|ye|yeh|the) (?:song|gaana|gana|video) (?=\S)/, '')
      .trim();
    if (!query || hasSecondTask(query) || POINTS_BACK.test(query)) return null;
    const isSearch = /^(?:search|dhundo)$/.test(match[verbIndex]);
    if (match[siteIndex] === 'google') return isSearch ? { type: 'google_search', query } : null;
    return { type: isSearch ? 'youtube_search' : 'youtube_play', query };
  }

  // "arijit singh ka gaana chalao" / "play kesariya song"
  const song =
    new RegExp(`^(.+ (?:song|songs|gaana|gana|gaane)) (?:${PLAY})$`).exec(body) ??
    /^play (.+ (?:song|songs|gaana|gana))$/.exec(body);
  if (song && !hasSecondTask(song[1]) && !POINTS_BACK.test(song[1])) return { type: 'youtube_play', query: song[1] };
  return null;
}

const MEDIA: [RegExp, MediaAction][] = [
  [/^(?:volume|awaaz|awaz|sound) (?:up|badhao|badha|increase|tez)$|^(?:increase|badhao) (?:volume|awaaz)$/, 'volume_up'],
  [/^(?:volume|awaaz|awaz|sound) (?:down|kam|ghatao|decrease|dheere)$|^(?:decrease|reduce) volume$/, 'volume_down'],
  [/^(?:mute|unmute)(?: (?:volume|computer|laptop))?$|^(?:volume|awaaz|sound) (?:mute|unmute|band)$/, 'mute'],
  [/^(?:pause|resume)$|^(?:pause|resume) (?:music|song|gaana|video)$|^(?:music|song|gaana|gana|video) (?:pause|resume|roko)$/, 'play_pause'],
  [/^(?:next|agla) (?:song|gaana|gana|track)$/, 'next'],
  [/^(?:previous|pichla) (?:song|gaana|gana|track)$/, 'previous'],
];

/** "in a new tab" / "new tab me", anywhere in the sentence */
const IN_NEW_TAB = /(?:^|\s)(?:(?:on|in) )?(?:(?:a|the|ek) )?(?:new|naya|naye|nayi|another) tab(?: (?:me|mein|pe|par))?(?=\s|$)/;
/** "okay now play ..." */
const LEAD_IN = /^(?:(?:ok|okay|now|ab|abhi|acha|accha|so)\s+)+(?=\S)/;

export function parseInstantCommand(message: string): InstantCommand | null {
  if (message.length > 160) return null;
  const text = normalizeCommand(message).replace(LEAD_IN, '');
  if (!IN_NEW_TAB.test(text)) return parseText(text);

  if (/(?:^|\s)(?:mat|nahi|nahin|na(?= \S)|not|no|don't|dont|never|without|bina|मत|नहीं|बिना)(?:\s|$)/.test(text)) return null;
  const command = parseText(text.replace(IN_NEW_TAB, ' ').replace(/\s+/g, ' ').trim());
  switch (command?.type) {
    case 'open_site':
    case 'youtube_play':
    case 'youtube_search':
    case 'google_search':
      return { ...command, newTab: true };
    default:
      return null;
  }
}

function parseText(text: string): InstantCommand | null {
  if (!text) return null;

  if (/^(?:time (?:kya|kitna) (?:hua|ho raha|hai)(?: hai)?|kitne baje(?: hai| hain)?|what time is it(?: now)?|what(?:'s| is) the time|time batao)$/.test(text)) {
    return { type: 'time' };
  }
  if (/^(?:aaj (?:kya |ki |kaun ?si )?date (?:kya )?hai|aaj ki date batao|what(?:'s| is) (?:the date(?: today)?|today's date))$/.test(text)) {
    return { type: 'date' };
  }

  const search = parseSearch(text);
  if (search) return search;

  const bare = text.replace(TRAILING, '');
  for (const [pattern, action] of MEDIA) if (pattern.test(bare)) return { type: 'media', action };
  if (/^(?:(?:take|le|ek) )*(?:a )?screenshot(?: (?:lo|le|lelo))?$/.test(bare)) return { type: 'screenshot' };
  if (/^(?:lock (?:the |my )?(?:pc|computer|laptop|screen)|(?:pc|computer|laptop|screen) lock)$/.test(bare)) {
    return { type: 'lock' };
  }

  // Negations, questions and longer requests need the AI model
  if (/(?:^|\s)(?:mat|nahi|nahin|not|don't|dont|never|मत|नहीं|how|why|what|kaise|kyu|kyun|aur|and|then|phir|file)(?:\s|$)/.test(text)) return null;

  // [open] target | target [open]
  const all = text.split(' ');
  const openCount = all.filter((word) => OPEN.has(word)).length;
  if (openCount !== 1) return null;
  const target = all.filter((word) => !OPEN.has(word) && !FILLER.has(word)).join(' ');
  if (!target) return null;

  if (Object.hasOwn(SITES, target)) {
    const [name, url] = SITES[target];
    return { type: 'open_site', name, url };
  }
  if (/^(?:https?:\/\/)?(?:[a-z0-9-]+\.)+(?:com|in|org|net|io|dev|ai|co|app|edu|gov)$/.test(target)) {
    const host = target.replace(/^https?:\/\//, '');
    return { type: 'open_site', name: host, url: `https://${host}` };
  }

  const folder = target.replace(/ (?:folder|directory)$/, '');
  if (Object.hasOwn(FOLDERS, folder)) {
    return { type: 'open_folder', name: folder, folder: FOLDERS[folder] };
  }

  const page = target === 'settings' ? target : / settings?$/.test(target) ? target.replace(/ settings?$/, '') : '';
  if (page && Object.hasOwn(SETTINGS_PAGES, page)) {
    return { type: 'open_settings', name: page, page: SETTINGS_PAGES[page] };
  }

  // Maybe an installed app; the caller checks and otherwise asks the AI model.
  return target.split(' ').length <= 4 ? { type: 'open_app', name: target } : null;
}

const YES =
  /^(?:(?:haan|han|haa|ha|yes|yeah|yep|ok|okay|sure|confirm|confirmed|proceed|go ahead|do it|ji|हाँ|हां|हा|जी|कन्फर्म|bilkul|kar|karo|kardo|krdo|kr|do|de|please|sir)(?:\s+|$))+$/;
const NO =
  /^(?:(?:no|nahi|nahin|nhi|na|mat|cancel|stop|ruko|ruk|jao|rehne|do|karo|kar|kro|dont|don't|नहीं|मत|कैंसिल|रुको|रहने)(?:\s+|$))+$/;

/** Is this a plain yes / no to a pending confirmation? */
export function parseConfirmation(message: string): 'yes' | 'no' | null {
  const text = normalizeCommand(message);
  if (!text) return null;
  if (YES.test(text)) return 'yes';
  if (NO.test(text)) return 'no';
  return null;
}
