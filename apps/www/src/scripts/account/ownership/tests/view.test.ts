// @vitest-environment happy-dom

import {
  maxOwnershipItems,
  type OwnershipList,
  type OwnershipRequest
} from '@shelkovo/api-contracts/ownership';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { searchParcelSuggestions } from '@/lib/search/client';
import type { SearchResult } from '@/lib/search/client.types';

import { renderOwnership, type OwnershipFeedback } from '../view';
import type { LookupParcel, Parcel } from '../view.types';

vi.mock('@/lib/search/client', () => ({ searchParcelSuggestions: vi.fn() }));

const search = vi.mocked(searchParcelSuggestions);

const version = '0123456789abcdef';
const south = '019b6015-79e9-7392-9047-632daeb26ae0';
const north = '019b6015-79e9-7707-bbdf-21dab98ca878';
const occupied = '50:33:1234567:123';
const free = '50:33:1234567:456';
const forestV1: Parcel = {
  code: 'SHF-V1',
  aliases: ['SHF-V2', 'SHF-V19'],
  parts: [{ cadastralNumber: occupied, areaM2: 850 }, { cadastralNumber: free }]
};
const riverV1: Parcel = { code: 'SHR-V1', aliases: [], version };
const riverL43: Parcel = { code: 'SHR-L43', aliases: ['SHR-L44'], version };
const parcels: Readonly<Record<string, Parcel | undefined>> = {
  'SHF-V1': forestV1,
  'SHF-V2': forestV1,
  'SHR-V1': riverV1,
  'SHR-V19': { code: 'SHR-V19', aliases: [], version },
  'SHR-L43': riverL43,
  'SHR-L44': riverL43
};
const data: OwnershipList = {
  shelkovoEnabled: true,
  exhaustedCodes: [],
  settlements: [
    { id: south, name: 'Южный' },
    { id: north, name: 'Северный' }
  ],
  requests: []
};

const suggestion = (title: string, matchContext = 'Шелково Ривер'): SearchResult => ({
  title,
  matchContext,
  url: `/map/?p=${title}`,
  section: { id: 'parcels', label: 'Участки' },
  subResults: []
});
const v1 = [suggestion('SHF-V1', 'Шелково Форест'), suggestion('SHR-V1')];

function render(overrides?: Partial<OwnershipList>, feedback?: OwnershipFeedback) {
  const controller = new AbortController();
  const root = document.createElement('div');
  document.body.append(root);
  const submit = vi.fn();
  const close = vi.fn();
  const lookup = vi.fn<LookupParcel>(async (code) => parcels[code]);
  renderOwnership(
    root,
    { ...data, ...overrides },
    controller.signal,
    submit,
    close,
    lookup,
    feedback
  );
  return { root, controller, submit, close, lookup };
}

const activeForm = () => document.querySelector<HTMLFormElement>('form:not([hidden])')!;
const send = () => activeForm().querySelector<HTMLButtonElement>('button[type=submit]')!;
const inputs = () => activeForm().querySelectorAll<HTMLInputElement>('input[role=combobox]');
const checks = () => activeForm().querySelectorAll<HTMLInputElement>('input[type=checkbox]');
const suggestions = () =>
  activeForm().querySelectorAll<HTMLElement>('[role=listbox]:not([hidden]) [role=option]');
const press = (key: string) =>
  inputs()[0].dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
const click = (text: string) =>
  Array.from(activeForm().querySelectorAll('button'))
    .find((button) => (button.getAttribute('aria-label') ?? button.textContent).includes(text))!
    .click();

function removeRow(field: HTMLElement) {
  const button = activeForm().querySelector<HTMLButtonElement>(
    `button[aria-label="Убрать строку"][aria-describedby="${field.id}"]`
  )!;
  button.focus();
  button.click();
}

async function enter(value: string, index = 0) {
  const field = inputs()[index];
  field.focus();
  field.value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
  await vi.runAllTimersAsync();
}

