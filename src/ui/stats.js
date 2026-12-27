const $ = (id) => document.getElementById(id);
const num = (n) => n.toLocaleString('pt-BR');
const percent = (part, whole) =>
  (whole ? part / whole : 0).toLocaleString('pt-BR', { style: 'percent', maximumFractionDigits: 1 });
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

const HOUR = 60 * 60 * 1000;
const SHOW = 10;
const TYPES = {
  script: 'Scripts', image: 'Imagens', imageset: 'Imagens', sub_frame: 'Quadros (iframes)', main_frame: 'Páginas',
  xmlhttprequest: 'Chamadas de dados', beacon: 'Sinais de rastreamento', ping: 'Sinais de rastreamento',
  stylesheet: 'Folhas de estilo', font: 'Fontes', media: 'Áudio e vídeo', websocket: 'WebSocket', popup: 'Janelas de anúncio',
};

const expanded = new Set();
let slots = [];
let active = -1;
let last = '';

/** Início e rótulos de cada coluna: por hora em 24 h, por dia nos demais. */
function makeSlots(days) {
  const result = [];
  const now = new Date();
  if (days === 1) {
    const hour = Math.floor(now / HOUR) * HOUR;
    for (let i = 23; i >= 0; i--) {
      const d = new Date(hour - i * HOUR);
      const label = `${d.getHours()}h`;
      result.push({ start: d.getTime(), label, title: `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}, ${label}` });
    }
  } else {
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const label = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
      result.push({ start: d.getTime(), label, title: `${d.toLocaleDateString('pt-BR', { weekday: 'short' })} ${label}` });
    }
  }
  return result.map((s) => ({ ...s, allowed: 0, blocked: 0 }));
}

function axisMax(value) {
  if (value <= 4) return 4;
  const unit = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 4, 6, 8, 10].find((m) => m * unit >= value);
  return step * unit;
}

function drawChart() {
  const max = axisMax(Math.max(...slots.map((s) => s.allowed + s.blocked)));
  const ticks = [max, max / 2, 0].map((v) => el('span', { textContent: num(v) }));
  $('axis').replaceChildren(...ticks);
  const every = Math.ceil(slots.length / 8);
  $('columns').replaceChildren(
    ...slots.map((s, i) => {
      const bar = el('div', { className: 'bar-stack' });
      for (const kind of ['blocked', 'allowed']) {
        if (!s[kind]) continue;
        const part = el('i', { className: kind });
        part.style.height = `${(s[kind] / max) * 100}%`;
        bar.append(part);
      }
      const col = el('div', { className: 'col' }, bar);
      // Rótulos contados do fim, para o período atual sempre aparecer.
      if ((slots.length - 1 - i) % every === 0) col.append(el('span', { className: 'tick', textContent: s.label }));
      col.addEventListener('pointerenter', () => showTip(i));
      return col;
    }),
  );
  $('chartTable').replaceChildren(
    ...slots.map((s) => el('tr', {}, el('th', { scope: 'row', textContent: s.title }), ...[s.blocked, s.allowed].map((n) => el('td', { textContent: num(n) })))),
  );
}

function showTip(i) {
  active = i;
  const cols = [...$('columns').children];
  cols.forEach((c, n) => c.classList.toggle('active', n === i));
  const tip = $('tip');
  tip.hidden = i < 0;
  if (i < 0) return;
  const s = slots[i];
  const row = (kind, label) => el('div', { className: 'tip-row' }, el('i', { className: kind }), el('b', { textContent: num(s[kind]) }), ` ${label}`);
  tip.replaceChildren(el('div', { className: 'muted', textContent: s.title }), row('blocked', 'bloqueadas'), row('allowed', 'permitidas'));
  const plot = $('plot').getBoundingClientRect();
  const col = cols[i].getBoundingClientRect();
  const x = col.left + col.width / 2 - plot.left - tip.offsetWidth / 2;
  tip.style.left = `${Math.max(0, Math.min(x, plot.width - tip.offsetWidth))}px`;
}

