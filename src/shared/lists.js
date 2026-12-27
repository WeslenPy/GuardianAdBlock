const UBO = 'https://ublockorigin.github.io/uAssetsCDN';
const ADG = 'https://filters.adtidy.org/extension/ublock/filters';

/**
 * Catálogo de listas. As marcadas com `default` são empacotadas no build, para
 * que a extensão bloqueie desde o primeiro segundo, mesmo sem rede. As `builtin`
 * ficam em src/lists/ e só mudam junto com a extensão.
 */
export const CATALOG = [
  { id: 'guardian', group: 'Anúncios', name: 'Guardian – Regras próprias', default: true, builtin: true },
  { id: 'easylist', group: 'Anúncios', name: 'EasyList', default: true, url: 'https://easylist.to/easylist/easylist.txt' },
  { id: 'ubo-filters', group: 'Anúncios', name: 'uBlock Origin – Filtros', default: true, url: `${UBO}/filters/filters.min.txt` },
  { id: 'ubo-quick', group: 'Anúncios', name: 'uBlock Origin – Correções rápidas', default: true, url: `${UBO}/filters/quick-fixes.min.txt` },
  { id: 'ubo-unbreak', group: 'Anúncios', name: 'uBlock Origin – Evitar quebras de sites', default: true, url: `${UBO}/filters/unbreak.min.txt` },
  { id: 'adg-pt', group: 'Anúncios', name: 'AdGuard – Português e espanhol', default: true, url: `${ADG}/9.txt` },
  { id: 'adg-base', group: 'Anúncios', name: 'AdGuard – Base (inclui EasyList)', url: `${ADG}/2.txt` },
  { id: 'peter-lowe', group: 'Anúncios', name: 'Peter Lowe – Servidores de anúncios', url: 'https://pgl.yoyo.org/adservers/serverlist.php?hostformat=adblockplus&showintro=1&mimetype=plaintext' },

  { id: 'easyprivacy', group: 'Privacidade', name: 'EasyPrivacy', default: true, url: 'https://easylist.to/easylist/easyprivacy.txt' },
  { id: 'ubo-privacy', group: 'Privacidade', name: 'uBlock Origin – Privacidade', default: true, url: `${UBO}/filters/privacy.min.txt` },
  { id: 'adg-url', group: 'Privacidade', name: 'AdGuard – Remover rastreamento de URLs', default: true, url: `${ADG}/17.txt` },
  { id: 'adg-tracking', group: 'Privacidade', name: 'AdGuard – Proteção contra rastreamento', url: `${ADG}/3.txt` },

  { id: 'ubo-badware', group: 'Segurança', name: 'uBlock Origin – Sites maliciosos', default: true, url: `${UBO}/filters/badware.min.txt` },

  { id: 'cookies', group: 'Incômodos', name: 'EasyList – Avisos de cookies', url: `${UBO}/thirdparties/easylist-cookies.txt` },
  { id: 'annoyances', group: 'Incômodos', name: 'EasyList – Incômodos gerais', url: `${UBO}/thirdparties/easylist-annoyances.txt` },
  { id: 'adg-popups', group: 'Incômodos', name: 'AdGuard – Janelas sobrepostas', url: `${ADG}/19.txt` },
  { id: 'adg-apps', group: 'Incômodos', name: 'AdGuard – Banners de aplicativo', url: `${ADG}/20.txt` },
  { id: 'social', group: 'Incômodos', name: 'EasyList – Botões de redes sociais', url: `${UBO}/thirdparties/easylist-social.txt` },
];
