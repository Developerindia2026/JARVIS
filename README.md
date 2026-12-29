# JARVIS

A voice and chat assistant that controls this Windows computer and your Chrome browser.

```bash
npm run dev     # http://localhost:3000 (only reachable from this computer)
npm test        # command parser, safety rules and speech
```

- **Instant commands** ("okay jarvis, youtube kholo") run without the AI model: `src/lib/jarvis/commands.ts`
- **Everything else** goes to the AI model with computer and browser tools: `src/lib/jarvis/agent.ts`, `tools.ts`
- **Calendar and alarms**: `src/lib/schedule/`. `clock.ts` runs inside the server and speaks through the open tab, or directly through the speakers when no tab is open
- **Extension popup**: `src/components/ExtensionPrompt.tsx` asks for the Playwright Extension when it is missing. On a hosted site it also connects the PC agent
- **Safety rules** (what needs a "haan", what is never allowed): `src/lib/jarvis/policy.ts`
- Old versions of files that Jarvis changes are kept in `%USERPROFILE%\.jarvis\backups`

## On a hosted site (Vercel)

A hosted server cannot reach the computer of the user, so it sends actions through the open page (`src/lib/device/`):

- **Without any setup** the page itself opens websites, YouTube and searches. Chrome blocks tabs that open without a click (voice commands), so allow pop-ups for the site once; until then Jarvis shows a button
- **With the Jarvis PC Agent** everything works as on a local server: clicking and typing in Chrome, apps, files, volume, power. The user downloads a small file from the puzzle button, opens it (needs Windows and Node.js) and presses "Connect karo"
- The agent only works for the exact address it was downloaded from. Use the production domain: every Vercel preview has a new address
- The agent (`src/agent/`, built by `npm run build:agent`) only listens on 127.0.0.1, only accepts the site it was downloaded from, and applies `policy.ts` on the user's computer. Whoever controls the site can control connected computers, so protect the Vercel and GitHub accounts
- One tab per site: `src/lib/jarvis/chromeTabs.ts` finds the open tab through Windows accessibility, also when the Playwright Extension does not control it
- After a change to the agent, increase `AGENT_VERSION` in `src/lib/device/protocol.ts`; the page then asks users for a new download. Its log is `%USERPROFILE%\.jarvis\agent\agent.log`
- `JARVIS_COMPUTER_ACCESS=off` on the server also turns the agent off for this site
- Reminders are checked while a Jarvis tab is open

Optional `.env` settings:

| Name | Purpose |
| --- | --- |
| `PLAYWRIGHT_MCP_EXTENSION_TOKEN` | Token shown by the Playwright Extension; skips its "Allow" page |
| `PLAYWRIGHT_MCP_PROFILE_DIR_NAME` | Chrome profile with the extension, e.g. `Profile 1` (found automatically) |
| `JARVIS_OWNER_EMAIL` | Only this account may control the computer |
| `JARVIS_COMPUTER_ACCESS=off` | Turns computer control off |

---

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Interface and voice

- **Voice**: `src/lib/voice/`. A Hindi male voice (Piper "Rohan", IIT Madras data) that runs on this computer: free, offline, no account. `engine.ts` has the pitch and echo settings; `hinglish.ts` turns Roman Hinglish into Devanagari so it is pronounced correctly. Add missing words to its list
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
