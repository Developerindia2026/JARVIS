# JARVIS

A voice and chat assistant that controls this Windows computer and your Chrome browser.

```bash
npm run dev     # http://localhost:3000 (only reachable from this computer)
npm test        # command parser, safety rules and speech
```

- **Instant commands** ("okay jarvis, youtube kholo") run without the AI model: `src/lib/jarvis/commands.ts`
- **Everything else** goes to the AI model with computer and browser tools: `src/lib/jarvis/agent.ts`, `tools.ts`
- **Greeting**: a double clap (or "Hey Jarvis") is answered with a greeting that changes every time: `src/lib/greeting.ts`. While no Jarvis page is open, the Windows app hears the clap itself, plays a recorded greeting from `desktop-agent/voice/` and opens Jarvis. After a change to the texts run `npm run build:greetings`. The tray menu turns it off
- **WhatsApp**: "WhatsApp par Mummy ko msg bhejo ki ..." sends it through WhatsApp Web in your Chrome, where you must be logged in. It needs the Playwright Extension (and on a hosted site the PC agent). Jarvis asks only when several chats match the name: `src/lib/jarvis/whatsapp.ts`
- **Slow computers**: nothing on the page moves while Jarvis is idle, hand tracking runs in a worker, and the camera drawer paints less when the computer cannot keep up
- **Everyday tools**: `src/lib/daily/`. Routes and nearby places on a map with live tracking, forecast and AQI, world time, calculator, units, currency, market prices, lists, expenses, reading web pages, and WhatsApp/email drafts. They need no key except `WEBSEARCH` (web pages) and also work without the PC agent. The browser sends the position of the user only with messages that need it (`locationIntent.ts`); it then goes to the free OpenStreetMap services, which are meant for light use: for many users, host your own or use a paid one
- **Camera drawer**: `src/lib/drawer/` ("camera drawer kholo", or the pencil button). Draw in the air with one finger, make solids with both hands, move and resize them with a pinch. MediaPipe finds the hands in the browser; its files are put into `public/hand-tracking/` by `scripts/prepare-hand-tracking.mjs`. After a pause `/api/drawer` gets a picture of the drawing only (never of the user) and Jarvis comments; the bubble button turns that off
- **Calendar and alarms**: `src/lib/schedule/`. `clock.ts` runs inside the server and speaks through the open tab, or directly through the speakers when no tab is open
- **Extension popup**: `src/components/ExtensionPrompt.tsx` asks for the Playwright Extension when it is missing. On a hosted site it also connects the PC agent
- **Safety rules** (what is never allowed, and what needs a "haan" when full access is off): `src/lib/jarvis/policy.ts`
- **Full access** is on by default: Jarvis deletes, moves and runs commands without asking, also after it has read a web page. A planted text on a page could therefore cause an action. Turn it off in the popup behind the puzzle button, or for everyone with `JARVIS_ASK_FIRST=on`
- **Playwright "Allow" page**: paste the token of the extension once in the same popup. It is kept in `%USERPROFILE%\.jarvis\browser-token`
- Old versions of files that Jarvis changes are kept in `%USERPROFILE%\.jarvis\backups`

## On a hosted site (Vercel)

A hosted server cannot reach the computer of the user, so it sends actions through the open page (`src/lib/device/`):

