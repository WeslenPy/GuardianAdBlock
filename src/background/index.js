import { parseFilter } from '@ghostery/adblocker';
import { parse } from 'tldts-experimental';
import { CATALOG } from '../shared/lists.js';
import { hostInList, hostOf, normalizeSite, siteOf } from '../shared/hosts.js';
import { splitPopupRule } from '../shared/popup-rules.js';
import { describeLists, engine, filterCount, rebuild, removeList, updateLists } from './engine.js';
import { clearHistory, loadHistory, queryHistory, startVisits } from './history.js';
import { isProtected, proceedHosts, startNetwork } from './network.js';
import { clearScriptlets } from './scriptlets.js';
import { allowed, loadSettings, saveSettings, settings, stats, withNewLists } from './settings.js';
import { tabInfo } from './tabs.js';

const ready = loadSettings()
  // Sem estatísticas o bloqueio continua valendo.
  .then(() => loadHistory().catch((e) => console.warn('Guardian: estatísticas', e)))
  .then(rebuild)
  .then((errors) => {
    for (const [id, e] of Object.entries(errors)) console.warn(`Guardian: lista ${id}: ${e}`);
  })
  // Falha aqui não pode deixar o navegador sem rede: segue sem bloquear.
  .catch((e) => console.error('Guardian: falha ao iniciar', e));

startNetwork(ready);
startVisits(ready);

// ---------------------------------------------------------------- aparência

browser.browserAction.setBadgeBackgroundColor({ color: '#3d4650' });
browser.browserAction.setBadgeTextColor({ color: '#ffffff' });

function refreshIcon(tab) {
  const host = hostOf(tab.url ?? '');
  const on = host ? isProtected(host) : settings.enabled;
  browser.browserAction.setIcon({ tabId: tab.id, path: on ? 'icons/on.svg' : 'icons/off.svg' }).catch(() => {});
}
const refreshIcons = async () => (await browser.tabs.query({})).forEach(refreshIcon);
browser.tabs.onUpdated.addListener((_id, _change, tab) => refreshIcon(tab), { properties: ['url', 'status'] });
ready.then(refreshIcons);

// -------------------------------------------------------------- atualizações

browser.alarms.create('update', { delayInMinutes: 1, periodInMinutes: 60 });
browser.alarms.onAlarm.addListener(() => ready.then(() => updateLists()));

// ------------------------------------------------------------- menu e seletor

const openPicker = (tabId) => browser.tabs.executeScript(tabId, { file: 'picker.js' });

browser.menus.create({
  id: 'pick',
  title: 'Bloquear elemento…',
  contexts: ['page', 'image', 'link', 'frame', 'video', 'audio'],
  documentUrlPatterns: ['http://*/*', 'https://*/*'],
});
browser.menus.onClicked.addListener((_info, tab) => {
  openPicker(tab.id).catch((e) => console.warn('Guardian:', e));
});

// ----------------------------------------------------------------- cosmética

async function cosmetics(msg, sender) {
  await ready;
  const { tab, url, frameId } = sender;
  const inactive = { active: false, scripts: [], extended: [], styles: '' };
  const host = hostOf(url ?? '');
  const top = frameId === 0 ? host : hostOf(tab?.url ?? '');
  if (!engine || !tab || !host || !isProtected(top || host)) return inactive;

  const start = msg.lifecycle === 'start';
  const { active, styles, extended } = engine.getCosmeticsFilters({
    url,
    hostname: host,
    domain: parse(url).domain || '',
    ids: msg.ids,
    classes: msg.classes,
    hrefs: msg.hrefs,
    getBaseRules: start,
    getInjectionRules: false, // ver scriptlets.js
    getExtendedRules: start,
    getRulesFromHostname: start,
    getRulesFromDOM: !start,
  });
  if (active && styles) await insertCSS(tab.id, frameId, styles);
  return { active, extended, scripts: [], styles: '' };
}

const insertCSS = (tabId, frameId, code) =>
  browser.tabs
    .insertCSS(tabId, { code, frameId, cssOrigin: 'user', matchAboutBlank: true, runAt: 'document_start' })
    .catch(() => {}); // aba fechada ou navegou

// ----------------------------------------------------------------- mensagens

const countRules = (text) => {
  const invalid = [];
  let valid = 0;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('!') || line.startsWith('[')) continue;
    if (parseFilter(splitPopupRule(line)?.popup ?? line)) valid += 1;
    else invalid.push(line);
  }
  return { valid, invalid };
};

async function setAllowlist(list) {
  await saveSettings({ allowlist: [...new Set(list.map(normalizeSite).filter(Boolean))].sort() });
  refreshIcons();
}

async function setUserRules(userRules) {
  await saveSettings({ userRules });
  await rebuild();
}

async function toggleSite(host, on) {
  // Religar remove também um domínio pai que esteja liberado.
  const rest = settings.allowlist.filter((h) => !hostInList(host, new Set([h])));
  await setAllowlist(on ? rest : [...rest, siteOf(host)]);
}