beforeEach(() => {
  vi.useFakeTimers();
  search.mockReset().mockResolvedValue([]);
});

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it('со второго символа запрашивает до восьми подсказок, включая более длинные номера', async () => {
  const { lookup } = render();
  search.mockResolvedValue([
    ...v1,
    ...Array.from({ length: 7 }, (_, i) => suggestion(`SHR-V1${i}`))
  ]);
  await enter('V');
  expect(search).not.toHaveBeenCalled();
  await enter(' v1 ');
  expect(search).toHaveBeenCalledExactlyOnceWith('V1', 8);
  expect(suggestions()).toHaveLength(8);
  expect(suggestions()[0].textContent).toMatch(/SHF-V1.*Форест/u);
  expect(suggestions()[1].textContent).toMatch(/SHR-V1.*Ривер/u);
  expect(activeForm().querySelector('[role=listbox]')!.textContent).not.toContain('Шелково');
  expect(suggestions()[2].textContent).toContain('SHR-V10');
  expect(lookup).not.toHaveBeenCalled();
  expect(send().disabled).toBe(true);
});

it('обновляет открытые подсказки без пропадания списка и выбора старого кода', async () => {
  render();
  search.mockResolvedValueOnce(v1).mockResolvedValueOnce([suggestion('SHR-V19')]);
  await enter('V1');
  const field = inputs()[0];
  field.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
  field.value = 'V19';
  field.dispatchEvent(new Event('input', { bubbles: true }));
  expect(suggestions()).toHaveLength(2);
  field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  expect(field.value).toBe('V19');
  await vi.runAllTimersAsync();
  expect(suggestions()).toHaveLength(1);
  expect(suggestions()[0].textContent).toContain('SHR-V19');
});

it('по клику выбирает полный код и сбрасывает отметки при смене номера', async () => {
  const { submit } = render();
  search.mockResolvedValue(v1);
  await enter('V1');
  suggestions()[0].click();
  await vi.runAllTimersAsync();
  expect(inputs()[0].value).toBe('SHF-V1');
  expect(suggestions()).toHaveLength(0);
  expect(Array.from(checks(), (box) => box.checked)).toEqual([false, false]);
  checks()[0].click();
  await enter('V1');
  expect(checks()).toHaveLength(0);
  expect(send().disabled).toBe(true);
  suggestions()[1].click();
  await vi.runAllTimersAsync();
  send().click();
  expect(submit).toHaveBeenCalledWith({ parcels: [{ code: 'SHR-V1', version }] });
});

it('даже один вариант требует выбора полного кода, Enter выбирает только выделенную подсказку', async () => {
  const { submit, lookup } = render();
  search.mockResolvedValue([suggestion('SHR-L43')]);
  const field = inputs()[0];
  await enter('L43');
  const list = document.getElementById(field.getAttribute('aria-controls')!)!;
  expect(suggestions()).toHaveLength(1);
  expect(press('Enter')).toBe(false);
  expect(field.value).toBe('L43');
  expect(lookup).not.toHaveBeenCalled();
  expect(send().disabled).toBe(true);
  press('ArrowDown');
  expect(field.getAttribute('aria-activedescendant')).toBe(suggestions()[0].id);
  expect(suggestions()[0].getAttribute('aria-selected')).toBe('true');
  press('Escape');
  expect(list.hidden).toBe(true);
  expect(field.hasAttribute('aria-activedescendant')).toBe(false);
  expect(list.querySelector('[aria-selected=true]')).toBeNull();
  press('ArrowUp');
  expect(field.getAttribute('aria-expanded')).toBe('true');
  expect(press('Enter')).toBe(false);
  await vi.runAllTimersAsync();
  expect(field.value).toBe('SHR-L43');
  expect(document.activeElement).toBe(field);
  expect(submit).not.toHaveBeenCalled();
  send().click();
  expect(submit).toHaveBeenCalledExactlyOnceWith({ parcels: [{ code: 'SHR-L43', version }] });
});

it('после проверки полного кода оставляет список открытым для выбора более длинного номера', async () => {
  const { lookup, submit } = render();
  const pending = Promise.withResolvers<Parcel>();
  lookup.mockReturnValueOnce(pending.promise);
  search.mockResolvedValue([suggestion('SHR-V1'), suggestion('SHR-V19')]);
  await enter('SHR-V');
  expect(suggestions()).toHaveLength(2);
  expect(lookup).not.toHaveBeenCalled();
  await enter('SHR-V1');
  expect(send().disabled).toBe(true);
  expect(suggestions()).toHaveLength(2);
  pending.resolve(riverV1);
  await vi.runAllTimersAsync();
  expect(send().disabled).toBe(false);
  expect(suggestions()[1].textContent).toContain('SHR-V19');
  press('ArrowDown');
  press('ArrowDown');
  press('Enter');
  await vi.runAllTimersAsync();
  expect(inputs()[0].value).toBe('SHR-V19');
  send().click();
  expect(submit).toHaveBeenCalledExactlyOnceWith({ parcels: [{ code: 'SHR-V19', version }] });
});