/** Lista ordenada com barra proporcional. `rows`: { name, value, note }. */
function drawRank(id, rows, kind, empty) {
  const box = $(id);
  const max = Math.max(1, ...rows.map((r) => r.value));
  const visible = expanded.has(id) ? rows : rows.slice(0, SHOW);
  const items = visible.map(({ name, value, note }) => {
    const bar = el('i', { className: kind });
    bar.style.width = `${(value / max) * 100}%`;
    return el('li', {}, el('span', { className: 'name', textContent: name }), el('span', { className: 'value', textContent: num(value) }), el('span', { className: 'note', textContent: note }), el('div', { className: 'track' }, bar));
  });
  box.replaceChildren(rows.length ? el('ol', {}, ...items) : el('p', { className: 'muted', textContent: empty }));
  if (rows.length > SHOW) {
    const more = el('button', { textContent: expanded.has(id) ? 'Mostrar menos' : `Mostrar ${rows.length}` });
    more.addEventListener('click', () => {
      if (!expanded.delete(id)) expanded.add(id);
      drawRank(id, rows, kind, empty);
      box.querySelector('button').focus();
    });
    box.append(more);
  }
}

async function render() {
  const days = Number(document.querySelector('input[name=range]:checked').value);
  const next = makeSlots(days);
  const data = await browser.runtime.sendMessage({ action: 'history', since: next[0].start });
  // Sem novidade: não redesenha, para não atrapalhar quem está lendo ou navegando.
  const key = JSON.stringify([days, next[0].start, data]);
  if (key === last) return;
  last = key;

  for (const b of data.series) {
    const slot = next.findLast((s) => s.start <= b.time);
    slot.allowed += b.allowed;
    slot.blocked += b.blocked;
  }
  slots = next;
  const total = data.allowed + data.blocked;
  $('sRequests').textContent = num(total);
  $('sBlocked').textContent = num(data.blocked);
  $('sPercent').textContent = percent(data.blocked, total);
  $('sSites').textContent = num(data.siteCount);
  $('historyOff').hidden = data.enabled;
  $('history').checked = data.enabled;
  drawChart();
  showTip(active < slots.length ? active : -1);

  const share = (whole) => ([name, value]) => ({ name, value, note: percent(value, whole) });
  drawRank('topBlocked', data.blockedHosts.map(share(data.blocked)), 'blocked', 'Nenhum bloqueio neste período.');
  drawRank('topAllowed', data.allowedHosts.map(share(data.allowed)), 'allowed', 'Nenhuma requisição neste período.');
  drawRank(
    'topSites',
    data.sites.map((s) => ({ name: s.name, value: s.visits, note: `${num(s.blocked)} bloqueadas` })),
    'allowed',
    'Nenhum site visitado neste período.',
  );
  const types = new Map();
  for (const [type, n] of data.types) {
    const label = TYPES[type] ?? 'Outros';
    types.set(label, (types.get(label) ?? 0) + n);
  }
  drawRank('topTypes', [...types].sort((a, b) => b[1] - a[1]).map(share(data.blocked)), 'blocked', 'Nenhum bloqueio neste período.');
}

export function initStats(onError) {
  const section = $('estatisticas');
  const safeRender = () => render().catch(onError);
  const refresh = () => !section.hidden && !document.hidden && safeRender();

  $('ranges').addEventListener('change', () => {
    showTip(-1);
    safeRender();
  });
  $('plot').addEventListener('pointerleave', () => showTip(-1));
  $('plot').addEventListener('blur', () => showTip(-1));
  $('plot').addEventListener('focus', () => active < 0 && showTip(slots.length - 1));
  $('plot').addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    showTip(Math.max(0, Math.min(slots.length - 1, active + step)));
  });
  $('history').addEventListener('change', async (e) => {
    await browser.runtime.sendMessage({ action: 'setHistory', value: e.target.checked }).catch(onError);
    safeRender();
  });
  $('clearHistory').addEventListener('click', async () => {
    if (!confirm('Apagar todas as estatísticas? Não dá para desfazer.')) return;
    await browser.runtime.sendMessage({ action: 'clearHistory' }).catch(onError);
    safeRender();
  });
  document.addEventListener('visibilitychange', refresh);
  setInterval(refresh, 5000);
  return refresh;
}
