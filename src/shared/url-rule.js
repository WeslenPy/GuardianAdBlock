/**
 * Regras para bloquear ou liberar um endereço digitado pelo usuário.
 * Só o domínio: vale para o site todo. Com caminho: vale para aquele endereço,
 * em http e https, com ou sem parâmetros extras.
 */
export function urlRules(input, action) {
  const text = input.trim();
  let url;
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    throw new Error('endereço inválido');
  }
  if (!/^https?:$/.test(url.protocol) || !url.hostname) throw new Error('use um endereço http ou https');

  const path = (url.pathname + url.search).replace(/\/$/, '');
  const pattern = `||${url.host.replace(/^www\./, '')}${path}^`;
  if (action === 'allow') return [`@@${pattern}$all`];
  // O motor só bloqueia a abertura da página com `$document` quando há caminho.
  return path || url.port ? [`${pattern}$all`, `${pattern}$document`] : [pattern];
}

/** Acrescenta as regras ao texto, trocando as da ação oposta para o mesmo endereço. */
export function addUrlRules(text, input, action) {
  const rules = urlRules(input, action);
  const replaced = new Set([...rules, ...urlRules(input, action === 'allow' ? 'block' : 'allow')]);
  const kept = text.split('\n').filter((line) => !replaced.has(line.trim()));
  return `${[kept.join('\n').trimEnd(), ...rules].filter(Boolean).join('\n')}\n`;
}
