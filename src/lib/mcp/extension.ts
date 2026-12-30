/** The official "Playwright Extension" by Microsoft, which lets Jarvis control Chrome tabs. */
export const EXTENSION_ID = 'mmlmfjhmonkocbjadbfplnigmagldckm';
export const EXTENSION_STORE_URL = `https://chromewebstore.google.com/detail/playwright-extension/${EXTENSION_ID}`;

/** `unknown`: Jarvis runs on a hosted server, so the PC agent is needed (lib/device). */
export type ExtensionState = 'installed' | 'missing' | 'unknown';

/** Answer of GET /api/extension */
export type ExtensionAnswer = {
  state: ExtensionState;
  /** Chrome connects without the "Allow" page of the extension */
  browserToken: boolean;
  /** Set when the page was opened at the temporary address of one deployment */
  productionSite?: string;
};
