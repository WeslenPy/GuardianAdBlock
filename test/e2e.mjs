// Teste ponta a ponta: carrega dist/ num Firefox headless e visita sites locais.
import assert from 'node:assert/strict';
import http from 'node:http';
import { Builder } from 'selenium-webdriver';
import firefox from 'selenium-webdriver/firefox.js';

const UUID = '6f0c1c1e-7a55-4c0e-9d1b-0a1b2c3d4e5f';
const EXT = `moz-extension://${UUID}`;
const HOSTS = ['site.test', 'livre.test', 'ads.test', 'mal.test', 'cdn.test', 'janela.test', 'www.youtube.com'];
const hits = [];

const PAGE = `<!doctype html><title>pagina</title>
<div class="anuncio-local">anuncio</div>
<div class="caixa"><span>Patrocinado</span></div>
<div class="caixa"><span>Normal</span></div>
<div id="alvo" style="width:200px;height:80px">escolha</div>
<script id="tirar-html" type="text/plain">SERVIDOR</script>
<img id="img" src="http://ads.test:PORT/banner.png">
<iframe id="quadro" src="http://ads.test:PORT/quadro.html"></iframe>
<script src="http://ads.test:PORT/ad.js"></script>
<script src="http://cdn.test:PORT/ok.js"></script>
<script src="/teste.js"></script>
<div class="snackbarViewModelEngagementBarWrapper">aviso</div>`;

const server = http.createServer((req, res) => {
  const { host } = req.headers;
  hits.push(`${host.split(':')[0]}${req.url}`);
  const send = (type, body, headers = {}) => res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store', ...headers }).end(body);
  if (req.url === '/ok.js') return send('text/javascript', 'window.cdnOk = true');
  if (req.url === '/ad.js') return send('text/javascript', 'window.adRan = true');
  if (req.url === '/teste.js') return send('text/javascript', 'window.lido = window.valorDaPagina; window.custo = 0; JSON.stringify({ toJSON() { window.custo += 1; return {}; } })');
  if (req.url === '/lista.txt') return send('text/plain', '! Title: x\n||cdn.test^\n');
  if (req.url === '/banner.png') return send('image/svg+xml', '<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"/>');
  // CSP sem unsafe-inline/eval: scriptlets precisam funcionar mesmo assim.
  send('text/html; charset=utf-8', PAGE.replaceAll('PORT', server.address().port), {
    'content-security-policy': "script-src 'self' http://ads.test:* http://cdn.test:*",
  });
});
await new Promise((r) => server.listen(0, r));
const { port } = server.address();
const at = (host, path = '/') => `http://${host}:${port}${path}`;

const options = new firefox.Options().addArguments('-headless');
options.setPreference('network.dns.localDomains', HOSTS.join(','));
options.setPreference('extensions.webextensions.uuids', JSON.stringify({ 'guardian@guardian.local': UUID }));
options.setPreference('dom.security.https_first', false);
options.setPreference('network.stricttransportsecurity.preloadlist', false); // youtube.com local em http
const driver = await new Builder()
  .forBrowser('firefox')
  .setFirefoxOptions(options)
  .setFirefoxService(new firefox.ServiceBuilder().addArguments('--allow-system-access'))
  .build();
await driver.manage().setTimeouts({ script: 30_000, pageLoad: 30_000 });