it('клик по уже проверенной позиции закрывает список без повторного запроса и сброса отметок', async () => {
  const { lookup, submit } = render();
  search.mockResolvedValue([v1[0]]);
  await enter('SHF-V1');
  checks()[0].click();
  inputs()[0].focus();
  suggestions()[0].click();
  await vi.runAllTimersAsync();
  expect(lookup).toHaveBeenCalledOnce();
  expect(suggestions()).toHaveLength(0);
  send().click();
  expect(submit).toHaveBeenCalledExactlyOnceWith({
    parcels: [{ code: 'SHF-V1', cadastralNumber: occupied }]
  });
});

it.each(['успех', 'ошибка'])(
  'после ввода SHR-V19 игнорирует запоздалые подсказки и ответ проверки SHR-V1 (%s)',
  async (outcome) => {
    const { lookup, submit } = render();
    const previous = Promise.withResolvers<Parcel>();
    const delayed = Promise.withResolvers<readonly SearchResult[]>();
    lookup.mockReturnValueOnce(previous.promise);
    search.mockReturnValueOnce(delayed.promise).mockResolvedValueOnce([suggestion('SHR-V19')]);
    await enter('SHR-V1');
    expect(lookup).toHaveBeenCalledOnce();
    expect(search).toHaveBeenCalledOnce();
    await enter('SHR-V19');
    expect(send().disabled).toBe(false);
    if (outcome === 'успех') {
      previous.resolve(riverV1);
    } else {
      previous.reject(new Error());
    }
    delayed.resolve([suggestion('SHR-V1'), suggestion('SHR-V10')]);
    await vi.runAllTimersAsync();
    expect(suggestions()).toHaveLength(1);
    expect(suggestions()[0].textContent).toContain('SHR-V19');
    send().click();
    expect(submit).toHaveBeenCalledExactlyOnceWith({ parcels: [{ code: 'SHR-V19', version }] });
  }
);

it.each(['Escape', 'blur'])(
  'поздний ответ Pagefind не открывает список после %s',
  async (action) => {
    const { submit } = render();
    const delayed = Promise.withResolvers<readonly SearchResult[]>();
    search.mockReturnValueOnce(delayed.promise);
    await enter('SHR-V1');
    expect(search).toHaveBeenCalledOnce();
    if (action === 'Escape') {
      press('Escape');
    } else {
      inputs()[0].blur();
    }
    delayed.resolve([suggestion('SHR-V1'), suggestion('SHR-V19')]);
    await vi.runAllTimersAsync();
    expect(inputs()[0].getAttribute('aria-expanded')).toBe('false');
    expect(suggestions()).toHaveLength(0);
    send().click();
    expect(submit).toHaveBeenCalledExactlyOnceWith({ parcels: [{ code: 'SHR-V1', version }] });
  }
);

it.each(['выделение', 'выбор'])(
  'при догрузке подсказок сохраняет %s с клавиатуры',
  async (action) => {
    render({ exhaustedCodes: ['SHR-V10'] });
    const initial = [
      suggestion('SHR-V1'),
      ...Array.from({ length: 7 }, (_, i) => suggestion(`SHR-V1${i}`))
    ];
    const more = Promise.withResolvers<readonly SearchResult[]>();
    search.mockResolvedValueOnce(initial).mockReturnValueOnce(more.promise);
    await enter('SHR-V1');
    expect(suggestions()).toHaveLength(7);
    press('ArrowDown');
    press(action === 'выбор' ? 'Enter' : 'ArrowDown');
    more.resolve([...initial, suggestion('SHR-V19')]);
    await vi.runAllTimersAsync();
    if (action === 'выбор') {
      expect(suggestions()).toHaveLength(0);
      expect(inputs()[0].value).toBe('SHR-V1');
    } else {
      expect(suggestions()).toHaveLength(8);
      expect(inputs()[0].getAttribute('aria-activedescendant')).toBe(suggestions()[1].id);
      press('Enter');
      expect(inputs()[0].value).toBe('SHR-V11');
    }
  }
);

