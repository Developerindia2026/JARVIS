/**
 * Sends a WhatsApp message through WhatsApp Web in the Chrome of the user, where they are logged in.
 * The steps are fixed code, not decisions of the AI model: it gives only the name and the text.
 */
import { readPhone } from '@/lib/daily/links';
import { callBrowser, runInPage } from '@/lib/mcp/playWright';
import { openInTab } from '@/lib/mcp/tabs';
import { matchContact } from './contacts';

const HOME = 'https://web.whatsapp.com/';
const LOAD_MS = 30_000;

/** Shared by both scripts. WhatsApp often changes its class names, so roles and fixed ids are used. */
const HELPERS = `
  const search = page.locator('#side [role="textbox"], #side [contenteditable="true"], #side input[type="text"]').first();
  const box = page.locator('#main footer [contenteditable="true"]').first();
  const until = async (ms, check) => {
    for (const end = Date.now() + ms; ; ) {
      const value = await check().catch(() => null);
      if (value || Date.now() > end) return value;
      await page.waitForTimeout(150);
    }
  };
  const clear = async (field) => {
    await field.click();
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.press('Delete');
  };
  const letters = (text) => text.normalize('NFKC').replace(/[\\u200d\\ufe00-\\ufe0f]/g, '').replace(/[^\\p{L}\\p{M}\\p{N}]+/gu, '');
`;

const PREPARE = `
  const state = await until(${LOAD_MS}, async () => {
    const useHere = page.getByRole('button', { name: /^(use here|यहाँ इस्तेमाल करें|यहां इस्तेमाल करें)$/i });
    if (await useHere.count()) {
      await useHere.first().click();
      await page.waitForTimeout(500);
      // The number in the address may be lost now
      if (input.phone) await page.goto(input.url, { waitUntil: 'domcontentloaded' });
    }
    if (await page.locator('canvas[aria-label*="QR"], [data-ref] canvas').count()) return 'login';
    if (input.phone) {
      if (await box.count()) return 'ready';
      const dialog = page.locator('[role="dialog"]');
      return (await dialog.count()) && /invalid|isn.t on whatsapp|not on whatsapp|अमान्य/i.test(await dialog.first().innerText()) ? 'no-number' : null;
    }
    return (await search.count()) ? 'ready' : null;
  });
  if (state !== 'ready' || input.phone) return { state: state || 'slow' };

  await clear(search);
  const names = () => page.evaluate(() =>
    [...document.querySelectorAll('#pane-side [role="row"], #pane-side [role="listitem"]')]
      .map((row) => row.querySelector('span[title]')?.getAttribute('title') || '').filter(Boolean));
  const before = JSON.stringify(await names());
  await page.keyboard.insertText(input.to);
  // The list changes after a moment, and is complete when it stops changing
  let last = before;
  let since = Date.now();
  const start = since;
  let found = [];
  while (Date.now() - start < 8000) {
    await page.waitForTimeout(150);
    found = await names();
    const now = JSON.stringify(found);
    if (now !== last) { last = now; since = Date.now(); }
    if (Date.now() - since > (last === before || !found.length ? 2500 : 700)) break;
  }
  return { state: 'ready', names: found };
`;

