// Run with: npm test
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { parseConfirmation, parseInstantCommand } from '../src/lib/jarvis/commands.ts';
import * as policy from '../src/lib/jarvis/policy.ts';
import { announcement, fromIst, nextOccurrence, toIst } from '../src/lib/schedule/time.ts';
import { parseNewsFeed } from '../src/lib/jarvis/news.ts';
import { toSpeakable } from '../src/lib/voice/hinglish.ts';
import { createSentenceSplitter } from '../src/lib/speech.ts';

const short = (text) => {
  const c = parseInstantCommand(text);
  return c && [c.type, c.query ?? c.action ?? c.url ?? c.folder ?? c.page ?? c.name].filter(Boolean).join(':');
};

test('instant commands', () => {
  const cases = {
    'okay jarvis jra youtube open krna': 'open_site:https://www.youtube.com',
    'ओके जार्विस ज़रा यूट्यूब ओपन करना': 'open_site:https://www.youtube.com',
    'यूट्यूब खोलो': 'open_site:https://www.youtube.com',
    'Hey Jarvis, open GitHub please.': 'open_site:https://github.com',
    'example.com kholo': 'open_site:https://example.com',
    'downloads folder kholo': 'open_folder:downloads',
    'open wifi settings': 'open_settings:ms-settings:network-wifi',
    'notepad kholo': 'open_app:notepad',
    'youtube pe lofi beats search karo': 'youtube_search:lofi beats',
    'youtube kholo aur kesariya chalao': 'youtube_play:kesariya',
    'यूट्यूब पर केसरिया गाना चलाओ': 'youtube_play:केसरिया song',
    'play kesariya song on youtube': 'youtube_play:kesariya song',
    'arijit singh ka gaana chalao': 'youtube_play:arijit singh ka gaana',
    'google pe next js docs search karo': 'google_search:next js docs',
    'volume badhao': 'media:volume_up',
    'वॉल्यूम कम करो': 'media:volume_down',
    'gaana pause karo': 'media:play_pause',
    'screenshot lo': 'screenshot',
    'lock my laptop': 'lock',
    'kitne baje hai': 'time',
  };
  for (const [text, expected] of Object.entries(cases)) assert.equal(short(text), expected, text);
});

test('everything else goes to the AI model', () => {
  for (const text of [
    'youtube mat kholo',
    "don't open youtube",
    'how do i open a file in python',
    'what type of database is mongodb',
    'youtube pe lofi search karo aur pehla video chalao',
    'open youtube and then github',
    'play chess with me',
    'explain google search',
    'volume 30 percent karo',
    'jarvis',
    '',
  ]) {
    assert.ok(short(text) === null, `${text} → ${short(text)}`);
  }
});

test('confirmations', () => {
  for (const text of ['haan', 'Haan kar do', 'yes', 'हाँ', 'हां कर दो', 'ok jarvis haan', 'Yes, do it.']) {
    assert.equal(parseConfirmation(text), 'yes', text);
  }
  for (const text of ['nahi', 'no', 'cancel', 'mat karo', 'नहीं', 'rehne do']) {
    assert.equal(parseConfirmation(text), 'no', text);
  }
  for (const text of ['haan lekin pehle backup lo', 'yes what is this', 'youtube kholo']) {
    assert.equal(parseConfirmation(text), null, text);
  }
});

const inProject = (file) => path.join(policy.PROJECT_ROOT, file);

test('secrets are never readable', async () => {
  for (const file of ['.env', '.env.local', '.env.', '.env ', '~/.ssh/config', '~/.aws/credentials', 'server.pem',
    '%LOCALAPPDATA%\\Google\\Chrome\\User Data\\Default\\Login Data', '\\\\server\\share\\x', '\\\\?\\C:\\x', '.env::$DATA']) {
    await assert.rejects(policy.safePath(file), undefined, file);
  }
  assert.equal(await policy.safePath('README.md'), inProject('README.md'));
  assert.equal(policy.resolvePath('Desktop/a.txt'), path.join(os.homedir(), 'Desktop', 'a.txt'));
});

test('risky writes need a yes', () => {
  const ask = policy.writeNeedsConfirmation;
  assert.equal(ask(inProject('src/components/Dashboard.tsx'), true), false);
  assert.equal(ask(inProject('src/lib/jarvis/policy.ts'), true), true);
  assert.equal(ask(inProject('package.json'), true), true);
  assert.equal(ask(path.join(os.homedir(), 'Desktop', 'new.txt'), false), false);
  assert.equal(ask(path.join(os.homedir(), 'Desktop', 'old.txt'), true), true);
  assert.equal(ask(path.join(os.homedir(), 'Desktop', 'x.bat'), false), true);
  assert.equal(ask(path.join(process.env.APPDATA, 'Microsoft/Windows/Start Menu/Programs/Startup/x.txt'), false), true);
  assert.ok(policy.isIrreplaceable('C:\\') && policy.isIrreplaceable(os.homedir()) && policy.isIrreplaceable(policy.PROJECT_ROOT));
  assert.ok(!policy.isIrreplaceable(path.join(os.homedir(), 'Desktop', 'x')));
});