- **Without any setup** the page itself opens websites, YouTube and searches. Chrome blocks tabs that open without a click (voice commands), so allow pop-ups for the site once; until then Jarvis shows a button
- **With the Jarvis PC Agent** everything works as on a local server: clicking and typing in Chrome, apps, files, volume, power. The user downloads a small file from the puzzle button, opens it (needs Windows and Node.js) and presses "Connect karo". The same file works every time: at each start it fetches the current agent from its site
- The agent only works for the exact address it was downloaded from. Use the production domain: every Vercel preview has a new address
- The agent (`src/agent/`, built by `npm run build:agent`) only listens on 127.0.0.1, only accepts the site it was downloaded from, and applies `policy.ts` on the user's computer. Whoever controls the site can control connected computers, so protect the Vercel and GitHub accounts
- One tab per site: `src/lib/jarvis/chromeTabs.ts` finds the open tab through Windows accessibility, also when the Playwright Extension does not control it
- After a change to the agent, increase `AGENT_VERSION` in `src/lib/device/protocol.ts`; users get it when they open their file again. Only when older agents cannot work at all, also increase `MIN_AGENT_VERSION`. Its log is `%USERPROFILE%\.jarvis\agent\agent.log`
- `JARVIS_COMPUTER_ACCESS=off` on the server also turns the agent off for this site
- Reminders are checked while a Jarvis tab is open

## Windows app

`npm run build:desktop` builds `desktop-agent/dist/Jarvis-Setup.exe` (Electron). It stays in the tray, starts with Windows, and brings the PC agent and the Playwright server along, so users need neither Node.js nor the `.cmd` file. The window itself is Chrome in app mode, because speech recognition exists only in Chrome.

- The app opens `jarvisSite` in `desktop-agent/package.json`. For the development server: `$env:JARVIS_SITE='http://localhost:3000'; npm run desktop`
- The install button uses `/api/desktop`: on this computer the file in `dist`, on the hosted site the latest GitHub release. `.github/workflows/desktop-release.yml` builds and publishes that release when `desktop-agent/` changes on `main`, or when started by hand in the Actions tab. For another download address set `JARVIS_DESKTOP_URL`
- Increase `version` in `desktop-agent/package.json` for a new release; with the same version the file of the existing release is replaced
- The file is not signed, so Windows SmartScreen warns users until you sign it with a certificate

Optional `.env` settings:

| Name | Purpose |
| --- | --- |
| `PLAYWRIGHT_MCP_EXTENSION_TOKEN` | Token shown by the Playwright Extension; skips its "Allow" page |
| `PLAYWRIGHT_MCP_PROFILE_DIR_NAME` | Chrome profile with the extension, e.g. `Profile 1` (found automatically) |
| `JARVIS_OWNER_EMAIL` | Only this account may control the computer |
| `JARVIS_ASK_FIRST=on` | Jarvis asks before risky actions, whatever the user chose |
| `JARVIS_COMPUTER_ACCESS=off` | Turns computer control off |

---

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Interface and voice

- **Voice**: `src/lib/voice/`. A Hindi male voice (Piper "Rohan", IIT Madras data) that runs on this computer: free, offline, no account. `engine.ts` has the pitch and pace settings (`PITCH`, `PACE`); `hinglish.ts` turns Roman Hinglish into Devanagari so it is pronounced correctly. Add missing words to its list
- **Wake up**: the ear button turns on `src/lib/wake/`. A double clap or "Hey Jarvis" then starts voice mode, and "Hey Jarvis, YouTube kholo" runs the command at once. A Jarvis tab must be open. Claps are found on this computer; for the words Chrome keeps sending the microphone sound to its speech service while the ear is on
- **Camera and screen**: `src/lib/vision/`. The camera is on while voice mode is on, with a visible preview. A still picture goes to the AI provider with a question that points at something ("ye kya hai"; `intent.ts` has the words) and with a check-in. "Meri screen par kya hai" takes a picture of the screen through the local server or the PC agent
- **Check-ins**: `src/lib/checkin.ts`. In voice mode Jarvis speaks first after 45 seconds of silence, then after 3 and 8 minutes, then it waits. With the camera on, `/api/checkin` reacts to the mood it sees and stays silent when nobody is there. The user can turn it off in the popup behind the puzzle button
- **HUD**: `src/components/hud/`. The reactor, the side panels (real CPU, memory, disk and schedules) and the popup for news and reports
- **News**: `src/lib/jarvis/news.ts`, from the Google News feed

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