it('при отказе Pagefind принимает полный код после проверки в API', async () => {
  const { submit } = render();
  search.mockRejectedValue(new Error());
  await enter('L43');
  expect(send().disabled).toBe(true);
  await enter('SHR-L43');
  send().click();
  expect(submit).toHaveBeenCalledExactlyOnceWith({ parcels: [{ code: 'SHR-L43', version }] });
});

it('после ошибки проверки позволяет повторить запрос без повторного ввода кода', async () => {
  const { lookup, submit } = render();
  lookup.mockRejectedValueOnce(new Error());
  await enter('SHR-V1');
  expect(inputs()[0].validity.valid).toBe(false);
  expect(send().disabled).toBe(true);
  click('Повтор');
  await vi.runAllTimersAsync();
  expect(document.activeElement).toBe(inputs()[0]);
  send().click();
  expect(submit).toHaveBeenCalledExactlyOnceWith({ parcels: [{ code: 'SHR-V1', version }] });
});

it('по алиасу показывает только основной код и часть Шелково, исключая занятые позиции', async () => {
  render({
    exhaustedCodes: ['SHR-V19'],
    requests: [{ status: 'pending', number: 'K7M4XT', target: { code: 'SHR-V19' } }]
  });
  search.mockResolvedValue([
    suggestion('SHF-V1', 'Шелково Форест · также SHF-V19'),
    suggestion('SHR-V19')
  ]);
  await enter('V19');
  expect(suggestions()).toHaveLength(1);
  expect(suggestions()[0].textContent).toMatch(/^SHF-V1\s*Форест$/u);
  suggestions()[0].click();
  await vi.runAllTimersAsync();
  expect(inputs()[0].value).toBe('SHF-V1');
  expect(checks()).toHaveLength(2);
  await enter('SHR-V19');
  expect(activeForm().textContent).toMatch(/на проверке/iu);
  expect(send().disabled).toBe(true);
});

it('блокирует отправку при неизвестном номере, даже если позже пришла ошибка предыдущего поиска', async () => {
  render();
  await enter('SHR-L43');
  click('Добавить');
  const previous = Promise.withResolvers<readonly SearchResult[]>();
  search.mockReturnValueOnce(previous.promise);
  await enter('V1', 1);
  await enter('V999', 1);
  expect(send().disabled).toBe(true);
  previous.reject(new Error());
  await vi.runAllTimersAsync();
  expect(inputs()[1].validity.valid).toBe(false);
  expect(send().disabled).toBe(true);
});

it('отправляет только готовую строку, когда для короткого номера в соседней есть совпадения', async () => {
  const { root, submit } = render();
  expect(root.querySelector('ul')).toBeNull();
  await enter('SHR-L43');
  click('Добавить');
  await enter('V999', 1);
  expect(send().disabled).toBe(true);
  search.mockResolvedValue(v1);
  await enter('V1', 1);
  expect(activeForm().checkValidity()).toBe(true);
  send().click();
  expect(submit).toHaveBeenCalledExactlyOnceWith({ parcels: [{ code: 'SHR-L43', version }] });
});

it('по алиасу находит основной код и отправляет версию без показа единственного номера', async () => {
  const { root, submit, lookup } = render();
  await enter('shr-l44');
  expect(lookup).toHaveBeenCalledWith('SHR-L44', expect.any(AbortSignal));
  expect(inputs()[0].value).toBe('shr-l44');
  expect(activeForm().querySelector('[role=status]')?.textContent).toBe('');
  expect(root.innerHTML).not.toContain(version);
  expect(checks()).toHaveLength(0);
  click('Добавить');
  expect(document.activeElement).toBe(inputs()[1]);
  await enter('SHR-L43', 1);
  send().click();
  expect(submit).toHaveBeenCalledExactlyOnceWith({ parcels: [{ code: 'SHR-L43', version }] });
});

it('показывает свободные совпадения за первыми восемью занятыми позициями', async () => {
  const exhaustedCodes = Array.from({ length: 8 }, (_, i) => `SHR-V1${i}`);
  render({ exhaustedCodes });
  const matches = [...exhaustedCodes, 'SHR-V19'].map((code) => suggestion(code));
  search.mockImplementation(async (_, limit) => matches.slice(0, limit));
  await enter('V1');
  expect(suggestions()).toHaveLength(1);
  expect(suggestions()[0].textContent).toContain('SHR-V19');
});

