import { CATALOG } from '../shared/lists.js';

const DEFAULT_LISTS = CATALOG.filter((l) => l.default).map((l) => l.id);

const DEFAULTS = {
  enabled: true,
  enabledLists: DEFAULT_LISTS,
  knownLists: DEFAULT_LISTS, // listas padrão já oferecidas a este usuário
  customLists: [], // { id, name, url }
  userRules: '',
  allowlist: [],
  history: true, // registrar estatísticas de uso (ver history.js)
};

export const settings = structuredClone(DEFAULTS);
export const stats = { total: 0 };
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
  stats.total = stored.stats?.total ?? 0;
  allowed = new Set(settings.allowlist);
}

export async function saveSettings(patch) {
  Object.assign(settings, patch);
  allowed = new Set(settings.allowlist);
  await browser.storage.local.set({ settings });
}

let statsTimer;
export function countBlocked() {
  stats.total += 1;
  statsTimer ??= setTimeout(() => {
    statsTimer = undefined;
    browser.storage.local.set({ stats });
  }, 5000);
}
