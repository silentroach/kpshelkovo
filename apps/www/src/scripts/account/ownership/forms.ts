import { maxOwnershipItems, type OwnershipList } from '@shelkovo/api-contracts/ownership';
import { compareRuText, count } from '@shelkovo/format';

import { button, element, statusText } from './dom';
import { parcelRows } from './parcel';
import type { LookupParcel, Row, Selection, Submit, Target } from './view.types';

function settlementRow(
  index: number,
  settlements: OwnershipList['settlements'],
  statuses: ReadonlyMap<string, string>
): Row<string> {
  const row = element('div', 'ownership-row ownership-settlement');
  const wrapper = element('span', 'ui-select-wrap');
  const field = element('select', 'ui-select');
  field.id = `ownership-settlement-${index}`;
  field.setAttribute('aria-label', 'Посёлок');
  const placeholder = element('option', '', 'Не выбран');
  placeholder.value = '';
  field.append(placeholder);
  const options = settlements.map(({ id, name }) => {
    const status = statuses.get(id);
    const option = element('option', '', status ? `${name} · ${status}` : name);
    option.disabled = !!status;
    field.append(option);
    return { id, option };
  });
  wrapper.append(field);
  row.append(wrapper);
  return {
    element: row,
    field,
    selected() {
      const choice = settlements[field.selectedIndex - 1];
      return choice && !statuses.has(choice.id) ? [choice.id] : [];
    },
    sync(choices) {
      for (const { id, option } of options) {
        option.disabled = statuses.has(id) || (!option.selected && choices.has(id));
      }
    }
  };
}

function selectionForm<T extends Selection | string>(
  addText: string,
  maxRows: number,
  createRow: (id: number, refresh: () => void) => Row<T>,
  submit: (items: T[]) => void,
  signal: AbortSignal
) {
  const form = element('form');
  form.autocomplete = 'off';
  const fields = element('div', 'ownership-fields');
  const actions = element('div', 'ownership-actions');
  const add = button(`+ ${addText}`, 'ghost');
  const send = button('Отправить заявку', 'solid');
  send.type = 'submit';
  const error = element('p', 'ui-field-error');
  error.setAttribute('role', 'alert');
  actions.append(add, send);
  form.append(fields, error, actions);
  const rows: Row<T>[] = [];
  let sequence = 0;

  let selected = new Map<string, T>();
  function refresh() {
    const items = new Map<string, T>();
    for (const row of rows) {
      for (const item of row.selected()) {
        const key = typeof item === 'string' ? item : (item.cadastralNumber ?? item.code);
        // При повторном вводе через алиас сохраняем выбор за исходной строкой,
        // даже если она расположена ниже.
        if (!items.has(key) || selected.get(key) === item) {
          items.set(key, item);
        }
      }
    }
    selected = items;
    for (const row of rows) {
      row.sync?.(items);
    }
    const size = items.size;
    const exceeded = size > maxOwnershipItems;
    error.textContent = exceeded
      ? `За один раз можно отправить не больше ${maxOwnershipItems} заявок`
      : '';
    add.disabled = rows.length >= maxRows || size >= maxOwnershipItems;
    send.disabled = !size || exceeded || rows.some(({ field }) => !field.validity.valid);
    send.textContent =
      size > 1 ? `Отправить ${count(size, ['заявку', 'заявки', 'заявок'])}` : 'Отправить заявку';
  }

  function appendRow() {
    const row = createRow(++sequence, refresh);
    const remove = button('×', 'ghost');
    remove.title = 'Убрать строку';
    remove.setAttribute('aria-label', remove.title);
    remove.setAttribute('aria-describedby', row.field.id);
    remove.addEventListener('click', () => {
      const index = rows.indexOf(row);
      if (index < 0 || rows.length === 1) {
        return;
      }
      rows.splice(index, 1);
      row.dispose?.();
      row.element.remove();
      refresh();
      (rows[index] ?? rows[index - 1]).field.focus();
    });
    row.element.append(remove);
    rows.push(row);
    fields.append(row.element);
    refresh();
    return row;
  }

  appendRow();
  add.addEventListener('click', () => appendRow().field.focus(), { signal });
  form.addEventListener('change', refresh, { signal });
  form.addEventListener(
    'submit',
    (event) => {
      event.preventDefault();
      if (!send.disabled) {
        send.textContent = 'Отправляем…';
        submit(Array.from(selected.values()));
      }
    },
    { signal }
  );
  return form;
}

export function ownershipForms(
  data: OwnershipList,
  signal: AbortSignal,
  submit: Submit,
  lookup: LookupParcel,
  showSettlements: boolean
) {
  const statuses = new Map<string, string>();
  for (const request of data.requests) {
    const target: Target = request.target;
    if (target.code !== undefined) {
      if (!target.missing) {
        statuses.set(target.cadastralNumber ?? target.code, statusText[request.status]);
      }
    } else {
      statuses.set(target.settlementId, statusText[request.status]);
    }
  }

  const parcels = data.shelkovoEnabled
    ? selectionForm(
        'Добавить участок',
        maxOwnershipItems,
        parcelRows(data.exhaustedCodes, statuses, lookup, signal),
        (items) => submit({ parcels: items }),
        signal
      )
    : element('p', 'ui-muted', 'Сейчас нельзя подать заявку на участок в Шелково.');
  const sorted = data.settlements.toSorted((a, b) => compareRuText(a.name, b.name));
  const settlements = sorted.length
    ? selectionForm(
        'Добавить посёлок',
        sorted.filter(({ id }) => !statuses.has(id)).length,
        (index) => settlementRow(index, sorted, statuses),
        (items) => submit({ settlements: items }),
        signal
      )
    : element('p', 'ui-muted', 'Сейчас нет доступных посёлков.');

  const header = element('div', 'ownership-header');
  const title = element('h3', 'ui-card-title');
  title.tabIndex = -1;
  const link = element('a', 'ui-link');
  link.href = '#parcels';
  const hint = element('p', 'ui-muted', 'На каждый посёлок достаточно одной заявки.');
  function show(other: boolean) {
    parcels.hidden = other;
    settlements.hidden = !other;
    title.textContent = other ? 'Другие посёлки' : 'Шелково';
    link.textContent = other ? 'Я из Шелково' : 'Я из другого посёлка';
    hint.hidden = !other || !sorted.length;
  }
  show(showSettlements);
  link.addEventListener(
    'click',
    (event) => {
      event.preventDefault();
      show(!parcels.hidden);
      title.focus();
    },
    { signal }
  );
  header.append(title, link);
  const section = element('section', 'ownership-forms');
  section.append(header, hint, parcels, settlements);
  return section;
}