it.each([0, 1])(
  'при вводе алиаса в строке с индексом %i сохраняет выбор в соседней строке до её удаления',
  async (index) => {
    const { submit } = render();
    click('Добавить');
    await enter('SHR-L43', 1 - index);
    search.mockResolvedValue([suggestion('SHR-L43')]);
    await enter('SHR-L44', index);
    const notes = activeForm().querySelectorAll<HTMLElement>('div p:not([role])');
    expect(notes[index].hidden).toBe(false);
    expect(notes[index].textContent).toMatch(/другой строке/iu);
    expect(suggestions()).toHaveLength(0);
    removeRow(inputs()[1 - index]);
    expect(notes[index].hidden).toBe(true);
    expect(suggestions()).toHaveLength(1);
    send().click();
    expect(submit).toHaveBeenCalledExactlyOnceWith({ parcels: [{ code: 'SHR-L43', version }] });
  }
);

it('возвращает позицию в подсказки после удаления строки с её алиасом', async () => {
  render();
  await enter('SHR-L44');
  click('Добавить');
  search.mockResolvedValue([suggestion('SHR-L43')]);
  await enter('L43', 1);
  expect(suggestions()).toHaveLength(0);
  removeRow(inputs()[0]);
  expect(suggestions()).toHaveLength(1);
  expect(suggestions()[0].textContent).toContain('SHR-L43');
});

it('не отправляет прежний выбор после правки номера', async () => {
  const { submit } = render();
  await enter('SHF-V2');
  checks()[1].click();
  await enter('SHF-V222');
  expect(checks()).toHaveLength(0);
  expect(inputs()[0].validity.valid).toBe(false);
  await enter('SHF-V2');
  send().click();
  expect(submit).not.toHaveBeenCalled();
});

it('оставляет занятый кадастровый участок со своим статусом, остальные отправляет вместе с другой строкой', async () => {
  const requests: OwnershipRequest[] = [
    { number: 'K7M4XT', status: 'pending', target: { code: 'SHF-V1', cadastralNumber: occupied } },
    { number: 'A2B3CD', status: 'confirmed', target: { code: 'SHR-L43', missing: true } }
  ];
  const { submit } = render({ requests });
  await enter('SHF-V2');
  expect(checks()[0].disabled).toBe(true);
  expect(checks()[0].labels?.[0].textContent).toContain('850 м²');
  expect(checks()[0].labels?.[0].textContent).toMatch(/на проверке/iu);
  expect(checks()[1].labels?.[0].textContent).toContain(free);
  expect(checks()[1].labels?.[0].textContent).not.toContain('м²');
  checks()[1].click();
  click('Добавить');
  await enter('SHR-L44', 1);
  send().click();
  expect(submit.mock.calls).toMatchInlineSnapshot(`
    [
      [
        {
          "parcels": [
            {
              "cadastralNumber": "50:33:1234567:456",
              "code": "SHF-V1",
            },
            {
              "code": "SHR-L43",
              "version": "0123456789abcdef",
            },
          ],
        },
      ],
    ]
  `);
});

it('скрывает позицию только после выбора последнего свободного участка и возвращает при снятии флажка', async () => {
  render({
    requests: [
      { number: 'K7M4XT', status: 'pending', target: { code: 'SHF-V1', cadastralNumber: occupied } }
    ]
  });
  await enter('SHF-V2');
  click('Добавить');
  search.mockResolvedValue(v1);
  await enter('V1', 1);
  expect(suggestions()).toHaveLength(2);
  checks()[1].click();
  inputs()[1].focus();
  expect(suggestions()).toHaveLength(1);
  expect(suggestions()[0].textContent).toContain('SHR-V1');
  checks()[1].click();
  inputs()[1].focus();
  expect(suggestions()).toHaveLength(2);
  expect(suggestions()[0].textContent).toContain('SHF-V1');
});

it('освобождает кадастровый номер в соседней строке после снятия флажка и удаления строки', async () => {
  const { submit } = render();
  await enter('SHF-V2');
  checks()[0].click();
  click('Добавить');
  await enter('SHF-V1', 1);
  expect(checks()[2].disabled).toBe(true);
  checks()[0].click();
  expect(checks()[2].disabled).toBe(false);
  checks()[0].click();
  checks()[3].click();
  expect(checks()[1].disabled).toBe(true);
  removeRow(inputs()[0]);
  expect(document.activeElement).toBe(inputs()[0]);
  expect(checks()[0].disabled).toBe(false);
  checks()[0].click();
  send().click();
  expect(submit).toHaveBeenCalledWith({
    parcels: [occupied, free].map((cadastralNumber) => ({ code: 'SHF-V1', cadastralNumber }))
  });
});

