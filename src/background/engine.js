import { FiltersEngine } from '@ghostery/adblocker';
import { CATALOG } from '../shared/lists.js';
import * as db from './db.js';
import { ENGINE_ENV } from './engine-config.js';
import { settings } from './settings.js';

const UPDATE_INTERVAL = 24 * 60 * 60 * 1000;
const MAX_LIST_SIZE = 40 * 1024 * 1024;

/** Motor em uso. Fica `null` só até a primeira carga. */
export let engine = null;
/** Só as regras `$popup`; ver shared/popup-rules.js. */
export let popupEngine = null;
export let filterCount = 0;

const listeners = new Set();
export const onEngineChange = (fn) => listeners.add(fn);

const allLists = () => [...CATALOG, ...settings.customLists];
const activeLists = () => allLists().filter((l) => settings.enabledLists.includes(l.id));

const readBundled = async (path) => {
  const res = await fetch(browser.runtime.getURL(path));
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.text();
};

async function download(list) {
  const res = await fetch(list.url, { cache: 'no-cache', credentials: 'omit', signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  if (!text.trim() || /^\s*<(!doctype|html)/i.test(text)) throw new Error('o endereço não contém uma lista de filtros');
  if (text.length > MAX_LIST_SIZE) throw new Error('lista grande demais');
  await db.put('lists', list.id, { text, updatedAt: Date.now() });
}

/** Garante que a lista exista localmente: IndexedDB, cópia empacotada ou rede. */
async function loadList(list) {
  // Não tem data: o próprio texto identifica a versão no cache do motor.
  if (list.builtin) {
    const text = await readBundled(`assets/${list.id}.txt`);
    return { text, updatedAt: text };
  }
  let entry = await db.get('lists', list.id);
  if (!entry && list.default) {
    entry = { text: await readBundled(`assets/${list.id}.txt`), updatedAt: 0 };
    await db.put('lists', list.id, entry);
  }
  if (!entry) {
    await download(list);
    entry = await db.get('lists', list.id);
  }
  return entry;
}

function compile(texts, resources) {
  return new Promise((resolve, reject) => {
    const worker = new Worker('worker.js');
    worker.onmessage = ({ data }) => {
      worker.terminate();
      resolve(data);
    };
    worker.onerror = (e) => {
      worker.terminate();
      reject(new Error(e.message));
    };
    worker.postMessage({ texts, resources });
  });
}

function activate({ bytes, popupBytes, count }) {
  const next = FiltersEngine.deserialize(bytes);
  const nextPopup = FiltersEngine.deserialize(popupBytes);
  next.updateEnv(ENGINE_ENV);
  nextPopup.updateEnv(ENGINE_ENV);
  engine = next;
  popupEngine = nextPopup;
  filterCount = count;
  for (const fn of listeners) fn();
}

async function build() {
  const errors = {};
  const entries = [];
  await Promise.all(
    activeLists().map(async (list, i) => {
      try {
        entries[i] = { id: list.id, ...(await loadList(list)) };
      } catch (e) {
        errors[list.id] = e.message;
      }
    }),
  );
  const loaded = entries.filter(Boolean);
  const key = JSON.stringify([
    browser.runtime.getManifest().version,
    loaded.map((e) => [e.id, e.updatedAt]),
    settings.userRules,
  ]);

  const cached = await db.get('engine', 'current');
  if (cached?.key === key) {
    try {
      activate(cached);
      return errors;
    } catch (e) {
      console.warn('Guardian: cache do motor inválido, recompilando', e);
    }
  }
  const texts = [...loaded.map((e) => e.text), settings.userRules];
  const compiled = await compile(texts, await readBundled('assets/resources.json'));
  activate(compiled);
  await db.put('engine', 'current', { key, ...compiled });
  return errors;
}

// Reconstruções são serializadas; pedidos feitos enquanto uma espera se juntam a ela.
let running = Promise.resolve();
let queued = null;
export function rebuild() {
  queued ??= running = running
    .catch(() => {})
    .then(() => {
      queued = null;
      return build();
    });
  return queued ?? running;
}

let updating = null;
/** Baixa listas vencidas (ou todas, com `force`). Devolve erros por id. */
export function updateLists(force = false) {
  updating ??= (async () => {
    const errors = {};
    let changed = false;
    await Promise.all(
      activeLists().filter((l) => !l.builtin).map(async (list) => {
        try {
          const entry = await db.get('lists', list.id);
          if (!force && entry && Date.now() - entry.updatedAt < UPDATE_INTERVAL) return;
          await download(list);
          changed = true;
        } catch (e) {
          errors[list.id] = e.message;
        }
      }),
    );
    if (changed) await rebuild();
    return errors;
  })().finally(() => (updating = null));
  return updating;
}

export const removeList = (id) => db.del('lists', id);

export async function describeLists() {
  return Promise.all(
    allLists().map(async ({ id, name, url, builtin = false, group = 'Personalizadas' }) => ({
      id,
      name,
      url,
      group,
      builtin,
      custom: group === 'Personalizadas',
      enabled: settings.enabledLists.includes(id),
      updatedAt: (await db.get('lists', id))?.updatedAt ?? null,
    })),
  );
}
