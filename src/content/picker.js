// Seletor de elementos: injetado sob demanda no quadro principal.
(() => {
  if (window.__guardianPicker) return;
  window.__guardianPicker = true;

  const unique = (selector) => {
    try {
      return document.querySelectorAll(selector).length === 1;
    } catch {
      return false;
    }
  };
  // Nomes gerados (hashes) mudam a cada deploy do site; não servem para regra.
  const stable = (name) => !/\d{4,}|^[\w-]*(?=[\w-]*\d)(?=[\w-]*[A-Z])[\w-]{8,}$/.test(name);

  function part(el) {
    const tag = CSS.escape(el.localName);
    if (el.id && stable(el.id)) return `#${CSS.escape(el.id)}`;
    const classes = [...el.classList].filter(stable).slice(0, 3);
    return tag + classes.map((c) => `.${CSS.escape(c)}`).join('');
  }

  function selectorFor(el) {
    let selector = '';
    for (let node = el; node && node !== document.documentElement; node = node.parentElement) {
      let piece = part(node);
      if (unique(piece + selector)) return piece + selector;
      if (!piece.startsWith('#') && node.parentElement) {
        const same = [...node.parentElement.children].filter((c) => c.localName === node.localName);
        if (same.length > 1) piece += `:nth-of-type(${same.indexOf(node) + 1})`;
      }
      selector = piece + selector;
      if (unique(selector)) return selector;
      selector = ` > ${selector}`;
    }
    return selector.replace(/^ > /, '');
  }

  const host = document.createElement('div');
  host.style.cssText = 'all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;pointer-events:none!important';
  const root = host.attachShadow({ mode: 'closed' });

  const make = (tag, props = {}, ...children) => {
    const el = Object.assign(document.createElement(tag), props);
    el.append(...children);
    return el;
  };
  const style = make('style', {
    textContent: `
      .box { position: fixed; border: 2px solid #12805c; background: #12805c33; border-radius: 3px; display: none; }
      .panel { position: fixed; right: 16px; bottom: 16px; width: min(360px, calc(100vw - 32px)); box-sizing: border-box;
        padding: 14px; border-radius: 10px; background: #fff; color: #1b2126; font: 14px/1.4 system-ui, sans-serif;
        box-shadow: 0 6px 28px #0006; pointer-events: auto; }
      p { margin: 0 0 10px; }
      textarea { width: 100%; box-sizing: border-box; height: 58px; resize: vertical; font: 12px/1.4 ui-monospace, monospace;
        padding: 6px; border: 1px solid #aab2ba; border-radius: 6px; background: #fff; color: #1b2126; }
      .row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
      button { font: inherit; padding: 6px 12px; border-radius: 6px; border: 1px solid #aab2ba; background: #fff; color: #1b2126; cursor: pointer; }
      button:disabled { opacity: .5; cursor: default; }
      button.main { background: #12805c; border-color: #12805c; color: #fff; margin-left: auto; }
      :focus-visible { outline: 2px solid #12805c; outline-offset: 2px; }`,
  });
  const box = make('div', { className: 'box' });
  const hint = make('p', { textContent: 'Clique no elemento que deseja bloquear. Esc cancela.' });
  const input = make('textarea', { spellcheck: false, hidden: true });
  input.setAttribute('aria-label', 'Seletor CSS');
  const parent = make('button', { textContent: 'Ampliar seleção', disabled: true });
  const cancel = make('button', { textContent: 'Cancelar' });
  const block = make('button', { textContent: 'Bloquear', className: 'main', disabled: true });
  const panel = make('div', { className: 'panel' }, hint, input, make('div', { className: 'row' }, parent, cancel, block));
  root.append(style, box, panel);

  let current = null;
  let picked = false;

  function outline(el) {
    if (!el) return void (box.style.display = 'none');
    const r = el.getBoundingClientRect();
    Object.assign(box.style, { display: 'block', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  }
  function describe() {
    let n = 0;
    try {
      n = document.querySelectorAll(input.value).length;
    } catch { /* seletor inválido: n = 0 */ }
    hint.textContent = n === 0 ? 'Seletor não encontra nenhum elemento.' : n === 1 ? '1 elemento será bloqueado.' : `${n} elementos serão bloqueados.`;
    block.disabled = n === 0;
  }
  function select(el) {
    current = el;
    picked = true;
    outline(el);
    input.hidden = false;
    input.value = selectorFor(el);
    parent.disabled = !el.parentElement || el.parentElement === document.body || el === document.body;
    describe();
  }

  const inside = (e) => e.composedPath().includes(host);
  const at = (e) => {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    return el && el !== document.documentElement && el !== document.body && el !== host ? el : null;
  };
  const swallow = (e) => {
    if (inside(e)) return false;
    e.preventDefault();
    e.stopImmediatePropagation();
    return true;
  };
  const handlers = {
    mousemove: (e) => !picked && !inside(e) && outline(at(e)),
    click: (e) => {
      if (!swallow(e)) return;
      const el = at(e);
      if (el) select(el);
    },
    mousedown: swallow,
    mouseup: swallow,
    pointerdown: swallow,
    pointerup: swallow,
    keydown: (e) => e.key === 'Escape' && (swallow(e), close()),
    scroll: () => outline(current),
  };
  for (const [type, fn] of Object.entries(handlers)) window.addEventListener(type, fn, true);

  function close() {
    for (const [type, fn] of Object.entries(handlers)) window.removeEventListener(type, fn, true);
    host.remove();
    delete window.__guardianPicker;
  }

  input.addEventListener('input', describe);
  parent.addEventListener('click', () => select(current.parentElement));
  cancel.addEventListener('click', close);
  block.addEventListener('click', async () => {
    block.disabled = true;
    try {
      await browser.runtime.sendMessage({ action: 'addPickedRule', selector: input.value.trim() });
      close();
    } catch (e) {
      hint.textContent = `Não foi possível bloquear: ${e.message}`;
      block.disabled = false;
    }
  });
  document.documentElement.append(host);
})();
