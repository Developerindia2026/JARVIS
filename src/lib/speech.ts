/**
 * Splits a streamed reply into sentences, so Jarvis can start speaking
 * before the whole answer has arrived. Code and markdown are not read aloud.
 */
export function createSentenceSplitter() {
  let buffer = '';
  let inCode = false;
  let started = false;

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
      const sentence = /[.!?।](?=\s)|\n/.exec(text);
      // The first words should be heard soon, so a long opening is cut at a pause
      const pause = started ? null : /^[\s\S]{24,}?([,;:—–])(?=\s)/.exec(text);
      const pauseAt = pause ? pause[0].length - 1 : Infinity;
      const end = pauseAt < (sentence?.index ?? Infinity) ? { index: pauseAt } : sentence;
      if (end) {
        sentences.push(clean(text.slice(0, end.index + 1)));
        buffer = buffer.slice(end.index + 1);
        started = true;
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
