import type { Window } from 'happy-dom';
import { z } from 'zod';

const graph = z.object({
  '@context': z.literal('https://schema.org'),
  '@graph': z.array(z.looseObject({ '@type': z.string(), '@context': z.never().optional() })).min(1)
});

export const readSchemaGraph = (document: Window['document']) => {
  const scripts = document.querySelectorAll('script[type="application/ld+json"]');
  if (scripts.length !== 1) {
    throw new Error(`Expected one JSON-LD script, got ${scripts.length}`);
  }
  return graph.parse(JSON.parse(scripts[0]!.textContent))['@graph'];
};
