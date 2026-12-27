const $ = (id) => document.getElementById(id);
const send = (action, data) => browser.runtime.sendMessage({ action, ...data });
const num = (n) => n.toLocaleString('pt-BR');

let tab;
let host = '';

async function render() {
  const s = await send('popup', { tabId: tab.id, url: tab.url });
  host = s.host;
  $('enabled').checked = s.enabled;
  $('logo').src = s.enabled && s.siteEnabled ? '../icons/on.svg' : '../icons/off.svg';
  $('site').hidden = !host;
  $('nosite').hidden = !!host;
  $('host').textContent = host;
  $('siteEnabled').checked = s.enabled && s.siteEnabled;
  $('siteEnabled').disabled = !s.enabled;
  $('state').textContent = !s.enabled
    ? 'Proteção desligada em todos os sites'
    : !s.ready
      ? 'Carregando filtros…'
      : s.siteEnabled
        ? 'Protegido'
        : 'Anúncios permitidos neste site';
  $('count').hidden = !host;
  $('blocked').textContent = num(s.blocked);
  $('details').hidden = !host || s.hosts.length === 0;
  $('hosts').replaceChildren(
    ...s.hosts.map(([name, count]) => {
      const li = document.createElement('li');
      for (const text of [name, num(count)]) li.append(Object.assign(document.createElement('span'), { textContent: text }));
      return li;
    }),
  );
  $('total').textContent = `${num(s.total)} bloqueados desde a instalação`;
  $('pick').disabled = !host || !s.enabled || !s.siteEnabled;
}

async function change(action, data) {
  await send(action, data);
  if (host) await browser.tabs.reload(tab.id);
  await render();
}

$('enabled').addEventListener('change', (e) => change('setEnabled', { value: e.target.checked }));
$('siteEnabled').addEventListener('change', (e) => change('toggleSite', { host, value: e.target.checked }));
$('pick').addEventListener('click', async () => {
  await send('pick', { tabId: tab.id });
  window.close();
});
$('stats').addEventListener('click', async (e) => {
  e.preventDefault();
  await browser.tabs.create({ url: e.target.href });
  window.close();
});
$('options').addEventListener('click', async () => {
  await browser.runtime.openOptionsPage();
  window.close();
});

(async () => {
  [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  await render();
  setInterval(render, 1000);
})();
