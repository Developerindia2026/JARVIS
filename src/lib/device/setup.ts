/** The file a user double-clicks to start the PC agent for this site. Null for an unusual address. */
export function agentLauncher(origin: string): string | null {
  // The address becomes part of a script, so nothing but a plain origin may pass
  if (!/^https?:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin)) return null;
  return [
    '@echo off',
    'title Jarvis PC Agent',
    'where node >nul 2>nul',
    'if errorlevel 1 (',
    '  echo Jarvis PC Agent needs Node.js. Install the LTS version, then open this file again.',
    '  start "" "https://nodejs.org/en/download"',
    '  pause',
    '  exit /b 1',
    ')',
    'set "FOLDER=%USERPROFILE%\\.jarvis\\agent"',
    'if not exist "%FOLDER%" mkdir "%FOLDER%"',
    `curl.exe -fsSL "${origin}/jarvis-agent.cjs" -o "%FOLDER%\\jarvis-agent.cjs"`,
    'if errorlevel 1 (',
    '  echo The agent could not be downloaded. Check the internet connection.',
    '  pause',
    '  exit /b 1',
    ')',
    `node "%FOLDER%\\jarvis-agent.cjs" "${origin}"`,
    'pause',
    '',
  ].join('\r\n');
}
