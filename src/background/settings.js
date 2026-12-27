import { CATALOG } from '../shared/lists.js';

const DEFAULT_LISTS = CATALOG.filter((l) => l.default).map((l) => l.id);

const DEFAULTS = {
  enabled: true,
  enabledLists: DEFAULT_LISTS,
  knownLists: DEFAULT_LISTS, // listas padrão já oferecidas a este usuário
  customLists: [], // { id, name, url }
  userRules: '',
  allowlist: [],
};

export const settings = structuredClone(DEFAULTS);
export const stats = { total: 0, days: {} };
export let allowed = new Set();

/**
 * Ativa listas padrão criadas depois que `saved` foi gravado, sem religar as que
 * o usuário desligou. Antes de `knownLists` existir, só faltava a `guardian`.
 */
export function withNewLists(saved) {
  const known = saved.knownLists ?? DEFAULT_LISTS.filter((id) => id !== 'guardian');
  const added = DEFAULT_LISTS.filter((id) => !known.includes(id) && !saved.enabledLists.includes(id));
  return { ...saved, enabledLists: [...saved.enabledLists, ...added], knownLists: DEFAULT_LISTS };
}

export async function loadSettings() {
  const stored = await browser.storage.local.get(['settings', 'stats']);
  if (stored.settings) Object.assign(settings, withNewLists(stored.settings));
  Object.assign(stats, stored.stats);
  allowed = new Set(settings.allowlist);
}

export async function saveSettings(patch) {
  Object.assign(settings, patch);
  allowed = new Set(settings.allowlist);
  await browser.storage.local.set({ settings });
}

let statsTimer;
export function countBlocked() {
  const now = new Date();
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  stats.total += 1;
  stats.days[day] = (stats.days[day] ?? 0) + 1;
  statsTimer ??= setTimeout(() => {
    statsTimer = undefined;
    for (const old of Object.keys(stats.days).sort().slice(0, -30)) delete stats.days[old];
    browser.storage.local.set({ stats });
  }, 5000);
}
