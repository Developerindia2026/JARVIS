# JARVIS

A voice and chat assistant that controls this Windows computer and your Chrome browser.

```bash
npm run dev     # http://localhost:3000 (only reachable from this computer)
npm test        # command parser, safety rules and speech
```

- **Instant commands** ("okay jarvis, youtube kholo") run without the AI model: `src/lib/jarvis/commands.ts`
- **Everything else** goes to the AI model with computer and browser tools: `src/lib/jarvis/agent.ts`, `tools.ts`
- **Calendar and alarms**: `src/lib/schedule/`. `clock.ts` runs inside the server and speaks through the open tab, or directly through the speakers when no tab is open
- **Extension popup**: `src/components/ExtensionPrompt.tsx` asks for the Playwright Extension when it is missing. On this computer the server checks Chrome; on a remote server the user confirms it, and browser control is not available there
- **Safety rules** (what needs a "haan", what is never allowed): `src/lib/jarvis/policy.ts`
- Old versions of files that Jarvis changes are kept in `%USERPROFILE%\.jarvis\backups`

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