it('сохраняет ввод при смене формы и не даёт выбрать один посёлок в двух строках', async () => {
  const { root, submit } = render();
  const link = root.querySelector('a')!;
  search.mockResolvedValue([suggestion('SHR-L43')]);
  await enter('L43');
  link.focus();
  link.click();
  expect(document.activeElement).toBe(link);
  expect(inputs()).toHaveLength(0);
  const first = activeForm().querySelector('select')!;
  expect(Array.from(first.options, (option) => option.text).slice(1)).toEqual([
    'Северный',
    'Южный'
  ]);
  first.selectedIndex = 2;
  first.dispatchEvent(new Event('change', { bubbles: true }));
  click('Добавить');
  const second = activeForm().querySelectorAll('select')[1];
  expect(document.activeElement).toBe(second);
  expect(second.options[2].disabled).toBe(true);
  expect(second.options[1].disabled).toBe(false);
  second.selectedIndex = 1;
  second.dispatchEvent(new Event('change', { bubbles: true }));
  expect(first.options[1].disabled).toBe(true);
  expect(first.options[2].disabled).toBe(false);
  link.click();
  expect(inputs()[0].value).toBe('L43');
  link.click();
  send().click();
  expect(submit).toHaveBeenCalledExactlyOnceWith({ settlements: [south, north] });
  expect(root.innerHTML).not.toContain(north);
});

it('связывает удаление с полем посёлка и переводит фокус в оставшуюся строку', () => {
  const { root } = render();
  root.querySelector('a')!.click();
  click('Добавить');
  const [first, second] = activeForm().querySelectorAll('select');
  first.selectedIndex = 1;
  first.dispatchEvent(new Event('change', { bubbles: true }));
  expect(second.options[1].disabled).toBe(true);
  expect(first.labels?.[0].textContent).toBeTruthy();
  removeRow(first);
  expect(document.activeElement).toBe(second);
  expect(second.options[1].disabled).toBe(false);
  expect(first.isConnected).toBe(false);
});

it('при закрытом приёме в Шелково оставляет доступ к своим заявкам и другим посёлкам', () => {
  const { root } = render({
    shelkovoEnabled: false,
    requests: [{ status: 'pending', number: 'K7M4XT', target: { code: 'SHR-V1' } }]
  });
  expect(root.querySelector('form:not([hidden])')).toBeNull();
  expect(root.textContent).toContain('K7M-4XT');
  root.querySelector('a')!.click();
  expect(activeForm().querySelector('select')).toBeTruthy();
});

it('считает лимит по отмеченным участкам, включая несколько номеров в одной строке', async () => {
  const parts = Array.from({ length: maxOwnershipItems + 1 }, (_, i) => ({
    cadastralNumber: `50:33:1234567:${i + 1}`
  }));
  const { submit, lookup } = render();
  lookup.mockResolvedValueOnce({ code: 'SHF-P1', aliases: [], parts });
  await enter('SHF-P1');
  for (const box of checks()) {
    box.checked = true;
  }
  checks()[0].dispatchEvent(new Event('change', { bubbles: true }));
  expect(send().disabled).toBe(true);
  activeForm().dispatchEvent(new Event('submit', { cancelable: true }));
  expect(submit).not.toHaveBeenCalled();
  checks()[0].click();
  send().click();
  expect(submit.mock.calls[0][0].parcels).toHaveLength(maxOwnershipItems);
});

it('отдельно сообщает только о недоступном посёлке, сохраняя его прежнее название', () => {
  const { root } = render(
    {
      settlements: [],
      requests: [
        { number: 'K7M4XT', status: 'pending', target: { settlementId: south, name: 'Южный' } }
      ]
    },
    {
      input: { settlements: [south, north] },
      previous: data,
      results: { results: [{ outcome: 'created', number: 'K7M4XT' }, { outcome: 'unavailable' }] }
    }
  );
  const notice = root.querySelector('[role=status][tabindex]')!;
  expect(document.activeElement).toBe(notice);
  const items = notice.querySelectorAll('li');
  expect(items).toHaveLength(1);
  expect(items[0].textContent).toMatch(/Северный.*нельзя/u);
  expect(root.querySelector('li:has(ui-copy-button)')?.textContent).toMatch(/Южный.*K7M-4XT/u);
  expect(root.innerHTML).not.toContain(north);
});

