import { Request } from '@ghostery/adblocker';
import { hostOf } from '../shared/hosts.js';
import { popupEngine } from './engine.js';

// Abas abertas por uma página, até a primeira carga terminar: tabId -> URL de origem.
const openers = new Map();

/** Regra `$popup` que casa com a navegação da aba, se houver. */
export function matchPopup(tabId, url) {
  const sourceUrl = openers.get(tabId);
  if (!sourceUrl || !popupEngine) return null;
  const { match, filter } = popupEngine.match(Request.fromRawDetails({ url, sourceUrl, type: 'sub_frame' }));
  return match ? filter : null;
}

export const openerHost = (tabId) => hostOf(openers.get(tabId) ?? '');

/** `check` reavalia a URL inicial, caso a requisição tenha chegado antes deste evento. */
export function startPopups(check) {
  browser.webNavigation.onCreatedNavigationTarget.addListener(async ({ sourceTabId, tabId, url }) => {
    const source = await browser.tabs.get(sourceTabId).catch(() => null);
    if (!hostOf(source?.url ?? '')) return;
    openers.set(tabId, source.url);
    check(tabId, url, source.incognito);
  });
  browser.webNavigation.onCompleted.addListener(({ tabId, frameId, url }) => {
    if (frameId === 0 && url !== 'about:blank') openers.delete(tabId);
  });
  browser.tabs.onRemoved.addListener((tabId) => openers.delete(tabId));
}
