/** The official "Playwright Extension" by Microsoft, which lets Jarvis control Chrome tabs. */
export const EXTENSION_ID = 'mmlmfjhmonkocbjadbfplnigmagldckm';
export const EXTENSION_STORE_URL = `https://chromewebstore.google.com/detail/playwright-extension/${EXTENSION_ID}`;

/** `unknown`: Jarvis runs on a hosted server, so the PC agent is needed (lib/device). */
export type ExtensionState = 'installed' | 'missing' | 'unknown';
