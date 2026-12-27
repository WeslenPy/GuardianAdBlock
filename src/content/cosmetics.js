import { injectCosmetics } from '@ghostery/adblocker-webextension-cosmetics';

injectCosmetics(window, true, (update) =>
  browser.runtime.sendMessage({ action: 'cosmetics', ...update }).then(
    (res) => res ?? { active: false },
    () => ({ active: false }),
  ),
);

// Remove o espaço vazio deixado por imagens e iframes bloqueados.
const blocked = new Set();
let scheduled = false;

function collapse() {
  scheduled = false;
  for (const el of document.querySelectorAll('img, iframe, frame, embed, object, video')) {
    const url = el.currentSrc || el.src || el.data;
    if (url && blocked.has(url)) el.style.setProperty('display', 'none', 'important');
  }
}
function schedule() {
  if (scheduled || blocked.size === 0) return;
  scheduled = true;
  setTimeout(collapse, 50);
}

browser.runtime.onMessage.addListener((msg) => {
  if (msg.action !== 'collapse') return;
  blocked.add(msg.url);
  schedule();
});
document.addEventListener('DOMContentLoaded', schedule, { once: true });
