// O motor aplica `$removeparam` a qualquer requisição. No AdGuard, regra sem tipo
// vale só para páginas: em chamadas de API ela quebra URLs assinadas (ex.: TikTok).
const REMOVEPARAM = /^(?!!|@@)[^#]*\$(?:.*,)?removeparam(?:[=,]|$)/;
const TYPES =
  /[$,]~?(?:all|document|doc|subdocument|frame|xmlhttprequest|xhr|script|image|stylesheet|css|media|font|object|ping|websocket|other)(?=,|$)/;

export const limitRemoveParam = (text) =>
  text
    .split('\n')
    .map((raw) => {
      const line = raw.trimEnd();
      return REMOVEPARAM.test(line) && !TYPES.test(line) ? `${line},document,subdocument` : line;
    })
    .join('\n');
