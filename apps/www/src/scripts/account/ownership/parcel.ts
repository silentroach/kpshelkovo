import { ownershipParcelQuerySchema } from '@shelkovo/api-contracts/ownership';
import { formatNumberUnitRu } from '@shelkovo/format';

import { searchParcelSuggestions } from '@/lib/search/client';
import type { SearchResult } from '@/lib/search/client.types';

import { element } from './dom';
import { parcelSuggestions } from './parcel-suggestions';
import type { LookupParcel, Parcel, Row, Selection } from './view.types';

const suggestionLimit = 8;
const notFound = 'Участок не найден. Проверьте номер на генплане.';

function chooseParts(
  parcel: Parcel,
  statuses: ReadonlyMap<string, string>,
  details: HTMLElement
): Pick<Row<Selection>, 'selected' | 'sync'> {
  const { code, parts } = parcel;
  if (!parts) {
    const status = statuses.get(code);
    if (status) {
      details.append(element('p', 'ui-muted', status));
      return { selected: () => [] };
    }
    const choice = { code, version: parcel.version };
    const duplicate = element('p', 'ui-muted', 'Выбран в другой строке');
    details.append(duplicate);
    return {
      selected: () => [choice],
      sync(choices) {
        duplicate.hidden = choices.get(code) === choice;
      }
    };
  }

  const group = element('fieldset');
  const legend = element('legend', 'ui-section-label');
  group.append(legend);
  const boxes = parts.map(({ cadastralNumber, areaM2 }) => {
    const box = element('input');
    box.type = 'checkbox';
    const label = element('label', 'ui-checkbox ui-num');
    label.append(box, element('span', '', cadastralNumber));
    if (areaM2) {
      label.append(element('span', 'ui-muted', formatNumberUnitRu(areaM2, 'м²')));
    }
    const note = element('span', 'ui-muted ownership-part-status');
    label.append(note);
    group.append(label);
    return { box, cadastralNumber, note };
  });
  details.append(group);
  return {
    selected: () =>
      boxes
        .filter(({ box }) => box.checked && !box.disabled)
        .map(({ cadastralNumber }) => ({ code, cadastralNumber })),
    sync(choices) {
      for (const { box, cadastralNumber, note } of boxes) {
        const taken = !box.checked && choices.has(cadastralNumber);
        const status = statuses.get(cadastralNumber) ?? (taken ? 'Выбран в другой строке' : '');
        box.disabled = !!status;
        note.hidden = !status;
        note.textContent = status;
      }
      legend.textContent = boxes.every(({ box }) => box.disabled)
        ? `Участки в ${code}`
        : `Отметьте свои участки в ${code}`;
    }
  };
}

export function parcelRows(
  exhaustedCodes: readonly string[],
  statuses: ReadonlyMap<string, string>,
  lookup: LookupParcel,
  signal: AbortSignal
) {
  const exhausted = new Set(exhaustedCodes);
  const parts = new Map<string, readonly string[]>();

  function available(code: string, selected: ReadonlyMap<string, Selection>) {
    if (exhausted.has(code) || selected.has(code)) {
      return false;
    }
    const numbers = parts.get(code);
    return !numbers || numbers.some((number) => !statuses.has(number) && !selected.has(number));
  }

  return (id: number, refresh: () => void): Row<Selection> =>
    parcelRow(id, signal, refresh, statuses, available, async (code, inputSignal) => {
      const parcel = await lookup(code, inputSignal);
      if (!inputSignal.aborted && parcel?.parts) {
        parts.set(
          parcel.code,
          parcel.parts.map((part) => part.cadastralNumber)
        );
      }
      return parcel;
    });
}

