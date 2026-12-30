/**
 * The file a user double-clicks to start the PC agent: a Windows script with the agent inside.
 * The agent is inside, because a protected site (such as a Vercel preview) answers downloads with
 * a login page. Where the site allows it, the agent updates itself at the start (src/agent/update.ts),
 * so the same file can be used again and again.
 */

/** First line of public/jarvis-agent.cjs (scripts/build-agent.mjs), so another page is never taken for it. */
export const AGENT_MARK = '//JARVIS-PC-AGENT';

export function agentLauncher(origin: string, agentCode: string): string {
  // The address becomes part of a script, so nothing but a plain origin may pass
  if (!/^https?:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin)) throw new Error('Unsupported site address.');
  if (!agentCode.startsWith(`${AGENT_MARK}\n`)) throw new Error('The site did not return the PC agent.');

  // The mark is written in two parts here, so the search does not find this line
  const unpack =
    "const fs=require('fs'),all=fs.readFileSync(process.env.SELF,'utf8');" +
    "fs.writeFileSync(process.env.AGENT,all.slice(all.indexOf('//JARVIS-'+'PC-AGENT')))";
  const script = [
    '@echo off',
    'setlocal DisableDelayedExpansion',
    'title Jarvis PC Agent',
    'where node >nul 2>nul',
    'if errorlevel 1 (',
    '  echo Jarvis PC Agent needs Node.js. Install the LTS version, then open this file again.',
    '  start "" "https://nodejs.org/en/download"',
    '  pause',
    '  exit /b 1',
    ')',
    'set "SELF=%~f0"',
    'set "FOLDER=%USERPROFILE%\\.jarvis\\agent"',
    'set "AGENT=%FOLDER%\\jarvis-agent.cjs"',
    'if not exist "%FOLDER%" mkdir "%FOLDER%"',
    `node -e "${unpack}"`,
    'if errorlevel 1 (',
    '  echo The agent could not be saved.',
    '  pause',
    '  exit /b 1',
    ')',
    `node "%AGENT%" "${origin}"`,
    'pause',
    // Windows stops reading here; the rest is the agent
    'exit /b',
    '',
  ].join('\r\n');
  return script + agentCode;
}
