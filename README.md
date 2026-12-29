# Guardian

Bloqueador de anúncios, rastreadores e sites maliciosos para Firefox 142 ou mais recente.

## Recursos

- Bloqueio de rede, inclusive WebSocket, com redirecionamento para substitutos inofensivos
- Ocultação de elementos, seletores procedurais (`:has-text` etc.), scriptlets e filtragem de HTML
- Fechamento de janelas de anúncio (`$popup`) e remoção de parâmetros de rastreamento em URLs
- Listas EasyList, uBlock Origin e AdGuard, com atualização diária e listas personalizadas
- Estatísticas locais dos últimos 30 dias: domínios bloqueados, sites usados e volume por período
- Seletor visual de elementos, no popup ou no menu de contexto
- Bloqueio ou liberação de uma URL específica
- Liberação por site, contador por aba, regras próprias, exportação e importação

## Usar

```sh
npm install
npm run build     # gera dist/ (--refresh baixa de novo as listas empacotadas)
npm start         # abre um Firefox limpo com a extensão
npm test          # teste ponta a ponta em Firefox headless
npm run lint
npm run package   # gera o .zip em artifacts/
```

Para carregar no seu Firefox: `about:debugging#/runtime/this-firefox`, "Carregar extensão
temporária" e escolha `dist/manifest.json` (não a pasta `src/`). Ela some ao fechar o navegador.

Para instalar de forma permanente, o Firefox exige assinatura da Mozilla. Envie o pacote em
<https://addons.mozilla.org/developers/> (há a opção "não listada", só para uso próprio).

## Estrutura

- `src/background/`: motor, rede, scriptlets, janelas e mensagens
- `src/content/`: ocultação de elementos e seletor visual
- `src/ui/`: popup, configurações e página de bloqueio
- `src/shared/lists.js`: catálogo de listas
- `src/lists/guardian.txt`: regras próprias, incluídas por padrão

## Limitações

- Algumas regras não são aceitas pelo motor, como as sintaxes próprias do AdGuard `#$#` e `#%#`.
  O catálogo usa as versões das listas AdGuard feitas para o uBlock Origin.
- Um vídeo incorporado do mesmo domínio pode receber scriptlets num site liberado, se os dois
  carregarem ao mesmo tempo em abas diferentes.

## Licença

GPL-3.0-or-later. O motor é o `@ghostery/adblocker` (MPL-2.0). Os scriptlets vêm do uBlock Origin
(GPL-3.0). Cada lista empacotada segue a licença do seu autor.