it('после уведомления и смены сеанса действия прежней формы не отправляют команды', async () => {
  const message = 'Проверьте список перед повторной отправкой.';
  const { controller, submit, close } = render(
    {
      requests: [{ status: 'pending', number: 'K7M4XT', target: { code: 'SHR-L43' } }]
    },
    message
  );
  expect(document.activeElement?.textContent).toBe(message);
  await enter('SHR-V1');
  expect(send().disabled).toBe(false);
  controller.abort();
  activeForm().dispatchEvent(new Event('submit', { cancelable: true }));
  document.querySelector<HTMLButtonElement>('button[aria-label^="Отменить"]')!.click();
  expect(submit).not.toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
});

it('показывает выбранный номер рядом с существующей заявкой, для устаревшего выбора предлагает уточнение', () => {
  const { root } = render(
    {
      requests: [
        { number: 'K7M4XT', status: 'pending', target: { code: 'SHF-V1', cadastralNumber: free } }
      ]
    },
    {
      input: {
        parcels: [
          { code: 'SHF-V1', cadastralNumber: free },
          { code: 'SHR-L43', version }
        ]
      },
      previous: data,
      results: { results: [{ outcome: 'existing', number: 'K7M4XT' }, { outcome: 'unavailable' }] }
    }
  );
  const request = root.querySelector('li:has(ui-copy-button)')!;
  expect(request.textContent).toContain(`SHF-V1, ${free}`);
  expect(request.textContent).toContain('K7M-4XT');
  expect(root.querySelector('[role=status][tabindex]')?.textContent).toMatch(/SHR-L43.*заново/u);
});

it('не предлагает заново выбрать участок после закрытия приёма в Шелково', () => {
  const { root } = render(
    { shelkovoEnabled: false },
    {
      input: { parcels: [{ code: 'SHR-L43', version }] },
      previous: data,
      results: { results: [{ outcome: 'unavailable' }] }
    }
  );
  const notice = root.querySelector('[role=status][tabindex]')!;
  expect(notice.textContent).toMatch(/SHR-L43.*закрыт/u);
  expect(notice.textContent).not.toMatch(/заново/u);
});

it('при повторной отправке из старой вкладки сообщает об отказе по свежему списку', () => {
  const { root } = render(
    {
      requests: [
        {
          status: 'rejected',
          number: 'K7M4XT',
          target: { code: 'SHR-V1' },
          decidedAt: '2026-12-03T10:15:00.000Z'
        }
      ]
    },
    {
      input: { parcels: [{ code: 'SHR-V1', version }] },
      previous: data,
      results: { results: [{ outcome: 'existing', number: 'K7M4XT' }] }
    }
  );
  expect(root.querySelector('[role=status][tabindex]')).toBeNull();
  expect(root.querySelector('li')?.textContent).toMatch(/отклонена.*K7M-4XT/iu);
});

it.each(['created', 'existing'] as const)(
  'после отправки показывает подтверждение один раз и без номера (%s)',
  (outcome) => {
    const { root } = render(
      { requests: [{ status: 'confirmed', number: 'Z8T5TX', target: { code: 'SHR-V1' } }] },
      {
        input: { parcels: [{ code: 'SHR-V1', version }] },
        previous: data,
        results: { results: [{ outcome, number: 'Z8T5TX' }] }
      }
    );
    expect(root.innerHTML).not.toMatch(/Z8T-?5TX/u);
    expect(root.querySelector('ui-copy-button')).toBeNull();
    expect(root.querySelectorAll('li')).toHaveLength(1);
    expect(root.querySelector('li')?.textContent).toMatch(/SHR-V1.*подтверждено/iu);
  }
);

it('показывает инструкцию про Telegram только у заявок на проверке, вне обеих форм', () => {
  const { root, controller } = render();
  const switchForm = root.querySelector('a')!;
  expect(root.textContent).not.toContain('Telegram');
  switchForm.click();
  expect(root.textContent).not.toContain('Telegram');
  controller.abort();
  root.remove();

  const { root: pending } = render({
    requests: [{ status: 'pending', number: 'K7M4XT', target: { code: 'SHR-L43' } }]
  });
  const contact = pending.querySelector('a[href="https://t.me/silentroach"]')!;
  expect(contact.closest('section')?.querySelector('li')?.textContent).toContain('K7M-4XT');
  expect(activeForm().closest('section')?.textContent).not.toContain('Telegram');
});

