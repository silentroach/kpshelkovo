// @vitest-environment happy-dom
import { afterEach, expect, it } from 'vitest';

import '@/components/buy/selection/offer-selection';

afterEach(() => {
  document.dispatchEvent(new Event('astro:before-swap'));
  document.body.replaceChildren();
  localStorage.clear();
});

it('обрабатывает нажатия по иконкам и обновляет обе ссылки на сравнение', () => {
  document.body.innerHTML = `
    <main data-offer-codes="SHR-R2,SHR-R3">
      <button hidden data-favorite="SHR-R2"><svg><path /></svg></button>
      <button hidden data-compare="SHR-R2"><svg><path /></svg></button>
      <a hidden data-comparison></a>
      <button hidden data-compare="SHR-R3"><svg><path /></svg></button>
      <a hidden data-comparison></a>
    </main>`;
  document.dispatchEvent(new Event('astro:page-load'));
  const buttons = Array.from(document.querySelectorAll('button'));
  const [favorite, compare, similar] = buttons;
  const links = Array.from(document.querySelectorAll('a'));
  const clickIcon = (button: HTMLButtonElement) =>
    button.querySelector('path')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));

  clickIcon(favorite!);
  clickIcon(compare!);
  expect(links.every((link) => link.hidden)).toBe(true);
  clickIcon(similar!);
  expect(similar!.title).toBe('Убрать из сравнения');
  expect(links.map((link) => !link.hidden && link.search)).toEqual([
    '?compare=SHR-R2,SHR-R3',
    '?compare=SHR-R2,SHR-R3'
  ]);
  clickIcon(compare!);
  expect(links.every((link) => link.hidden)).toBe(true);
  expect(buttons.map((button) => button.getAttribute('aria-pressed'))).toEqual([
    'true',
    'false',
    'true'
  ]);
});
