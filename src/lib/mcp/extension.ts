/** The official "Playwright Extension" by Microsoft, which lets Jarvis control Chrome tabs. */
export const EXTENSION_ID = 'mmlmfjhmonkocbjadbfplnigmagldckm';
export const EXTENSION_STORE_URL = `https://chromewebstore.google.com/detail/playwright-extension/${EXTENSION_ID}`;

/** `unknown`: Jarvis runs on another computer, and the extension does not show itself to websites. */
export type ExtensionState = 'installed' | 'missing' | 'unknown';
