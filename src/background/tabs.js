// Contagem e registro de bloqueios por aba.
const tabs = new Map();
const MAX_LOG = 200;

export function resetTab(tabId) {
  tabs.set(tabId, { blocked: 0, hosts: new Map(), log: [], preloaded: new Map() });
}

/**
 * O Firefox pode pré-carregar um recurso, receber o bloqueio e pedi-lo de novo
 * logo em seguida. É o mesmo anúncio: só a primeira tentativa conta.
 */
export function isPreloadRetry({ tabId, frameId, type, url }) {
  const preloaded = tabs.get(tabId)?.preloaded;
  if (!preloaded || !['script', 'image', 'imageset', 'stylesheet', 'font'].includes(type)) return false;
  const key = `${frameId} ${type} ${url}`;
  const now = Date.now();
  if (now - preloaded.get(key) < 1000) return true;
  if (preloaded.size > 500) preloaded.clear();
  preloaded.set(key, now);
  return false;
}

export const tabInfo = (tabId) => {
  const t = tabs.get(tabId);
  return {
    blocked: t?.blocked ?? 0,
    hosts: [...(t?.hosts ?? [])].sort((a, b) => b[1] - a[1]),
    log: t?.log ?? [],
  };
};

const dirty = new Set();
let timer;
export function recordBlocked(tabId, host, entry) {
  if (tabId < 0) return;
  if (!tabs.has(tabId)) resetTab(tabId);
  const t = tabs.get(tabId);
  t.blocked += 1;
  t.hosts.set(host, (t.hosts.get(host) ?? 0) + 1);
  t.log.push(entry);
  if (t.log.length > MAX_LOG) t.log.shift();

  dirty.add(tabId);
  timer ??= setTimeout(() => {
    timer = undefined;
    for (const id of dirty) {
      const n = tabs.get(id)?.blocked;
      if (n) browser.browserAction.setBadgeText({ tabId: id, text: n > 999 ? '999+' : String(n) }).catch(() => {});
    }
    dirty.clear();
  }, 250);
}

browser.tabs.onRemoved.addListener((id) => tabs.delete(id));
