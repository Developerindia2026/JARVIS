/** Finds Google Chrome and the profile that Jarvis works in. */
const fs = require('node:fs');
const path = require('node:path');

const EXTENSION_ID = 'mmlmfjhmonkocbjadbfplnigmagldckm';

function chromePath(env = process.env) {
  return [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA]
    .filter(Boolean)
    .map((folder) => path.join(folder, 'Google', 'Chrome', 'Application', 'chrome.exe'))
    .find((file) => fs.existsSync(file));
}

/** The profile with the Playwright Extension, as in src/lib/mcp/playWright.ts. Null: Chrome decides. */
function profileWithExtension(env = process.env) {
  const userData = path.join(env.LOCALAPPDATA || '', 'Google', 'Chrome', 'User Data');
  try {
    return (
      fs
        .readdirSync(userData)
        .filter((name) => name === 'Default' || /^Profile \d+$/.test(name))
        .find((name) => fs.existsSync(path.join(userData, name, 'Extensions', EXTENSION_ID))) || null
    );
  } catch {
    return null;
  }
}

/** Only https, or http on this computer. The address becomes part of a command line. */
function readSite(input) {
  if (!input || !URL.canParse(input)) return null;
  const { protocol, hostname, origin } = new URL(input);
  const local = hostname === 'localhost' || hostname === '127.0.0.1';
  return protocol === 'https:' || (protocol === 'http:' && local) ? origin : null;
}

module.exports = { chromePath, profileWithExtension, readSite };
