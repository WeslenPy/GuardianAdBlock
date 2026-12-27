import { Request } from '@ghostery/adblocker';
import { filterRequestHTML } from '@ghostery/adblocker-webextension';
import { hostInList, hostOf } from '../shared/hosts.js';
import { engine } from './engine.js';
import { trackRequest } from './history.js';
import { matchPopup, openerHost, startPopups } from './popups.js';
import { ensureScriptlets, removeScriptlets } from './scriptlets.js';
import { allowed, countBlocked, settings } from './settings.js';
import { isPreloadRetry, recordBlocked, resetTab } from './tabs.js';

const URLS = ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'];
const COLLAPSIBLE = new Set(['image', 'imageset', 'sub_frame', 'object', 'media']);

/** Sites perigosos que o usuário decidiu abrir nesta sessão. */
export const proceedHosts = new Set();

export const isProtected = (host) => settings.enabled && !hostInList(host, allowed);

function topHost(details) {
  if (details.type === 'main_frame') return hostOf(details.url);
  const top = details.frameAncestors?.at(-1)?.url;
  return hostOf(top || details.documentUrl || details.originUrl || '');
}

const toRequest = (details) =>
  Request.fromRawDetails({
    _originalRequestDetails: details,
    requestId: details.requestId,
    tabId: details.tabId,
    type: details.type,
    url: details.url,
    sourceUrl: details.type === 'main_frame' ? details.url : details.documentUrl || details.originUrl,
  });

/** Página inteira só é bloqueada por regra de domínio (`||site^`) ou `$document`. */
const blocksDocument = (f) =>
  f.fromDocument() && (!f.fromImage() || (f.isHostnameAnchor() && f.isRightAnchor() && !f.getFilter()));

/**
 * URL sem os parâmetros de rastreamento, ou `null` se nada saiu. O motor compara
 * nomes por prefixo e às vezes devolve a mesma URL: redirecionar criaria um loop.
 */
function cleanUrl({ method, url }, rewrite) {
  if (!rewrite?.url || method !== 'GET') return null;
  const count = (u) => new URL(u).searchParams.size;
  return count(rewrite.url) < count(url) ? rewrite.url : null;
}

function record(details, filter) {
  if (isPreloadRetry(details)) return;
  countBlocked();
  trackRequest(details, hostOf(details.url), topHost(details), true);
  recordBlocked(details.tabId, hostOf(details.url), {
    time: Date.now(),
    url: details.url.slice(0, 500),
    type: details.type,
    rule: filter.toString(),
  });
}

/** Fecha a aba se for uma janela de anúncio aberta por um site protegido. */
function closePopup(tabId, url, incognito) {
  if (!isProtected(openerHost(tabId))) return false;
  const filter = matchPopup(tabId, url);
  if (!filter) return false;
  countBlocked();
  trackRequest({ incognito, type: 'popup' }, hostOf(url), openerHost(tabId), true);
  browser.tabs.remove(tabId).catch(() => {});
  return true;
}

function handleDocument(details, host, request) {
  if (proceedHosts.has(host)) return null;
  const { match, rewrite } = engine.match(request);
  // `match` traz só a primeira regra; a que vale para a página pode ser outra.
  const filter = match && [...engine.matchAll(request)].find((f) => !f.isException() && blocksDocument(f));
  if (filter) {
    record(details, filter);
    const query = new URLSearchParams({ url: details.url, rule: filter.toString() });
    browser.tabs
      .update(details.tabId, { url: browser.runtime.getURL(`ui/blocked.html?${query}`), loadReplace: true })
      .catch(() => {});
    return { cancel: true };
  }
  const redirectUrl = cleanUrl(details, rewrite);
  return redirectUrl ? { redirectUrl } : null;
}

function handle(details) {
  if (details.originUrl?.startsWith('moz-extension:')) return {};
  const host = hostOf(details.url);
  const isMain = details.type === 'main_frame';
  const isFrame = isMain || details.type === 'sub_frame';
  if (isMain) resetTab(details.tabId);
  if (!engine) return {};
  if (isMain && closePopup(details.tabId, details.url, details.incognito)) return { cancel: true };
  const top = topHost(details);
  if (!isProtected(top)) {
    trackRequest(details, host, top, false);
    return isFrame ? removeScriptlets(host).then(() => ({})) : {};
  }

  const request = toRequest(details);
  if (isMain) {
    const verdict = handleDocument(details, host, request);
    if (verdict) return verdict;
  } else {
    const { match, redirect, rewrite, filter } = engine.match(request);
    if (match) {
      record(details, filter);
      if (redirect) return { redirectUrl: redirect.dataUrl };
      if (COLLAPSIBLE.has(details.type) && details.tabId >= 0) {
        const frameId = details.type === 'sub_frame' ? details.parentFrameId : details.frameId;
        browser.tabs.sendMessage(details.tabId, { action: 'collapse', url: details.url }, { frameId }).catch(() => {});
      }
      return { cancel: true };
    }
    const redirectUrl = cleanUrl(details, rewrite);
    if (redirectUrl) return { redirectUrl };
  }
  trackRequest(details, host, top, false);
  // A navegação espera o registro dos scriptlets (Firefox aceita Promise aqui).
  return isFrame ? ensureScriptlets(host, details.url).then(() => ({})) : {};
}

function onHeadersReceived(details) {
  if (!engine || !isProtected(topHost(details))) return {};
  const request = toRequest(details);
  const htmlFilters = engine.getHtmlFilters(request);
  if (htmlFilters.length > 0) {
    filterRequestHTML((id) => browser.webRequest.filterResponseData(id), request, htmlFilters);
  }
  if (details.type !== 'main_frame' && details.type !== 'sub_frame') return {};
  const csp = engine.getCSPDirectives(request);
  if (!csp) return {};
  // Cabeçalho adicional: soma-se à CSP do site em vez de substituí-la.
  return { responseHeaders: [...details.responseHeaders, { name: 'content-security-policy', value: csp }] };
}

/** `ready` segura as primeiras requisições até o motor carregar. */
export function startNetwork(ready) {
  startPopups(closePopup);
  let loaded = false;
  ready.finally(() => (loaded = true));
  browser.webRequest.onBeforeRequest.addListener(
    (details) => {
      // Requisições da própria extensão não podem esperar por `ready` (deadlock).
      if (loaded || details.originUrl?.startsWith('moz-extension:')) return handle(details);
      return ready.then(() => handle(details));
    },
    { urls: URLS },
    ['blocking'],
  );
  browser.webRequest.onHeadersReceived.addListener(onHeadersReceived, { urls: URLS }, ['blocking', 'responseHeaders']);
}
