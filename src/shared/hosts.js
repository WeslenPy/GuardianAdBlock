export function hostOf(url) {
  try {
    const u = new URL(url);
    return /^(https?|wss?):$/.test(u.protocol) ? u.hostname.replace(/\.$/, '') : '';
  } catch {
    return '';
  }
}

export const siteOf = (host) => host.replace(/^www\./, '');

/** Aceita domínio ou URL digitados pelo usuário; devolve '' se inválido. */
export function normalizeSite(input) {
  const text = input.trim();
  return text ? siteOf(hostOf(/^https?:\/\//i.test(text) ? text : `https://${text}`)) : '';
}

/** `list` contém o próprio host ou algum domínio pai dele? */
export function hostInList(host, list) {
  for (let h = host; h; ) {
    if (list.has(h)) return true;
    const dot = h.indexOf('.');
    if (dot === -1) return false;
    h = h.slice(dot + 1);
  }
  return false;
}
