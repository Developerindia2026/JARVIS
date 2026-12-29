/** Runs instant commands (see commands.ts). Returns the reply, or null to ask the AI model. */
import type { InstantCommand } from './commands';
import * as computer from './computer';
import { knownFolder } from './policy';
import { openSite } from './site';

const MEDIA_REPLY = {
  volume_up: 'Volume badha diya.',
  volume_down: 'Volume kam kar diya.',
  mute: 'Mute toggle kar diya.',
  play_pause: 'Play/pause kar diya.',
  next: 'Agla track.',
  previous: 'Pichla track.',
} as const;

const now = (options: Intl.DateTimeFormatOptions) =>
  new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', ...options });

/** Opens the page and adds to the reply what the user should know. */
async function openAndReply(url: string, newTab: boolean | undefined, reply: string, focusedReply = reply): Promise<string> {
  const { how, problem } = await openSite(url, newTab);
  if (problem) {
    console.warn('[browser] The page reported a problem:', problem);
    return 'Tab khol diya, lekin page theek se load nahi hua. Ek baar dekh lijiye, Sir.';
  }
  if (how === 'untracked') return `${reply} Chrome control connected nahi hai, isliye alag tab mein khula.`;
  return how === 'focused' ? focusedReply : reply;
}

/** The page a command opens, or null when it is not about a web page. */
export async function webTarget(command: InstantCommand) {
  const target = (url: string, newTab: boolean | undefined, reply: string, focusedReply = reply) => ({
    url,
    newTab: newTab === true,
    reply,
    focusedReply,
  });
  switch (command.type) {
    case 'open_site':
      return target(
        command.url,
        command.newTab,
        `${command.name} khol diya, Sir.`,
        `${command.name} pehle se khula tha, wahi tab dikha diya, Sir.`
      );
    case 'youtube_play': {
      const url = await computer.findYouTubeVideo(command.query);
      return target(
        url,
        command.newTab,
        url.includes('/watch') ? `YouTube par "${command.query}" chala diya.` : `YouTube par "${command.query}" ke results khol diye.`
      );
    }
    case 'youtube_search':
      return target(
        `https://www.youtube.com/results?search_query=${encodeURIComponent(command.query)}`,
        command.newTab,
        `YouTube par "${command.query}" search kar diya.`
      );
    case 'google_search':
      return target(
        `https://www.google.com/search?q=${encodeURIComponent(command.query)}`,
        command.newTab,
        `Google par "${command.query}" search kar diya.`
      );
    default:
      return null;
  }
}

export async function runInstantCommand(command: InstantCommand, computerAllowed: boolean): Promise<string | null> {
  if (command.type === 'time') return `Abhi ${now({ timeStyle: 'short' })} ho rahe hain.`;
  if (command.type === 'date') return `Aaj ${now({ dateStyle: 'full' })} hai.`;
  if (!computerAllowed) return null;

  const page = await webTarget(command);
  if (page) return openAndReply(page.url, page.newTab, page.reply, page.focusedReply);

  switch (command.type) {
    case 'open_folder':
      await computer.openInExplorer(knownFolder(command.folder));
      return `${command.name} folder khol diya, Sir.`;
    case 'open_settings':
      await computer.openInExplorer(command.page);
      return command.name === 'settings' ? 'Settings khol di, Sir.' : `${command.name} settings khol di, Sir.`;
    case 'open_app': {
      const name = await computer.openApp(command.name);
      return name && `${name} khol diya, Sir.`;
    }
    case 'media':
      await computer.pressMediaKey(command.action);
      return MEDIA_REPLY[command.action];
    case 'screenshot':
      await computer.takeScreenshot();
      return 'Screenshot le liya, Pictures folder mein save hai.';
    case 'lock':
      await computer.power('lock');
      return 'Computer lock kar diya.';
    default:
      return null;
  }
}
