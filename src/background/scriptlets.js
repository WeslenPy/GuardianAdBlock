import { parse } from 'tldts-experimental';
import { engine, onEngineChange } from './engine.js';

// Scriptlets são registrados por host antes do carregamento da página, no mundo
// MAIN. Assim rodam antes de qualquer script do site e não dependem da CSP dele.
const MAX_HOSTS = 300;
const registered = new Map(); // host -> Promise<RegisteredContentScript | null>

// `scriptletGlobals` precisa ser o mesmo para todos: é por ele que os scriptlets
// compartilham as funções nativas originais. Sem isso, cada um captura como
// "nativa" a versão já alterada pelo anterior e o custo por chamada dobra a cada
// scriptlet (o YouTube, com mais de 30, congela).
function bundle(scripts) {
  const parts = [...new Set(scripts)].map((s) => `(function(scriptletGlobals){try{${s}\n}catch(e){}})(shared);`);
  return `(function(){const shared={};\n${parts.join('\n')}\n})();`;
}

async function register(host, url) {
  const { scripts } = engine.getCosmeticsFilters({
    url,
    hostname: host,
    domain: parse(url).domain || '',
    getBaseRules: false,
    getInjectionRules: true,
    getExtendedRules: false,
    getRulesFromDOM: false,
    getRulesFromHostname: true,
  });
  if (scripts.length === 0) return null;
  try {
    return await browser.contentScripts.register({
      matches: [`*://${host}/*`],
      js: [{ code: bundle(scripts) }],
      runAt: 'document_start',
      allFrames: true,
      world: 'MAIN',
    });
  } catch (e) {
    console.warn('Guardian: falha ao registrar scriptlets de', host, e);
    return null;
  }
}

export async function removeScriptlets(host) {
  const pending = registered.get(host);
  registered.delete(host);
  (await pending)?.unregister();
}

export function ensureScriptlets(host, url) {
  let pending = registered.get(host);
  if (pending) {
    registered.delete(host); // reinsere no fim: ordem de uso recente
  } else {
    pending = register(host, url);
    if (registered.size >= MAX_HOSTS) removeScriptlets(registered.keys().next().value);
  }
  registered.set(host, pending);
  return pending;
}

export function clearScriptlets() {
  for (const host of [...registered.keys()]) removeScriptlets(host);
}

onEngineChange(clearScriptlets);
