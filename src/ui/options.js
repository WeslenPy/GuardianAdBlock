import { normalizeSite } from '../shared/hosts.js';
import { addUrlRules } from '../shared/url-rule.js';

const $ = (id) => document.getElementById(id);
const send = (action, data) => browser.runtime.sendMessage({ action, ...data });
const num = (n) => n.toLocaleString('pt-BR');

let state;
let statusTimer;

function show(text, error = false) {
  clearTimeout(statusTimer);
  $('status').textContent = text;
  $('status').classList.toggle('error', error);
  $('status').hidden = false;
  if (!error) statusTimer = setTimeout(() => ($('status').hidden = true), 5000);
}

/** Executa uma ação com o controle desativado, mostrando o erro se houver. */
async function run(control, task) {
  control.disabled = true;
  try {
    await task();
  } catch (e) {
    show(`Erro: ${e.message}`, true);
  } finally {
    control.disabled = false;
    await refresh();
  }
}

const describeErrors = (errors) =>
  Object.entries(errors)
    .map(([id, e]) => `${state.lists.find((l) => l.id === id)?.name ?? id}: ${e}`)
    .join('\n');

function listRow(list) {
  const row = document.createElement('div');
  row.className = 'list';
  const toggle = Object.assign(document.createElement('input'), {
    type: 'checkbox', className: 'switch', id: `list-${list.id}`, checked: list.enabled,
  });
  toggle.addEventListener('change', () => run(toggle, () => send('toggleList', { id: list.id, value: toggle.checked })));
  const label = Object.assign(document.createElement('label'), { htmlFor: toggle.id, textContent: list.name });
  const when = list.builtin ? 'Incluída na extensão' : list.updatedAt
    ? `Atualizada em ${new Date(list.updatedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}`
    : list.updatedAt === 0 ? 'Versão que veio com a extensão' : 'Ainda não baixada';
  label.append(Object.assign(document.createElement('small'), { textContent: when }));
  row.append(label);
  if (list.custom) {
    const remove = Object.assign(document.createElement('button'), { textContent: 'Remover' });
    remove.addEventListener('click', () => run(remove, () => send('removeList', { id: list.id })));
    row.append(remove);
  }
  row.append(toggle);
  return row;
}

async function refresh() {
  state = await send('options');
  $('filterCount').textContent = num(state.filterCount);
  $('lists').replaceChildren(
    ...[...Map.groupBy(state.lists, (l) => l.group)].flatMap(([name, lists]) => {
      const box = document.createElement('div');
      box.className = 'group';
      box.append(...lists.map(listRow));
      return [Object.assign(document.createElement('h2'), { textContent: name }), box];
    }),
  );
  const today = new Date().toLocaleDateString('sv-SE'); // AAAA-MM-DD
  $('total').textContent = num(state.stats.total);
  $('today').textContent = num(state.stats.days[today] ?? 0);
  $('version').textContent = `Versão ${state.version}`;
}

function fillEditors() {
  $('userRules').value = state.userRules;
  $('allowlist').value = state.allowlist.join('\n');
}

function showTab() {
  const links = [...document.querySelectorAll('nav a')];
  const current = links.find((a) => a.hash === location.hash) ?? links[0];
  for (const a of links) {
    const active = a === current;
    if (active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
    $(a.hash.slice(1)).hidden = !active;
  }
}

window.addEventListener('hashchange', showTab);

$('update').addEventListener('click', (e) =>
  run(e.target, async () => {
    show('Atualizando listas…');
    const errors = await send('updateLists');
    if (Object.keys(errors).length) show(`Algumas listas falharam:\n${describeErrors(errors)}`, true);
    else show('Listas atualizadas.');
  }),
);
$('addList').addEventListener('submit', (e) => {
  e.preventDefault();
  run(e.target.querySelector('button'), async () => {
    show('Baixando lista…');
    await send('addList', { url: $('listUrl').value });
    $('listUrl').value = '';
    show('Lista adicionada.');
  });
});
$('addUrl').addEventListener('submit', (e) => {
  e.preventDefault();
  run(e.target.querySelector('button'), async () => {
    const url = $('url').value;
    const action = $('urlAction').value;
    // O editor pode ter alterações não salvas: elas ficam lá, sem serem gravadas.
    const { userRules } = await send('options');
    await send('setUserRules', { value: addUrlRules(userRules, url, action) });
    $('userRules').value = addUrlRules($('userRules').value, url, action);
    $('url').value = '';
    show(action === 'allow' ? 'URL liberada.' : 'URL bloqueada.');
  });
});
$('saveRules').addEventListener('click', (e) =>
  run(e.target, async () => {
    const { valid, invalid } = await send('setUserRules', { value: $('userRules').value });
    if (invalid.length) show(`${num(valid)} regras salvas. Não reconhecidas:\n${invalid.slice(0, 10).join('\n')}`, true);
    else show(`${num(valid)} regras salvas.`);
  }),
);
$('saveAllow').addEventListener('click', (e) =>
  run(e.target, async () => {
    const lines = $('allowlist').value.split('\n').filter((l) => l.trim());
    const invalid = lines.filter((l) => !normalizeSite(l));
    if (invalid.length) throw new Error(`domínios inválidos: ${invalid.join(', ')}`);
    await send('setAllowlist', { value: lines });
    await refresh();
    fillEditors();
    show('Sites salvos.');
  }),
);
$('resetStats').addEventListener('click', (e) => run(e.target, () => send('resetStats')));
$('export').addEventListener('click', async () => {
  const data = JSON.stringify(await send('exportSettings'), null, 2);
  const href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  Object.assign(document.createElement('a'), { href, download: 'guardian-config.json' }).click();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
});
$('import').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', () =>
  run($('import'), async () => {
    const [file] = $('file').files;
    if (!file) return;
    const text = await file.text();
    $('file').value = '';
    const errors = await send('importSettings', { value: JSON.parse(text) });
    await refresh();
    fillEditors();
    if (Object.keys(errors).length) show(`Importado, mas algumas listas falharam:\n${describeErrors(errors)}`, true);
    else show('Configurações importadas.');
  }),
);

showTab();
refresh().then(fillEditors);