/** Só páginas da própria extensão podem chamar estas ações. */
const PRIVILEGED = {
  async popup({ tabId, url }) {
    const host = hostOf(url ?? '');
    return {
      host,
      enabled: settings.enabled,
      siteEnabled: !hostInList(host, allowed),
      total: stats.total,
      ready: engine !== null,
      ...tabInfo(tabId),
    };
  },
  async setEnabled({ value }) {
    await saveSettings({ enabled: value });
    if (!value) clearScriptlets();
    refreshIcons();
  },
  toggleSite: ({ host, value }) => toggleSite(host, value),
  pick: ({ tabId }) => openPicker(tabId).then(() => {}),
  async options() {
    return {
      lists: await describeLists(),
      userRules: settings.userRules,
      allowlist: settings.allowlist,
      stats,
      filterCount,
      version: browser.runtime.getManifest().version,
    };
  },
  async toggleList({ id, value }) {
    const rest = settings.enabledLists.filter((x) => x !== id);
    await saveSettings({ enabledLists: value ? [...rest, id] : rest });
    const errors = await rebuild();
    if (value && errors[id]) {
      await saveSettings({ enabledLists: rest });
      throw new Error(errors[id]);
    }
  },
  async addList({ url }) {
    const parsed = new URL(url);
    if (!/^https?:$/.test(parsed.protocol)) throw new Error('use um endereço http ou https');
    if ([...CATALOG, ...settings.customLists].some((l) => l.url === parsed.href)) throw new Error('essa lista já existe');
    const id = `custom-${crypto.randomUUID()}`;
    const name = parsed.hostname + parsed.pathname;
    await saveSettings({ customLists: [...settings.customLists, { id, name, url: parsed.href }] });
    try {
      await PRIVILEGED.toggleList({ id, value: true });
    } catch (e) {
      await PRIVILEGED.removeList({ id });
      throw e;
    }
  },
  async removeList({ id }) {
    await saveSettings({
      customLists: settings.customLists.filter((l) => l.id !== id),
      enabledLists: settings.enabledLists.filter((x) => x !== id),
    });
    await removeList(id);
    await rebuild();
  },
  updateLists: () => updateLists(true),
  async setUserRules({ value }) {
    await setUserRules(value);
    return countRules(value);
  },
  setAllowlist: ({ value }) => setAllowlist(value),
  history: async ({ since }) => ({ enabled: settings.history, ...(await queryHistory(since)) }),
  setHistory: ({ value }) => saveSettings({ history: value }),
  async clearHistory() {
    await clearHistory();
    stats.total = 0;
    await browser.storage.local.set({ stats });
  },
  async exportSettings() {
    return settings;
  },
  async importSettings({ value }) {
    const strings = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string');
    if (!value || !strings(value.enabledLists) || !strings(value.allowlist) || typeof value.userRules !== 'string') {
      throw new Error('arquivo de configurações inválido');
    }
    const customLists = (Array.isArray(value.customLists) ? value.customLists : [])
      .filter((l) => typeof l?.name === 'string' && /^custom-[\w-]+$/.test(l.id) && hostOf(l.url))
      .map(({ id, name, url }) => ({ id, name, url }));
    const { enabledLists, knownLists } = withNewLists({
      enabledLists: value.enabledLists,
      knownLists: strings(value.knownLists) ? value.knownLists : undefined,
    });
    await saveSettings({
      enabled: value.enabled !== false,
      enabledLists,
      knownLists,
      userRules: value.userRules,
      customLists,
      history: value.history !== false,
    });
    await setAllowlist(value.allowlist);
    return rebuild();
  },
  async proceed({ url }) {
    const host = hostOf(url);
    if (host) proceedHosts.add(host);
  },
};

/** Regra vinda do seletor: roda em conteúdo web, então só aceita `host##seletor`. */
async function addPickedRule({ selector }, sender) {
  const host = siteOf(hostOf(sender.tab?.url ?? ''));
  const rule = `${host}##${selector}`;
  if (!host || typeof selector !== 'string' || /[\n\r{}]|\+js\(/.test(selector) || !parseFilter(rule)?.isCosmeticFilter()) {
    throw new Error('seletor inválido');
  }
  await insertCSS(sender.tab.id, sender.frameId, `${selector}{display:none!important}`);
  await saveSettings({ userRules: `${settings.userRules.trimEnd()}\n${rule}\n`.trimStart() });
  // O CSS acima já escondeu o elemento; a recompilação segue em segundo plano.
  rebuild().catch((e) => console.error('Guardian:', e));
}

browser.runtime.onMessage.addListener((msg, sender) => {
  if (msg.action === 'cosmetics') return cosmetics(msg, sender);
  if (msg.action === 'addPickedRule') return ready.then(() => addPickedRule(msg, sender));
  if (Object.hasOwn(PRIVILEGED, msg.action) && sender.url?.startsWith(browser.runtime.getURL(''))) {
    // O popup deve abrir mesmo durante a carga inicial.
    return msg.action === 'popup' ? PRIVILEGED.popup(msg) : ready.then(() => PRIVILEGED[msg.action](msg));
  }
  return undefined;
});
