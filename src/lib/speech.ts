/**
 * Longest first pieces, in characters. Making the voice takes about a third of the time it plays, so a
 * short first piece is heard soon, and each piece is ready before the one before it ends.
 */
const LONGEST = [45, 50, 90, 160];
/** A pause may end the first piece from here on. */
const FIRST_PAUSE_FROM = 12;

/** Index of the last character of the next piece, or null: wait for more text. */
function cutAt(text: string, pieces: number): number | null {
  const longest = LONGEST[Math.min(pieces, LONGEST.length - 1)];
  const sentence = /[.!?।](?=\s)|\n/.exec(text)?.index ?? Infinity;
  const pauses = [...text.slice(0, longest + 1).matchAll(/[,;:—–](?=\s)/g)].map(({ index }) => index);

  if (pieces === 0) {
    const pause = pauses.find((index) => index >= FIRST_PAUSE_FROM);
    if (pause !== undefined && pause < sentence) return pause;
  }
  if (sentence < longest) return sentence;
  if (text.length <= longest) return null;

  const pause = pauses.findLast((index) => index >= longest / 3);
  if (pause !== undefined) return pause;
  // Not inside a [link](address), which is only removed as a whole
  const link = /\[[^\]]*(?:\](?:\([^)]*)?)?$/.exec(text.slice(0, longest + 1));
  const space = text.lastIndexOf(' ', link ? link.index : longest);
  if (space > 0) return space;
  return sentence < Infinity ? sentence : null;
}

/**
 * Splits a streamed reply into sentences, so Jarvis can start speaking
 * before the whole answer has arrived. Code and markdown are not read aloud.
 */
export function createSentenceSplitter() {
  let buffer = '';
  let inCode = false;
  let pieces = 0;

  function clean(text: string): string {
    return text
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/https?:\/\/\S+/g, 'link')
      .replace(/^\s*(?:#{1,6}|[-*+>])\s+/gm, '')
      .replace(/[*_`~|]/g, '')
      .replace(/\p{Extended_Pictographic}/gu, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function take(final: boolean): string[] {
    const sentences: string[] = [];
    for (;;) {
      const fence = buffer.indexOf('```');
      if (inCode) {
        if (fence < 0) {
          // Keep the end: it may be the first part of the closing ```
          buffer = final ? '' : buffer.slice(-2);
          return sentences;
        }
        buffer = buffer.slice(fence + 3);
        inCode = false;
        continue;
      }

      const text = fence < 0 ? buffer : buffer.slice(0, fence);
      const end = cutAt(text, pieces);
      if (end !== null) {
        const piece = clean(text.slice(0, end + 1));
        sentences.push(piece);
        buffer = buffer.slice(end + 1);
        if (/[\p{L}\p{N}]/u.test(piece)) pieces += 1;
      } else if (fence >= 0) {
        sentences.push(clean(text));
        buffer = buffer.slice(fence + 3);
        inCode = true;
      } else {
        if (final) {
          sentences.push(clean(buffer));
          buffer = '';
        }
        return sentences;
      }
    }
  }

  const speakable = (sentences: string[]) => sentences.filter((sentence) => /[\p{L}\p{N}]/u.test(sentence));

  return {
    push(text: string): string[] {
      buffer += text;
      return speakable(take(false));
    },
    /** Call once at the end to get the last, unfinished sentence. */
    flush: () => speakable(take(true)),
  };
}
