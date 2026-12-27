import { hostOf, siteOf } from '../shared/hosts.js';
import * as db from './db.js';
import { settings } from './settings.js';

// Estatísticas somadas por hora e guardadas só neste navegador.
// Janelas privativas nunca entram aqui.
const HOUR = 60 * 60 * 1000;
const KEEP = 31 * 24 * HOUR;
const TOP = 100;

const emptyBucket = (time) => ({
  time,
  allowed: 0,
  blocked: 0,
  allowedHosts: new Map(),
  blockedHosts: new Map(),
  types: new Map(), // tipo -> requisições bloqueadas
  sites: new Map(), // site -> { visits, requests, blocked }
});
const currentHour = () => Math.floor(Date.now() / HOUR) * HOUR;

let bucket = emptyBucket(currentHour());
let timer;

const bump = (map, key, by = 1) => map.set(key, (map.get(key) ?? 0) + by);

function siteEntry(sites, site) {
  if (!sites.has(site)) sites.set(site, { visits: 0, requests: 0, blocked: 0 });
  return sites.get(site);
}

function flush() {
  clearTimeout(timer);
  timer = undefined;
  return db.put('history', bucket.time, bucket);
}

/** Balde da hora atual; ao virar a hora, grava o anterior e descarta os vencidos. */
function current() {
  const hour = currentHour();
  if (bucket.time !== hour) {
    flush().catch((e) => console.warn('Guardian: estatísticas', e));
    db.delBefore('history', hour - KEEP).catch(() => {});
    bucket = emptyBucket(hour);
  }
  timer ??= setTimeout(() => flush().catch((e) => console.warn('Guardian: estatísticas', e)), 5000);
  return bucket;
}

export async function loadHistory() {
  bucket = (await db.get('history', bucket.time)) ?? bucket;
  await db.delBefore('history', currentHour() - KEEP);
}

export function trackRequest({ incognito, type }, host, topHost, blocked) {
  if (!settings.history || incognito || !host) return;
  const b = current();
  b[blocked ? 'blocked' : 'allowed'] += 1;
  bump(blocked ? b.blockedHosts : b.allowedHosts, host);
  if (blocked) bump(b.types, type);
  if (topHost) {
    const site = siteEntry(b.sites, siteOf(topHost));
    site.requests += 1;
    if (blocked) site.blocked += 1;
  }
}

/** Uma visita é uma página que chegou a abrir; recarregar não conta. */
export function startVisits(ready) {
  browser.webNavigation.onCommitted.addListener(async ({ tabId, frameId, url, transitionType }) => {
    const host = hostOf(url);
    if (frameId !== 0 || !host || transitionType === 'reload') return;
    await ready;
    const tab = await browser.tabs.get(tabId).catch(() => null);
    if (tab && !tab.incognito && settings.history) siteEntry(current().sites, siteOf(host)).visits += 1;
  });
}

const top = (map) => [...map].sort((a, b) => b[1] - a[1]).slice(0, TOP);

export async function queryHistory(since) {
  await flush();
  const buckets = await db.getFrom('history', since);
  const sum = emptyBucket(since);
  for (const b of buckets) {
    sum.allowed += b.allowed;
    sum.blocked += b.blocked;
    for (const key of ['allowedHosts', 'blockedHosts', 'types']) {
      for (const [name, n] of b[key]) bump(sum[key], name, n);
    }
    for (const [name, s] of b.sites) {
      const site = siteEntry(sum.sites, name);
      for (const key of ['visits', 'requests', 'blocked']) site[key] += s[key];
    }
  }
  const visited = [...sum.sites].filter(([, s]) => s.visits > 0);
  return {
    series: buckets.map(({ time, allowed, blocked }) => ({ time, allowed, blocked })),
    allowed: sum.allowed,
    blocked: sum.blocked,
    blockedHosts: top(sum.blockedHosts),
    allowedHosts: top(sum.allowedHosts),
    types: top(sum.types),
    siteCount: visited.length,
    sites: visited
      .sort(([, a], [, b]) => b.visits - a.visits || b.requests - a.requests)
      .slice(0, TOP)
      .map(([name, s]) => ({ name, ...s })),
  };
}

export async function clearHistory() {
  bucket = emptyBucket(currentHour());
  await db.clear('history');
}
