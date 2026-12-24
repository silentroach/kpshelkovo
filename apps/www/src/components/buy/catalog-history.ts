import * as z from 'zod/mini';

import { handleLocalHistory } from '@/scripts/local-history';

const entry = z.object({
  chain: z.number(),
  screen: z.enum(['list', 'filters', 'detail', 'compare']),
  onlyFavorites: z.boolean(),
  nested: z.boolean(),
  code: z.optional(z.string()),
  index: z.optional(z.number()),
  top: z.optional(z.number()),
  scroll: z.optional(z.number())
});

export type CatalogEntry = z.output<typeof entry>;

export function catalogHistory(restore: (target: CatalogEntry) => void) {
  const chain = performance.now();
  const path = location.pathname;
  const current = () => {
    const { data } = z.safeParse(entry, history.state?.buy);
    if (data?.chain === chain && location.pathname === path) {
      return data;
    }
  };
  const replace = (state: CatalogEntry) =>
    history.replaceState({ ...history.state, buy: state }, '');

  function pop(event: PopStateEvent) {
    const target = current();
    if (!event.state || !target) {
      return;
    }
    // ClientRouter иначе размонтирует каталог даже при переходе внутри /buy/.
    event.stopImmediatePropagation();
    restore(target);
  }

  return {
    current,
    destroy: handleLocalHistory(pop),
    open(
      onlyFavorites: boolean,
      target: 'filters' | 'compare' | { readonly code: string; readonly index: number }
    ) {
      const detail = typeof target === 'string' ? undefined : target;
      const screen = typeof target === 'string' ? target : 'detail';
      const top = detail
        ? document.getElementById(`offer-${detail.code}`)?.getBoundingClientRect().top
        : undefined;
      const list = { chain, onlyFavorites, nested: current()?.nested ?? false, ...detail, top };
      replace({ ...list, screen: 'list' });
      history.pushState({ ...history.state, buy: { ...list, screen } }, '');
    },
    similar(scroll: number) {
      const detail = current();
      if (!detail) {
        return;
      }
      replace({ ...detail, scroll });
      history.pushState(
        { ...history.state, buy: { chain, screen: 'list', onlyFavorites: false, nested: true } },
        ''
      );
    }
  };
}
