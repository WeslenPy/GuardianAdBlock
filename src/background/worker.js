// Compila as listas fora da thread principal, para não travar a navegação.
import { FiltersEngine } from '@ghostery/adblocker';
import { splitPopupRules } from '../shared/popup-rules.js';
import { limitRemoveParam } from '../shared/removeparam-rules.js';
import { ENGINE_CONFIG } from './engine-config.js';

const countOf = (engine) => {
  const { networkFilters, cosmeticFilters } = engine.getFilters();
  return networkFilters.length + cosmeticFilters.length;
};

self.onmessage = ({ data: { texts, resources } }) => {
  const { main, popup } = splitPopupRules(limitRemoveParam(texts.join('\n')));
  const engine = FiltersEngine.parse(main, ENGINE_CONFIG);
  engine.updateResources(resources, String(resources.length));
  const popupEngine = FiltersEngine.parse(popup, { loadCosmeticFilters: false });
  const result = {
    bytes: engine.serialize(),
    popupBytes: popupEngine.serialize(),
    count: countOf(engine) + countOf(popupEngine),
  };
  self.postMessage(result, [result.bytes.buffer, result.popupBytes.buffer]);
};
