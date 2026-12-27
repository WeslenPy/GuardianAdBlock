export const ENGINE_CONFIG = {
  enableHtmlFiltering: true,
  loadExtendedSelectors: true,
};

// Variáveis usadas pelas diretivas `!#if` das listas.
export const ENGINE_ENV = new Map([
  ['ext_ublock', true],
  ['env_firefox', true],
  ['cap_html_filtering', true],
  ['cap_user_stylesheet', true],
]);
