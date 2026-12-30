/**
 * What Jarvis may do on this computer.
 * ------------------------------------
 * These rules are enforced in code, not in the prompt, because a web page or a
 * file that Jarvis reads can contain text that tries to give it instructions.
 */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { KnownFolder } from './commands';

export const PROJECT_ROOT = /*turbopackIgnore: true*/ process.cwd();

const LOOPBACK = /^(?:localhost|127(?:\.\d+){3}|\[?::1\]?|::ffff:127(?:\.\d+){3})$/i;

/** Computer control only works for a signed-in user sitting at this computer. */
export function isComputerAccessAllowed(request: Request, email: string | undefined): boolean {
  if (process.env.VERCEL || process.platform !== 'win32') return false;
  if (process.env.JARVIS_COMPUTER_ACCESS === 'off') return false;

  const owner = process.env.JARVIS_OWNER_EMAIL?.trim().toLowerCase();
  if (owner && owner !== email?.toLowerCase()) return false;

  const host = request.headers.get('host') ?? '';
  if (!LOOPBACK.test(host.replace(/:\d+$/, ''))) return false;

  const forwarded = request.headers.get('x-forwarded-for');
  return !forwarded || forwarded.split(',').every((ip) => LOOPBACK.test(ip.trim()));
}

/** Full access is the default; JARVIS_ASK_FIRST=on brings back the question before risky actions. */
export function isFullAccess(): boolean {
  return process.env.JARVIS_ASK_FIRST?.trim().toLowerCase() !== 'on';
}

/** Blocks other sites (and other localhost ports) from sending commands. */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return request.headers.get('sec-fetch-site') !== 'cross-site';
  try {
    return new URL(origin).host === request.headers.get('host');
  } catch {
    return false;
  }
}

export function knownFolder(folder: KnownFolder): string {
  if (folder === 'project') return PROJECT_ROOT;
  if (folder === 'home') return os.homedir();
  return path.join(os.homedir(), folder[0].toUpperCase() + folder.slice(1));
}

const FOLDER_ALIAS = /^(desktop|downloads|documents|pictures|music|videos)(?=$|[\\/])/i;

/** Accepts absolute paths, "~/x", "%APPDATA%\x", "Desktop/x"; the rest is relative to the project. */
export function resolvePath(input: string): string {
  let value = input.trim().replace(/^"(.*)"$/, '$1');
  value = value.replace(/%([^%]+)%/g, (all, name: string) => process.env[name] ?? all);
  if (value === '~' || /^~[\\/]/.test(value)) value = path.join(os.homedir(), value.slice(1));
  const alias = FOLDER_ALIAS.exec(value);
  if (alias) {
    value = knownFolder(alias[1].toLowerCase() as KnownFolder) + value.slice(alias[1].length);
  }
  if (/^[a-z]:$/i.test(value)) value += '\\';
  const resolved = path.resolve(/*turbopackIgnore: true*/ PROJECT_ROOT, value);
  // Network shares leak Windows credentials; "file.txt:stream" and device paths bypass name checks.
  if (/^\\\\/.test(resolved)) throw new Error('Network and device paths are not allowed.');
  if (resolved.slice(2).includes(':')) throw new Error('Invalid path.');
  return resolved;
}

/** Follows links, also when the last part of the path does not exist yet. */
async function realPath(target: string): Promise<string> {
  try {
    return await fs.realpath(target);
  } catch {
    const parent = path.dirname(target);
    return parent === target ? target : path.join(/*turbopackIgnore: true*/ await realPath(parent), path.basename(target));
  }
}

export function isInside(parent: string, child: string): boolean {
  const relative = path.relative(parent, child);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

const SECRET_NAME =
  /^(?:\.env.*|.*\.(?:pem|key|pfx|p12|kdbx|ppk)|id_(?:rsa|dsa|ecdsa|ed25519).*|\.git-credentials|\.netrc|\.credentials\.json|credentials|browser-token|login data.*|cookies.*|web data.*|local state|key4\.db|logins\.json|sam|ntuser\.dat.*)$/i;
const SECRET_FOLDER =
  /[\\/](?:\.ssh|\.gnupg|\.aws|\.azure|\.kube|Microsoft[\\/](?:Credentials|Protect|Vault)|Google[\\/]Chrome[\\/]User Data|Microsoft[\\/]Edge[\\/]User Data|Mozilla[\\/]Firefox[\\/]Profiles)(?=[\\/]|$)/i;

export function isSecretPath(target: string): boolean {
  // Windows ignores trailing dots and spaces: ".env." opens ".env"
  const name = path.basename(target).replace(/[. ]+$/, '');
  return SECRET_NAME.test(name) || SECRET_FOLDER.test(target);
}

/** Resolves a path and refuses passwords, keys and browser profiles. */
export async function safePath(input: string): Promise<string> {
  const target = resolvePath(input);
  const real = await realPath(target);
  if (/^\\\\/.test(real)) throw new Error('Network paths are not allowed.');
  if (isSecretPath(target) || isSecretPath(real)) {
    throw new Error('This path holds passwords or keys, so Jarvis is not allowed to touch it.');
  }
  return real;
}

const RUNNABLE = /\.(?:exe|com|bat|cmd|ps1|psm1|vbs|vbe|js[e]?|wsf|hta|scr|msi|lnk|url|reg|dll|cpl|jar|msc|scf)$/i;

export function isRunnableFile(target: string): boolean {
  return RUNNABLE.test(target.replace(/[. ]+$/, ''));
}

/** Windows itself, installed programs, autostart, and the files that enforce these rules. */
function isSensitive(target: string): boolean {
  if (isInside(PROJECT_ROOT, target)) {
    return /^(?:\.git|node_modules|scripts|package(?:-lock)?\.json|\.npmrc|next\.config\.ts|src[\\/]lib[\\/]jarvis|src[\\/]proxy\.ts|src[\\/]app[\\/]api)(?=[\\/]|$)/i.test(
      path.relative(PROJECT_ROOT, target)
    );
  }
  const system = [
    process.env.SystemRoot,
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
    process.env.ProgramData,
    process.env.APPDATA,
    process.env.LOCALAPPDATA,
  ];
  return system.some((folder) => folder && isInside(folder, target));
}

/** Must the user say yes before this file is written? `exists`: the file is already there. */
export function writeNeedsConfirmation(target: string, exists: boolean): boolean {
  if (isSensitive(target)) return true;
  if (isInside(PROJECT_ROOT, target)) return false;
  return exists || isRunnableFile(target);
}

/** Folders that must never be deleted or moved as a whole. */
export function isIrreplaceable(target: string): boolean {
  const roots = [
    PROJECT_ROOT,
    os.homedir(),
    process.env.SystemRoot,
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
    process.env.ProgramData,
    ...(['desktop', 'downloads', 'documents', 'pictures', 'music', 'videos'] as const).map(knownFolder),
  ];
  return (
    path.parse(target).root === target ||
    roots.some((root) => root && isInside(target, root)) ||
    [process.env.SystemRoot, process.env.ProgramFiles].some((root) => root && isInside(root, target))
  );
}