const SEND = `
  const title = async () => (await page.locator('#main header').first().innerText()).split('\\n').map((line) => line.trim()).filter(Boolean);
  if (input.name) {
    const row = page.locator('#pane-side [role="row"], #pane-side [role="listitem"]')
      .filter({ has: page.locator('span[title=' + JSON.stringify(input.name) + ']') }).first();
    await row.locator('span[title]').first().click();
    // Never type before the right chat is open
    const open = await until(8000, async () => {
      const spans = await page.locator('#main header span').evaluateAll((all) => all.map((span) => span.getAttribute('title') || span.textContent || ''));
      return spans.some((text) => text.trim() === input.name.trim());
    });
    if (!open) return { state: 'wrong-chat' };
    if (!input.exact && (await title()).slice(1).some((line) => line.includes(',') || /group|ग्रुप|समूह/i.test(line))) {
      return { state: 'group' };
    }
  }
  if (!(await until(5000, () => box.count()))) return { state: 'read-only' };
  const chat = input.name || (await title())[0] || '';

  // A message the user has begun is kept
  const draft = (await box.innerText()).trim();
  const type = async (text) => {
    const lines = text.split(/\\r?\\n/);
    for (let i = 0; i < lines.length; i += 1) {
      if (i) await page.keyboard.press('Shift+Enter');
      if (lines[i]) await page.keyboard.insertText(lines[i]);
    }
  };
  await box.click();
  if (draft) await clear(box);
  await type(input.text);
  const typed = await until(4000, async () => letters(await box.innerText()) === letters(input.text));
  if (!typed) {
    await clear(box);
    return { state: 'not-typed' };
  }

  const out = page.locator('#main .message-out');
  const last = async () => ((await out.count()) ? letters(await out.last().innerText()) : '');
  const count = await out.count();
  const sendButton = page.locator('#main footer button[aria-label="Send"], #main footer [role="button"][aria-label="Send"], #main footer button:has([data-icon*="send"])').first();
  if (await sendButton.count()) await sendButton.click({ timeout: 3000 }).catch(() => box.press('Enter'));
  else await box.press('Enter');

  const sent = await until(8000, async () =>
    !(await box.innerText()).trim() && ((await out.count()) > count || letters(input.text)) && (await last()).includes(letters(input.text)));
  // The clock means that it waits for the internet
  const waiting = sent && !(await until(6000, async () => !(await out.last().locator('[data-icon="msg-time"]').count())));
  if (sent) {
    if (draft) { await box.click(); await type(draft); }
    if (input.name) await clear(search).catch(() => {});
  }
  return { state: sent ? (waiting ? 'waiting' : 'sent') : 'unsure', chat };
`;

type Prepared = { state: 'ready' | 'login' | 'no-number' | 'slow'; names?: string[] };
type Sent = { state: 'sent' | 'waiting' | 'unsure' | 'wrong-chat' | 'group' | 'read-only' | 'not-typed'; chat?: string };

const script = (body: string, input: object) =>
  `async (page) => { const input = ${JSON.stringify(input)}; ${HELPERS} ${body} }`;

const PROBLEMS: Record<Exclude<Prepared['state'], 'ready'> | Exclude<Sent['state'], 'sent' | 'waiting' | 'unsure' | 'group'>, string> = {
  login: 'WhatsApp Web is not logged in in this Chrome. It shows a QR code now: the user must scan it once with the phone (WhatsApp > Linked devices), then ask again.',
  'no-number': 'This number is not on WhatsApp.',
  slow: 'WhatsApp Web did not finish loading. Check the internet connection.',
  'wrong-chat': 'The chat did not open, so nothing was sent.',
  'read-only': 'The user cannot write in this chat.',
  'not-typed': 'The text could not be entered, so nothing was sent.',
};

export async function sendWhatsApp(to: string, text: string) {
  const phone = /\p{L}/u.test(to) ? null : readPhone(to);
  const url = phone ? `${HOME}send?phone=${phone}` : HOME;
  const { problem } = await openInTab(callBrowser, url, { loadWaitMs: 15_000 });
  if (problem) return { sent: false, error: `WhatsApp Web did not open: ${problem.slice(0, 300)}` };

  const prepared = await runInPage<Prepared>(script(PREPARE, { to, phone, url }));
  if (prepared.state !== 'ready') return { sent: false, error: PROBLEMS[prepared.state] };

  let name = '';
  let exact = true;
  if (!phone) {
    const match = matchContact(to, prepared.names ?? []);
    if ('candidates' in match) {
      return match.candidates.length
        ? { sent: false, error: 'Several chats match. Ask the user which one.', candidates: match.candidates }
        : { sent: false, error: `No WhatsApp chat or contact is named "${to}". If you have not done so yet, call it again once with the name in the other script (Mummy / मम्मी). Otherwise ask for the saved name or the number.` };
    }
    ({ name, exact } = match);
  }
  const { state, chat } = await runInPage<Sent>(script(SEND, { name, exact, text }));
  switch (state) {
    case 'sent':
      return { sent: true, to: chat };
    case 'waiting':
      return { sent: true, to: chat, note: 'WhatsApp has it, but there is no internet connection right now. It goes out by itself.' };
    case 'unsure':
      return { sent: 'unknown', to: chat, error: 'Could not confirm that it was sent. Do not send it again; ask the user to look at the chat.' };
    case 'group':
      return { sent: false, error: `Only a group matches "${to}". Ask whether that is meant.`, candidates: [name] };
    default:
      return { sent: false, error: PROBLEMS[state] };
  }
}
