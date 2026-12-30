/**
 * What the user says about the camera drawer, understood without the AI model.
 * Rule as in lib/jarvis/commands.ts: the WHOLE sentence matches, or the AI model answers.
 */
import type { Solid } from './board.ts';

export type DrawerCommand =
  | { type: 'open' | 'close' | 'undo' | 'clear' | 'save' | 'bigger' | 'smaller' }
  | { type: 'add'; solid: Solid };

const HINDI = new Map(
  Object.entries({
    ड्रॉअर: 'drawer', ड्रॉवर: 'drawer', ड्रावर: 'drawer', ड्रॉयर: 'drawer', ड्रायर: 'drawer', ड्राअर: 'drawer', ड्रॉर: 'drawer',
    ड्रा: 'draw', ड्रॉ: 'draw', ड्रॉइंग: 'drawing', ड्राइंग: 'drawing', ड्रॉविंग: 'drawing', होलोग्राम: 'hologram', बोर्ड: 'board', एयर: 'air',
    बंद: 'band', क्लोज: 'close', क्लोज़: 'close', हटाओ: 'hatao', हटा: 'hatao', मिटाओ: 'mitao', मिटा: 'mitao', साफ: 'saaf', साफ़: 'saaf', सब: 'sab',
    अनडू: 'undo', वापस: 'wapas', पिछला: 'pichla', लास्ट: 'last', आखिरी: 'last', वाला: 'wala', सेव: 'save',
    क्यूब: 'cube', डिब्बा: 'cube', गोला: 'sphere', पिरामिड: 'pyramid', बनाओ: 'banao', बना: 'banao', बड़ा: 'bada', छोटा: 'chhota', इसको: 'isko', इसे: 'isko',
  }).map(([word, latin]) => [word.normalize('NFC'), latin])
);

const FILLER = new Set(
  ('karo kro kar kr krna karna kare karde krde kardo krdo do de dena dedo dijiye na to toh please plz pls zara jara jra ' +
    'ek a an the my mera mere meri ko sir bhai can could you will would me mein mai pe par for abhi ab now okay ok wala wali isko ise ye yeh it this apna').split(' ')
);

const SUBJECT = '(?:camera (?:drawer|drawing|draw|board)|(?:camera )?(?:drawing board|air (?:drawing|draw|drawer)|hologram(?: (?:drawer|board|mode|drawing))?|drawer))';
const OPEN = '(?:open+|kholo|khol|kholna|kholiye|start|launch|chalu|shuru|on)';
const CLOSE = '(?:close|band|off|stop|exit)';
const SOLIDS: Record<string, Solid> = { cube: 'cube', box: 'cube', sphere: 'sphere', ball: 'sphere', gola: 'sphere', pyramid: 'pyramid' };

const either = (a: string, b: string) => new RegExp(`^(?:${a} ${b}|${b} ${a})$`);
const OPEN_DRAWER = either(SUBJECT, OPEN);
const CLOSE_DRAWER = either(SUBJECT, CLOSE);
const ADD = /^(?:(?:banao|bana|create|make|add|draw) (\w+)|(\w+) (?:banao|bana|add|create))$/;

/** `text`: already through normalizeCommand() of lib/jarvis/commands.ts */
export function parseDrawerCommand(text: string, isOpen: boolean): DrawerCommand | null {
  const said = text
    .split(' ')
    .map((word) => HINDI.get(word) ?? word)
    .filter((word) => !FILLER.has(word))
    .join(' ');
  if (OPEN_DRAWER.test(said) || /^camera (?:draw|drawing)$/.test(said)) return { type: 'open' };
  if (!isOpen) return null;

  if (CLOSE_DRAWER.test(said)) return { type: 'close' };
  if (/^(?:undo|(?:last|pichla) (?:hatao|hata|undo|mitao|delete|remove)|(?:undo|delete|remove) last|wapas)$/.test(said)) return { type: 'undo' };
  if (/^(?:clear|(?:sab|all|board|sab kuch|drawing|screen) (?:hatao|hata|mitao|mita|saaf|clear|delete)|clear (?:all|board|drawing|screen|everything)|saaf)$/.test(said)) return { type: 'clear' };
  if (/^(?:(?:drawing |photo |image )?save|save (?:drawing|image|photo))$/.test(said)) return { type: 'save' };
  if (/^(?:bada|bigger|enlarge|make bigger|size (?:bada|badhao))$/.test(said)) return { type: 'bigger' };
  if (/^(?:chhota|chota|smaller|make smaller|size (?:chhota|chota|kam))$/.test(said)) return { type: 'smaller' };
  const solid = ADD.exec(said);
  const name = solid?.[1] ?? solid?.[2];
  return name && Object.hasOwn(SOLIDS, name) ? { type: 'add', solid: SOLIDS[name] } : null;
}
