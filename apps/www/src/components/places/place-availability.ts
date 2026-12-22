import { getPlaceClosingTime } from '@/lib/places/opening-hours';
import type { PlaceOpeningHours } from '@/lib/places/types';

const MINUTE_MS = 60_000;

const connectPlaceAvailability = (root: HTMLElement): (() => void) | undefined => {
  const document = root.ownerDocument;
  const window = document.defaultView;
  if (!window) {
    return;
  }

  const hoursElement = root.matches('[data-opening-hours]')
    ? root
    : root.querySelector<HTMLElement>('[data-opening-hours]');
  const hoursValue = hoursElement?.dataset.openingHours;
  const hours = hoursValue ? (JSON.parse(hoursValue) as PlaceOpeningHours) : undefined;
  const hoursBlock = root.querySelector<HTMLElement>('[data-place-hours]');
  const status = hoursElement?.querySelector<HTMLElement>('[data-place-opening-status]');
  const announcement = hoursElement?.querySelector<HTMLElement>('[aria-live]');
  const groups = [...root.querySelectorAll<HTMLElement>('[data-place-closure-group]')];
  const rows = [...root.querySelectorAll<HTMLElement>('[data-place-closure]')]
    .map((row) => ({
      row,
      order: Number(row.dataset.closureOrder),
      activeAtBuild: row.dataset.placeClosure === 'active',
      start: Number(row.dataset.closureStart ?? Infinity),
      end: Number(row.dataset.closureEnd ?? Infinity)
    }))
    .sort((a, b) => a.order - b.order);
  if (!hours && !rows.some(({ start, end }) => Number.isFinite(Math.min(start, end)))) {
    return;
  }

  const activeList = groups
    .find((group) => group.dataset.placeClosureGroup === 'active')
    ?.querySelector('ul');
  const upcomingList = groups
    .find((group) => group.dataset.placeClosureGroup === 'upcoming')
    ?.querySelector('ul');
  let timer: number | undefined;

  const refresh = (): void => {
    window.clearTimeout(timer);
    const now = Date.now();
    let active = false;
    let nextBoundary = Infinity;
    let nextStart = Infinity;
    let focusedLink: HTMLAnchorElement | undefined;
    for (const { row, order, activeAtBuild, start, end } of rows) {
      const ended = now >= end;
      const isActive = !ended && (activeAtBuild || now >= start);
      active ||= isActive;
      if (start > now) {
        nextStart = Math.min(nextStart, start);
      }
      if (end > now) {
        nextBoundary = Math.min(nextBoundary, end);
      }

      row.hidden = ended;
      const list = isActive ? activeList : upcomingList;
      if (!ended && list && row.parentElement !== list) {
        const nextRow = rows.find((item) => item.order > order && item.row.parentElement === list);
        focusedLink ??= row.querySelector('a:focus') ?? undefined;
        list.insertBefore(row, nextRow?.row ?? null);
        for (const label of row.querySelectorAll<HTMLElement>('[data-closure-active]')) {
          label.hidden = !isActive;
        }
        const upcoming = row.querySelector<HTMLElement>('[data-closure-upcoming]');
        if (upcoming) {
          upcoming.hidden = isActive;
        }
      }
    }

    for (const group of groups) {
      group.hidden = !group.querySelector('[data-place-closure]:not([hidden])');
    }
    focusedLink?.focus({ preventScroll: true });

    if (hoursBlock) {
      hoursBlock.hidden = active;
    }
    if (hours && status && announcement) {
      const nextClosure = Number.isFinite(nextStart) ? nextStart : undefined;
      const closingTime = active
        ? undefined
        : getPlaceClosingTime(hours, new Date(now), nextClosure);
      const label = active ? '' : closingTime ? `Открыто до ${closingTime}` : 'Сейчас закрыто';
      status.dataset.open = String(Boolean(closingTime));
      status.title = label;
      status.hidden = active;
      if (announcement.textContent !== label) {
        announcement.textContent = label;
      }
    }

    const nextMinute = hours && !active ? now + MINUTE_MS - (now % MINUTE_MS) : Infinity;
    const nextUpdate = Math.min(nextBoundary, nextStart, nextMinute);
    if (Number.isFinite(nextUpdate)) {
      timer = window.setTimeout(refresh, nextUpdate - now);
    }
  };

  const onVisibilityChange = (): void => {
    if (document.visibilityState === 'visible') {
      refresh();
    }
  };

  refresh();
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pageshow', refresh);
  return () => {
    window.clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pageshow', refresh);
  };
};

export const definePlaceAvailabilityElement = (name: string): void => {
  if (customElements.get(name)) {
    return;
  }

  customElements.define(
    name,
    class extends HTMLElement {
      public disconnect?: () => void;

      public connectedCallback(): void {
        this.disconnect = connectPlaceAvailability(this);
      }

      public disconnectedCallback(): void {
        this.disconnect?.();
        this.disconnect = undefined;
      }
    }
  );
};
