import { parcelPartName } from '@/lib/parcels/designation';
import type { SearchResult } from '@/lib/search/client.types';

import { element } from './dom';

export function parcelSuggestions(
  field: HTMLInputElement,
  label: HTMLLabelElement,
  choose: (code: string) => void
) {
  const list = element('div', 'ui-floating-surface ownership-suggestions');
  list.id = `${field.id}-options`;
  list.hidden = true;
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-labelledby', label.id);
  field.setAttribute('role', 'combobox');
  field.setAttribute('aria-autocomplete', 'list');
  field.setAttribute('aria-controls', list.id);
  field.setAttribute('aria-expanded', 'false');

  let matches: readonly SearchResult[] = [];
  let active = -1;
  let dismissed = false;
  let fullCode = false;
  function highlight(index: number) {
    list.children[active]?.setAttribute('aria-selected', 'false');
    active = index;
    if (active < 0) {
      field.removeAttribute('aria-activedescendant');
      return;
    }
    const option = list.children[active];
    option.setAttribute('aria-selected', 'true');
    field.setAttribute('aria-activedescendant', option.id);
    option.scrollIntoView({ block: 'nearest' });
  }

  function close() {
    dismissed = true;
    highlight(-1);
    field.setAttribute('aria-expanded', 'false');
    list.hidden = true;
  }

  function open() {
    dismissed = false;
    if (!list.inert && list.hidden && list.childElementCount && document.activeElement === field) {
      list.hidden = false;
      list.scrollTop = 0;
      // Под полем с полным кодом уже могут быть флажки или повтор проверки.
      const { top, bottom } = field.getBoundingClientRect();
      const above =
        fullCode || (bottom + list.offsetHeight > window.innerHeight && top > list.offsetHeight);
      list.toggleAttribute('data-above', above);
      if (above) {
        list.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      }
      field.setAttribute('aria-expanded', 'true');
    }
  }

  // Сохраняем фокус в поле до click, иначе blur успеет закрыть список.
  list.addEventListener('mousedown', (event) => event.preventDefault());
  field.addEventListener('blur', close);
  field.addEventListener('focus', open);
  field.addEventListener('click', open);
  field.addEventListener('keydown', (event) => {
    if (event.isComposing) {
      return;
    }
    const { key } = event;
    if (key === 'Enter') {
      // Enter в поле не должен отправить соседние строки, пока поиск ещё идёт.
      event.preventDefault();
      if (active >= 0) {
        choose(matches[active].title);
      }
    } else if (key === 'Escape') {
      if (!list.hidden) {
        event.preventDefault();
      }
      close();
    } else if (
      !list.inert &&
      list.childElementCount &&
      (key === 'ArrowDown' || key === 'ArrowUp')
    ) {
      event.preventDefault();
      open();
      const last = list.childElementCount - 1;
      if (key === 'ArrowDown') {
        highlight(Math.min(last, active + 1));
      } else {
        highlight(active < 0 ? last : Math.max(0, active - 1));
      }
    }
  });

  return {
    list,
    pending() {
      // До ответа сохраняем список на экране, но не даём выбрать старый код.
      highlight(-1);
      dismissed = false;
      list.inert = true;
    },
    reset() {
      close();
      list.inert = false;
      dismissed = false;
      matches = [];
      list.replaceChildren();
    },
    update(results: readonly SearchResult[], full: boolean) {
      fullCode = full;
      const newQuery = list.inert;
      list.inert = false;
      if (
        !newQuery &&
        results.length === matches.length &&
        results.every((result, i) => result === matches[i])
      ) {
        return;
      }
      const highlighted = matches[active]?.title;
      highlight(-1);
      matches = results;
      list.replaceChildren();
      if (!matches.length) {
        list.hidden = true;
        field.setAttribute('aria-expanded', 'false');
        return;
      }
      if (newQuery) {
        list.scrollTop = 0;
      }
      for (const { title: code } of matches) {
        const option = element('div');
        const caption = parcelPartName(code).replace(/^Шелково /u, '');
        option.append(element('strong', 'ui-num', code), element('span', '', caption));
        option.id = `${list.id}-${code}`;
        option.setAttribute('role', 'option');
        option.setAttribute('aria-selected', 'false');
        option.addEventListener('click', () => choose(code));
        list.append(option);
      }
      if (!dismissed) {
        open();
        if (highlighted && !list.hidden) {
          highlight(matches.findIndex(({ title }) => title === highlighted));
        }
      }
    }
  };
}
