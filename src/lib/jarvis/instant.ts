/** Runs instant commands (see commands.ts). Returns the reply, or null to ask the AI model. */
import { browserUsedRecently, getBrowserTools } from '@/lib/mcp/playWright';
import type { InstantCommand } from './commands';
import * as computer from './computer';
import { knownFolder } from './policy';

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

/** Uses the tab Jarvis already controls, so the next command can continue there. */
async function openSite(url: string): Promise<void> {
  if (browserUsedRecently()) {
    try {
      const navigate = (await getBrowserTools()).browser_navigate?.execute as
        | ((input: { url: string }, options: object) => Promise<{ isError?: boolean }>)
        | undefined;
      const result = await navigate?.({ url }, { toolCallId: 'instant', messages: [], abortSignal: AbortSignal.timeout(8_000) });
      if (result && !result.isError) return;
    } catch {
      // Fall through to the default browser
    }
  }
  await computer.openUrl(url);
}

export async function runInstantCommand(command: InstantCommand, computerAllowed: boolean): Promise<string | null> {
  if (command.type === 'time') return `Abhi ${now({ timeStyle: 'short' })} ho rahe hain.`;
  if (command.type === 'date') return `Aaj ${now({ dateStyle: 'full' })} hai.`;
  if (!computerAllowed) return null;

  switch (command.type) {
    case 'open_site':
      await openSite(command.url);
      return `${command.name} khol diya, Sir.`;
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
    case 'youtube_play': {
      const url = await computer.findYouTubeVideo(command.query);
      await openSite(url);
      return url.includes('/watch') ? `YouTube par "${command.query}" chala diya.` : `YouTube par "${command.query}" ke results khol diye.`;
    }
    case 'youtube_search':
      await openSite(`https://www.youtube.com/results?search_query=${encodeURIComponent(command.query)}`);
      return `YouTube par "${command.query}" search kar diya.`;
    case 'google_search':
      await openSite(`https://www.google.com/search?q=${encodeURIComponent(command.query)}`);
      return `Google par "${command.query}" search kar diya.`;
    case 'media':
      await computer.pressMediaKey(command.action);
      return MEDIA_REPLY[command.action];
    case 'screenshot':
      await computer.takeScreenshot();
      return 'Screenshot le liya, Pictures folder mein save hai.';
    case 'lock':
      await computer.power('lock');
      return 'Computer lock kar diya.';
  }
}