test('computer access is local only', () => {
  const request = (headers) => new Request('http://localhost/', { headers });
  assert.ok(policy.isComputerAccessAllowed(request({ host: 'localhost:3000', 'x-forwarded-for': '::1' }), 'a@b.c'));
  assert.ok(!policy.isComputerAccessAllowed(request({ host: '192.168.1.20:3000' }), 'a@b.c'));
  assert.ok(!policy.isComputerAccessAllowed(request({ host: 'localhost:3000', 'x-forwarded-for': '192.168.1.5' }), 'a@b.c'));
  assert.ok(!policy.isSameOrigin(request({ host: 'localhost:3000', origin: 'http://localhost:5000' })));
  assert.ok(policy.isSameOrigin(request({ host: 'localhost:3000', origin: 'http://localhost:3000' })));
});

test('speech: whole sentences, no code', () => {
  const splitter = createSentenceSplitter();
  const spoken = [];
  for (const char of 'Namaste **Sir**. Version 1.5 ready hai!\n```js\nalert(1). x\n```\n- Dekho [docs](https://a.b) ab') spoken.push(...splitter.push(char));
  spoken.push(...splitter.flush());
  assert.deepEqual(spoken, ['Namaste Sir.', 'Version 1.5 ready hai!', 'Dekho docs ab']);
});

test('schedule dates', () => {
  const at = (date, time = '09:00') => fromIst(date, time);
  const next = (start, repeat, after) => {
    const { date, time } = toIst(nextOccurrence(start, repeat, after));
    return `${date} ${time}`;
  };
  assert.equal(at('2026-12-29', '17:00').toISOString(), '2026-12-29T11:30:00.000Z');
  assert.equal(at('2026-02-31'), null);
  assert.equal(at('2026-12-29', '25:00'), null);
  assert.equal(nextOccurrence(at('2026-01-01'), 'none', at('2026-01-02')), null);
  assert.equal(next(at('2026-01-01', '00:30'), 'daily', at('2026-01-05', '00:30')), '2026-01-06 00:30');
  assert.equal(next(at('2026-01-01'), 'weekly', at('2026-01-02')), '2026-01-08 09:00');
  assert.equal(next(at('2026-01-31'), 'monthly', at('2026-02-01')), '2026-02-28 09:00');
  assert.equal(next(at('2026-01-31'), 'monthly', at('2026-03-01')), '2026-03-31 09:00');
  assert.equal(next(at('2024-02-29'), 'yearly', at('2026-12-01')), '2027-02-28 09:00');
  assert.equal(next(at('2024-02-29'), 'yearly', at('2027-12-01')), '2028-02-29 09:00');
  assert.match(announcement({ title: 'Chai', kind: 'alarm', important: false, at: '2026-12-29T11:30:00Z' }, false), /alarm.*Chai/);
});

test('text for the Hindi voice', () => {
  assert.equal(toSpeakable('YouTube khol diya, Sir.'), 'यूट्यूब खोल दिया, सर.');
  assert.equal(toSpeakable('Kal shaam 5:00 pm client meeting hai'), 'कल शाम 5 बजे क्लाइंट मीटिंग है');
  assert.equal(toSpeakable('Abhi 10:26 am ho rahe hain.'), 'अभी सुबह 10 बजकर 26 मिनट हो रहे हैं.');
  assert.equal(toSpeakable('This is the main page.'), 'This is the main page.');
  assert.equal(toSpeakable('नमस्ते Sir, 50% kaam ho gaya'), 'नमस्ते सर, 50 प्रतिशत काम हो गया');
});

test('a long first sentence starts at its first pause', () => {
  const splitter = createSentenceSplitter();
  const spoken = splitter.push('JavaScript ek programming language hai, jo websites chalati hai. Ye browser mein, aur server par bhi chalti hai. ');
  assert.deepEqual(spoken, ['JavaScript ek programming language hai,', 'jo websites chalati hai.', 'Ye browser mein, aur server par bhi chalti hai.']);
});

test('news feed', () => {
  const item = (title, link, source) =>
    `<item><title>${title}</title><link>${link}</link><pubDate>Mon, 28 Dec 2026 03:49:00 GMT</pubDate><source url="https://t.in">${source}</source></item>`;
  const items = parseNewsFeed(
    item('Rain &amp; fog hit Delhi flights - The Hindu', 'https://news.google.com/a?oc=5', 'The Hindu') +
      item('Desert Vipers - Cricbuzz', 'https://news.google.com/b', 'Cricbuzz') +
      item('This link is not safe at all - X', 'javascript:alert(1)', 'X')
  );
  assert.deepEqual(items, [
    { heading: 'Rain & fog hit Delhi flights', url: 'https://news.google.com/a?oc=5', source: 'The Hindu', date: '2026-12-28T03:49:00.000Z' },
  ]);
});
