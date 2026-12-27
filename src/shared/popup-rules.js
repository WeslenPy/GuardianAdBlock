// O motor não conhece `$popup`. Essas regras vão para um segundo motor, reescritas
// como `$subdocument` (a janela aberta é avaliada como se fosse um quadro da página).
const POPUP = /^([^#]*\$(?:.*,)?)popup((?:,.*)?)$/;
const OTHER_TYPES = /[$,](?:all|document|doc|script|image|subdocument|frame|xmlhttprequest|xhr|media|object|other|websocket)(?=,|$)/;

export function splitPopupRule(line) {
  const m = POPUP.exec(line);
  if (!m) return null;
  const popup = `${m[1]}subdocument${m[2]}`;
  // Regra mista (ex.: `$document,popup`): o resto continua no motor principal.
  const rest = (m[1] + m[2].slice(1)).replace(/,$/, '');
  return { popup, main: OTHER_TYPES.test(rest) ? rest : null };
}

export function splitPopupRules(text) {
  const main = [];
  const popup = [];
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd();
    const split = line.includes('popup') ? splitPopupRule(line) : null;
    if (split) {
      popup.push(split.popup);
      if (split.main) main.push(split.main);
    } else {
      main.push(line);
      if (line.startsWith('!#')) popup.push(line); // mantém blocos !#if
    }
  }
  return { main: main.join('\n'), popup: popup.join('\n') };
}