function parcelRow(
  id: number,
  signal: AbortSignal,
  refresh: () => void,
  statuses: ReadonlyMap<string, string>,
  available: (code: string, selected: ReadonlyMap<string, Selection>) => boolean,
  lookup: LookupParcel
): Row<Selection> {
  const row = element('div', 'ownership-row ownership-parcel');
  const field = element('input', 'ui-input');
  field.id = `ownership-parcel-${id}`;
  field.type = 'text';
  field.placeholder = 'V1 или SHF-V1';
  field.spellcheck = false;
  field.autocapitalize = 'characters';
  field.maxLength = 32;
  const label = element('label', 'ui-section-label', 'Номер участка на генплане');
  label.htmlFor = field.id;
  label.id = `${field.id}-label`;
  const message = element('p', 'ui-section-label');
  message.setAttribute('role', 'status');
  message.id = `${field.id}-status`;
  field.setAttribute('aria-describedby', message.id);
  const options = parcelSuggestions(field, label, (code) => {
    field.value = code;
    if (currentCode === code) {
      dispose();
      options.reset();
      results = [];
    } else {
      search(true);
    }
  });
  const searchBox = element('div', 'ownership-search');
  searchBox.append(field, options.list);
  const details = element('div');
  row.append(label, searchBox, message, details);

  let input: AbortController | undefined;
  let timer: number | undefined;
  let choice: ReturnType<typeof chooseParts> | undefined;
  let results: readonly SearchResult[] | undefined = [];
  let currentCode: string | undefined;
  let full = false;
  let requested = 0;

  function report(text: string, invalid = false) {
    message.textContent = text;
    field.setCustomValidity(invalid ? text : '');
    if (invalid) {
      field.setAttribute('aria-invalid', 'true');
    } else {
      field.removeAttribute('aria-invalid');
    }
    refresh();
  }

  async function checkCode(code: string, pending: AbortSignal) {
    let parcel;
    try {
      parcel = await lookup(code, pending);
    } catch {
      if (!pending.aborted) {
        const retry = element('button', 'ui-link ownership-retry');
        retry.type = 'button';
        const icon = element('span', '', '↻');
        icon.setAttribute('aria-hidden', 'true');
        retry.append(icon, element('span', '', 'Повторить'));
        retry.addEventListener('click', () => {
          field.focus();
          search(true);
        });
        report('Не удалось проверить код участка.', true);
        message.append(' ', retry);
      }
      return;
    }
    if (pending.aborted) {
      return;
    }
    if (!parcel) {
      report(notFound, true);
      return;
    }
    currentCode = parcel.code;
    choice = chooseParts(parcel, statuses, details);
    report('');
  }

  async function suggest(query: string, pending: AbortSignal, limit = suggestionLimit) {
    requested = limit;
    try {
      const found = await searchParcelSuggestions(query, limit);
      if (pending.aborted) {
        return;
      }
      results = found;
      if (full || found.length) {
        refresh();
      } else {
        report(notFound, true);
      }
    } catch {
      if (!pending.aborted && !results) {
        results = [];
        refresh();
      }
    }
  }

  function dispose() {
    input?.abort();
    window.clearTimeout(timer);
  }

  function search(chosen = false) {
    dispose();
    details.replaceChildren();
    choice = undefined;
    currentCode = undefined;
    const query = field.value.trim().toUpperCase();
    const cyrillic = /[А-ЯЁ]/u.test(query);
    if (chosen || cyrillic || query.length < 2) {
      results = [];
      options.reset();
    } else {
      results = undefined;
      options.pending();
    }
    if (cyrillic) {
      report('Введите буквы латиницей, например V1.', true);
      return;
    }
    if (query.length < 2) {
      report('');
      return;
    }
    input = new AbortController();
    const pending = AbortSignal.any([signal, input.signal]);
    full = ownershipParcelQuerySchema.safeParse({ code: query }).success;
    if (full) {
      field.removeAttribute('aria-invalid');
      message.textContent = 'Проверяем код…';
      field.setCustomValidity('Дождитесь проверки кода.');
      refresh();
      void checkCode(query, pending);
    } else {
      report('');
    }
    if (!chosen) {
      timer = window.setTimeout(() => {
        if (!pending.aborted) {
          void suggest(query, pending);
        }
      }, 150);
    }
  }

  field.addEventListener('input', () => search());
  return {
    element: row,
    field,
    selected: () => choice?.selected() ?? [],
    sync(choices) {
      choice?.sync?.(choices);
      if (!results) {
        return;
      }
      const selected = choice?.selected()[0];
      const selectedHere =
        selected &&
        (selected.cadastralNumber !== undefined || choices.get(selected.code) === selected);
      const visible = results
        .filter(({ title }) => available(title, choices) || (title === currentCode && selectedHere))
        .slice(0, suggestionLimit);
      options.update(visible, full);
      // Если первые совпадения заняты, ищем дальше. Сохраняем их на случай
      // снятия отметки или удаления соседней строки.
      if (
        input &&
        results.length &&
        results.length === requested &&
        visible.length < suggestionLimit
      ) {
        void suggest(
          field.value.trim().toUpperCase(),
          AbortSignal.any([signal, input.signal]),
          requested * 2
        );
      }
      if (results.length && !currentCode && field.validity.valid) {
        message.textContent = visible.length
          ? 'Выберите полный код из списка.'
          : 'Эти участки уже выбраны или есть в списке заявок.';
      }
    },
    dispose
  };
}
