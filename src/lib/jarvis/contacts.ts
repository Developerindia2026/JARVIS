/** Which WhatsApp chat does the user mean? No imports, so the rules are easy to test. */
export type Match = { name: string; exact: boolean } | { candidates: string[] };

/** Lower case, without emoji, punctuation and invisible direction marks: "Mummy ❤️" → "mummy" */
export const simplify = (name: string) =>
  name.normalize('NFKC').replace(/[\u200d\ufe00-\ufe0f]/g, '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();

/** A message to the wrong person cannot be taken back, so only a clear match counts. */
export function matchContact(wanted: string, names: string[]): Match {
  const all = [...new Set(names)];
  const key = simplify(wanted);
  if (!key) return { candidates: [] };

  const identical = all.find((name) => name.trim() === wanted.trim());
  if (identical) return { name: identical, exact: true };
  const same = all.filter((name) => simplify(name) === key);
  if (same.length === 1) return { name: same[0], exact: true };
  if (same.length) return { candidates: same };

  // "Rahul" for "Rahul Sharma": every wanted word is the beginning of a word of the name
  const words = key.split(' ');
  const near = all.filter((name) => {
    const parts = simplify(name).split(' ');
    return words.every((word) => parts.some((part) => part.startsWith(word)));
  });
  return near.length === 1 ? { name: near[0], exact: false } : { candidates: near.slice(0, 6) };
}