const js = (fn, ...args) => driver.executeScript(fn, ...args);
const wait = (fn, msg, ms = 6000) => driver.wait(fn, ms, msg);
const hidden = (sel) => js((s) => getComputedStyle(document.querySelector(s)).display === 'none', sel);
async function send(action, data = {}) {
  const res = await driver.executeAsyncScript(
    (msg, done) => browser.runtime.sendMessage(msg).then((value) => done({ value }), (e) => done({ error: e.message })),
    { action, ...data },
  );
  if (res.error) throw new Error(`${action}: ${res.error}`);
  return res.value;
}
// O WebDriver não navega para moz-extension:, então o próprio navegador abre a página.
async function openExt(path = 'ui/options.html') {
  const url = `${EXT}/${path}`;
  await driver.setContext(firefox.Context.CHROME);
  await js((u) => {
    gBrowser.selectedBrowser.fixupAndLoadURIString(u, { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
  }, url);
  await driver.setContext(firefox.Context.CONTENT);
  await wait(async () => (await driver.getCurrentUrl()) === url && (await js(() => document.readyState === 'complete')), `não abriu ${url}`);
}
async function visit(url) {
  hits.length = 0;
  await driver.get(url);
}

let failed = 0;
async function test(name, fn) {
  try {
    await fn();
    console.log(`ok    ${name}`);
  } catch (e) {
    failed += 1;
    console.log(`FALHA ${name}\n      ${e.message.split('\n').slice(0, 6).join('\n      ')}`);
  }
}

const RULES = `
||ads.test^
||mal.test^
site.test##.anuncio-local
site.test##.caixa:has-text(Patrocinado)
site.test##^script:has-text(SERVIDOR)
site.test##+js(set-constant, valorDaPagina, true)
||site.test^$removeparam=utm_source
||janela.test^$popup,third-party
${Array.from({ length: 10 }, (_, i) => `site.test##+js(trusted-edit-inbound-object, JSON.stringify, 0, [?.x${i}]+={"y":1})`).join('\n')}
`;

try {
  const t0 = Date.now();
  await driver.installAddon('dist', true);
  await openExt();

  await test('compila as listas empacotadas', async () => {
    const o = await send('options');
    console.log(`      ${o.filterCount} regras, pronto em ${Date.now() - t0} ms`);
    assert.ok(o.filterCount > 100_000);
  });
  await test('aceita regras do usuário', async () => {
    const t = Date.now();
    const r = await send('setUserRules', { value: RULES });
    console.log(`      recompilado em ${Date.now() - t} ms`);
    assert.deepEqual(r, { valid: 18, invalid: [] });
  });

  await visit(at('site.test'));
  await test('bloqueia requisições e preserva as legítimas', async () => {
    assert.deepEqual(hits.filter((h) => h.startsWith('ads.test')), []);
    assert.equal(await js(() => window.cdnOk), true);
  });
  await test('esconde elementos por CSS', () => wait(() => hidden('.anuncio-local'), 'visível'));
  await test('regra procedural :has-text', async () => {
    await wait(() => hidden('.caixa'), 'visível');
    assert.equal(await hidden('.caixa:nth-of-type(3)'), false);
  });
  await test('recolhe imagem e iframe bloqueados', () => wait(async () => (await hidden('#img')) && hidden('#quadro'), 'visíveis'));
  await test('scriptlet roda antes da página, sob CSP', async () => assert.equal(await js(() => window.lido), true));
  await test('custo dos scriptlets cresce de forma linear', async () => {
    const cost = await js(() => window.custo);
    assert.ok(cost > 1 && cost <= 20, `10 scriptlets geraram ${cost} chamadas`);
  });
  await test('filtragem de HTML', async () => assert.equal(await js(() => document.querySelector('#tirar-html')), null));
  await test('remove parâmetro de rastreamento', async () => {
    await visit(at('site.test', '/?a=1&utm_source=x'));
    assert.equal(await driver.getCurrentUrl(), at('site.test', '/?a=1'));
  });

  await test('parâmetro de nome parecido não gera loop', async () => {
    await visit(at('site.test', '/?utm_source_id=1&b=x%20y'));
    assert.equal(await driver.getCurrentUrl(), at('site.test', '/?utm_source_id=1&b=x%20y'));
  });
  await test('chamada de API mantém os parâmetros', async () => {
    await visit(at('site.test'));
    const url = await driver.executeAsyncScript((done) => {
      fetch('/ok.js?utm_source=x&a=1').then((r) => done(r.url), (e) => done(e.message));
    });
    assert.equal(url, at('site.test', '/ok.js?utm_source=x&a=1'));
  });

  await test('seletor de elementos cria regra', async () => {
    await visit(at('site.test'));
    const page = await driver.getWindowHandle();
    await driver.switchTo().newWindow('tab');
    await openExt();
    await driver.executeAsyncScript((url, done) => {
      browser.tabs.query({}).then((tabs) => browser.runtime.sendMessage({ action: 'pick', tabId: tabs.find((t) => t.url === url).id })).then(done, done);
    }, at('site.test'));
    const ext = await driver.getWindowHandle();
    await driver.switchTo().window(page);
    const target = await driver.findElement({ css: '#alvo' });
    await target.click();
    await driver.actions().sendKeys('\uE004').perform(); // foco entra no painel
    // Botões ficam em shadow root fechado: clica pela posição (canto inferior direito).
    const [w, h] = await js(() => [innerWidth, innerHeight]);
    await driver.actions().move({ x: w - 16 - 50, y: h - 16 - 30 }).click().perform();
    await wait(() => hidden('#alvo'), 'alvo continua visível');
    await driver.close();
    await driver.switchTo().window(ext);
    assert.match((await send('options')).userRules, /^site\.test###alvo$/m);
  });

  await test('fecha janela de anúncio e mantém as legítimas', async () => {
    await visit(at('site.test'));
    const page = await driver.getWindowHandle();
    const open = async (url) => {
      await js((u) => {
        document.body.innerHTML = '<button id="abrir">abrir</button>';
        document.querySelector('#abrir').onclick = () => void window.open(u);
      }, url);
      const before = (await driver.getAllWindowHandles()).length;
      await driver.findElement({ id: 'abrir' }).click();
      await driver.sleep(1500);
      return (await driver.getAllWindowHandles()).length - before;
    };
    assert.equal(await open(at('janela.test')), 0);
    assert.equal(hits.includes('janela.test/'), false);
    assert.equal(await open(at('livre.test')), 1);
    for (const h of await driver.getAllWindowHandles()) {
      if (h === page) continue;
      await driver.switchTo().window(h);
      await driver.close();
    }
    await driver.switchTo().window(page);
  });

  await test('bloqueia página inteira e permite prosseguir', async () => {
    await driver.get(at('mal.test')).catch(() => {});
    await wait(async () => (await driver.getCurrentUrl()).startsWith(`${EXT}/ui/blocked.html`), 'sem página de bloqueio');
    assert.equal(hits.includes('mal.test/'), false);
    await driver.findElement({ id: 'proceed' }).click();
    await wait(async () => (await driver.getCurrentUrl()) === at('mal.test'), 'não prosseguiu');
  });

  await test('abas das configurações', async () => {
    await openExt();
    for (const id of ['estatisticas', 'regras', 'permitidos', 'geral', 'filtros']) {
      await driver.findElement({ css: `nav a[href="#${id}"]` }).click();
      const state = () => js(() => [
        [...document.querySelectorAll('main > section')].filter((s) => !s.hidden).map((s) => s.id).join(),
        document.querySelector('nav a[aria-current=page]')?.hash,
      ]);
      await wait(async () => (await state()).join() === `${id},#${id}`, `aba ${id} não abriu`);
    }
    await wait(() => js(() => document.querySelectorAll('.list').length > 10), 'listas não aparecem');
  });
  await test('bloquear e liberar uma URL específica', async () => {
    const add = async (url, action, message) => {
      await openExt();
      await driver.findElement({ css: 'nav a[href="#regras"]' }).click();
      await driver.findElement({ id: 'url' }).sendKeys(url);
      await driver.findElement({ css: `#urlAction option[value=${action}]` }).click();
      await driver.findElement({ css: '#addUrl button' }).click();
      await wait(() => js((m) => document.querySelector('#status').textContent === m, message), `sem "${message}"`);
    };
    await add(at('livre.test', '/artigo?id=1'), 'block', 'URL bloqueada.');
    await driver.get(at('livre.test', '/artigo?id=1')).catch(() => {});
    await wait(async () => (await driver.getCurrentUrl()).startsWith(`${EXT}/ui/blocked.html`), 'página não bloqueada');
    for (const path of ['/artigo?id=12', '/outro']) {
      await visit(at('livre.test', path));
      assert.equal(await driver.getCurrentUrl(), at('livre.test', path));
    }
    await add(at('livre.test', '/artigo?id=1'), 'allow', 'URL liberada.');
    await visit(at('livre.test', '/artigo?id=1'));
    assert.equal(await driver.getCurrentUrl(), at('livre.test', '/artigo?id=1'));
    // Recurso dentro de uma página, e exceção a uma regra de domínio.
    await add(at('cdn.test', '/ok.js'), 'block', 'URL bloqueada.');
    await add(at('ads.test', '/ad.js'), 'allow', 'URL liberada.');
    await visit(at('site.test'));
    assert.equal(await js(() => window.cdnOk ?? null), null);
    assert.equal(await js(() => window.adRan), true);
    assert.equal(hits.includes('ads.test/banner.png'), false);
    await openExt();
    await send('setUserRules', { value: RULES });
  });

  await test('site permitido fica intacto', async () => {
    await openExt();
    await send('toggleSite', { host: 'livre.test', value: false });
    await visit(at('livre.test'));
    assert.equal(await js(() => window.adRan), true);
    assert.equal(await hidden('#img'), false);
  });
  await test('desligar e religar a proteção', async () => {
    await openExt();
    await send('setEnabled', { value: false });
    await visit(at('site.test'));
    assert.equal(await js(() => window.adRan), true);
    assert.equal(await js(() => window.lido ?? null), null);
    assert.equal(await hidden('.anuncio-local'), false);
    await openExt();
    await send('setEnabled', { value: true });
    await visit(at('site.test'));
    assert.equal(await js(() => window.adRan ?? null), null);
  });
  await test('lista personalizada: adicionar, usar, remover', async () => {
    await openExt();
    await send('addList', { url: at('cdn.test', '/lista.txt') });
    await visit(at('site.test'));
    assert.equal(await js(() => window.cdnOk ?? null), null);
    await openExt();
    const custom = (await send('options')).lists.find((l) => l.custom);
    await send('removeList', { id: custom.id });
    await assert.rejects(send('addList', { url: at('site.test') }), /não contém uma lista/);
    assert.equal((await send('options')).lists.some((l) => l.custom), false);
  });
  await test('atualiza listas pela rede', async () => assert.deepEqual(await send('updateLists'), {}));
  await test('exporta e importa configurações', async () => {
    const saved = await send('exportSettings');
    await send('setAllowlist', { value: [] });
    await send('importSettings', { value: saved });
    assert.deepEqual((await send('options')).allowlist, ['livre.test']);
    await assert.rejects(send('importSettings', { value: { a: 1 } }), /inválido/);
    await visit(at('site.test')); // motor veio do cache: continua bloqueando
    assert.equal(await js(() => window.adRan ?? null), null);
    assert.equal(await js(() => window.lido), true);
    await openExt();
  });
  await test('regra própria do YouTube vem ativa', async () => {
    const enabled = async () => (await send('options')).lists.find((l) => l.id === 'guardian').enabled;
    const sel = '.snackbarViewModelEngagementBarWrapper';
    const saved = await send('exportSettings');
    assert.equal(await enabled(), true);
    // Configuração antiga, de antes da lista existir: passa a tê-la.
    const { knownLists, ...old } = saved;
    await send('importSettings', { value: { ...old, enabledLists: old.enabledLists.filter((id) => id !== 'guardian') } });
    assert.equal(await enabled(), true);
    await visit(at('www.youtube.com'));
    await wait(() => hidden(sel), 'aviso visível');
    await visit(at('site.test'));
    assert.equal(await hidden(sel), false);
    // Desligada pelo usuário: continua desligada.
    await openExt();
    await send('toggleList', { id: 'guardian', value: false });
    await send('importSettings', { value: await send('exportSettings') });
    assert.equal(await enabled(), false);
    await send('toggleList', { id: 'guardian', value: true });
  });
  await test('estatísticas', async () => {
    const rank = (id) => js((i) => [...document.querySelectorAll(`#${i} li`)].map((li) => [li.querySelector('.name').textContent, li.querySelector('.value').textContent]), id);
    const value = (id) => js((i) => Number(document.getElementById(i).textContent), id);
    await send('clearHistory');
    await visit(at('site.test'));
    await driver.navigate().refresh(); // recarregar não é outra visita
    await visit(at('livre.test'));
    await visit(at('site.test', '/b'));
    await openExt('ui/options.html#estatisticas');
    await wait(async () => (await rank('topSites')).length === 2, 'sites não aparecem');
    assert.deepEqual(await rank('topSites'), [['site.test', '2'], ['livre.test', '1']]);
    // 3 cargas de site.test com imagem, iframe e script de ads.test bloqueados.
    assert.deepEqual(await rank('topBlocked'), [['ads.test', '9']]);
    assert.deepEqual((await rank('topTypes')).map((r) => r[1]), ['3', '3', '3']);
    assert.equal(await value('sBlocked'), 9);
    assert.equal(await value('sSites'), 2);
    const h = await send('history', { since: 0 });
    assert.equal(h.allowed + h.blocked, await value('sRequests'));
    assert.equal(h.series.reduce((n, s) => n + s.blocked, 0), 9);
    assert.ok(h.allowedHosts.some(([name]) => name === 'ads.test')); // liberado em livre.test
    for (const days of [7, 30]) {
      await driver.findElement({ css: `#ranges label:has([value="${days}"])` }).click();
      await wait(() => js((n) => document.querySelectorAll('#columns .col').length === n, days), `período de ${days} dias`);
      assert.equal(await value('sBlocked'), 9);
    }
    await send('setHistory', { value: false });
    await visit(at('site.test'));
    await openExt();
    assert.equal((await send('history', { since: 0 })).blocked, 9);
    await send('setHistory', { value: true });
    await send('clearHistory');
    assert.equal((await send('history', { since: 0 })).allowed, 0);
    await visit(at('site.test'));
    await openExt();
  });
  await test('contabiliza bloqueios', async () => assert.ok((await send('options')).stats.total >= 3));

  if (process.env.SHOTS) {
    const { writeFile } = await import('node:fs/promises');
    for (const p of ['options.html', 'options.html#regras', 'popup.html', 'blocked.html?url=http://mal.test/&rule=||mal.test^']) {
      await driver.get('about:blank');
      await openExt(`ui/${p}`);
      await driver.sleep(600);
      await writeFile(`${process.env.SHOTS}/${p.replace(/\W+/g, '_').slice(0, 24)}.png`, await driver.takeScreenshot(), 'base64');
    }
  }
} finally {
  await driver.quit();
  server.close();
}
console.log(failed ? `\n${failed} falha(s)` : '\ntudo passou');
process.exitCode = failed ? 1 : 0;