it('копирует номера заявок на проверке, отказов и отзывов и позволяет отменить заявку на проверке', async () => {
  const decidedAt = '2025-12-31T22:00:00.000Z';
  const requests: OwnershipRequest[] = [
    { status: 'pending', number: 'K7M4XT', target: { code: 'SHR-L43' } },
    { status: 'confirmed', number: 'Z8T5TX', target: { code: 'SHR-V1' } },
    {
      status: 'rejected',
      number: 'Q4T5TE',
      target: { code: 'SHF-V1', cadastralNumber: free },
      decidedAt
    },
    {
      status: 'revoked',
      number: 'E3F4VW',
      target: { settlementId: north, name: 'Северный' },
      decidedAt
    }
  ];
  const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
  const { root, close } = render({ requests });
  const copy = root.querySelectorAll<HTMLButtonElement>('ui-copy-button button');
  for (const button of copy) {
    button.click();
  }
  await Promise.resolve();
  expect(write.mock.calls.flat()).toMatchInlineSnapshot(`
    [
      "K7M-4XT",
      "Q4T-5TE",
      "E3F-4VW",
    ]
  `);
  const entries = Array.from(root.querySelectorAll('li'));
  for (const [i, entry] of [entries[0], entries[2], entries[3]].entries()) {
    expect(entry.textContent).toContain(write.mock.calls[i][0]);
  }
  expect(Array.from(root.querySelectorAll('time'), (date) => date.dateTime)).toEqual([
    decidedAt,
    decidedAt
  ]);
  expect(root.textContent).toMatch(/30\sсуток/u);
  expect(root.innerHTML).not.toContain(north);
  entries[0].querySelector<HTMLButtonElement>('button[aria-label^="Отменить"]')!.click();
  expect(close).toHaveBeenCalledExactlyOnceWith('K7M4XT', 'cancel');
  await enter('SHR-L44');
  expect(send().disabled).toBe(true);
});

it('при смене объекта в диалоге снимает только явно подтверждённую привязку', () => {
  const { root, close } = render({
    requests: [
      { status: 'confirmed', number: 'Z8T5TX', target: { settlementId: north, name: 'Северный' } },
      { status: 'confirmed', number: 'K7M4XT', target: { code: 'SHF-V1', cadastralNumber: free } }
    ]
  });
  const [settlement, parcel] = root.querySelectorAll<HTMLButtonElement>(
    'button[aria-haspopup="dialog"]'
  );
  settlement.click();
  const dialog = document.getElementById(settlement.getAttribute('aria-controls')!)!;
  const heading = document.getElementById(dialog.getAttribute('aria-labelledby')!)!;
  const description = document.getElementById(dialog.getAttribute('aria-describedby')!)!;
  expect(heading.textContent).toContain('Северный');
  expect(description.textContent).toMatch(/новая заявка/u);
  const cancel = dialog.querySelector<HTMLButtonElement>('.content button[type=submit]')!;
  expect(document.activeElement).toBe(cancel);
  cancel.click();
  expect(root.querySelector('dialog[open]')).toBeNull();
  const confirm = dialog.querySelector<HTMLButtonElement>('button[type=button]')!;
  confirm.click();
  expect(close).not.toHaveBeenCalled();

  parcel.click();
  expect(document.activeElement).toBe(cancel);
  expect(heading.textContent).toContain('SHF-V1');
  expect(heading.textContent).toContain(free);
  expect(root.innerHTML).not.toMatch(/Z8T-?5TX|K7M-?4XT/u);
  confirm.click();
  expect(root.querySelector('dialog[open]')).toBeNull();
  expect(close).toHaveBeenCalledExactlyOnceWith('K7M4XT', 'unlink');
});

it('при отказе буфера даёт выделить номер с дефисом вручную', async () => {
  vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error());
  const { root } = render({
    requests: [{ status: 'pending', number: 'K7M4XT', target: { code: 'SHR-L43' } }]
  });
  root.querySelector<HTMLButtonElement>('ui-copy-button button')!.click();
  await vi.waitFor(() => {
    const field = root.querySelector<HTMLInputElement>('ui-copy-button label:not([hidden]) input')!;
    expect(field.readOnly).toBe(true);
    expect(field.value).toBe('K7M-4XT');
  });
});
