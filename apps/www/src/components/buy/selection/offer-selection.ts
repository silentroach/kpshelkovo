import {
  compareLimit,
  comparisonLink,
  restoreSelection,
  saveSelection,
  toggleCode,
  updateFavorites
} from './selection';

document.addEventListener('astro:page-load', () => {
  const root = document.querySelector<HTMLElement>('[data-offer-codes]');
  if (!root?.dataset.offerCodes) {
    return;
  }
  const catalog = new Map(root.dataset.offerCodes.split(',').map((code) => [code, true]));
  const notices = root.querySelectorAll<HTMLElement>('[data-selection-notice]');
  const links = root.querySelectorAll<HTMLAnchorElement>('[data-comparison]');
  const inform = (message: string) => {
    for (const notice of notices) {
      notice.textContent = message;
    }
  };
  const selector = 'button[data-compare],button[data-favorite]';
  const buttons = root.querySelectorAll<HTMLButtonElement>(selector);

  const refresh = () => {
    const { favorites, compared, unavailable } = restoreSelection(catalog, null);
    for (const button of buttons) {
      const { favorite, compare } = button.dataset;
      const selected = favorite ? favorites.includes(favorite) : compared.includes(compare!);
      button.hidden = false;
      button.setAttribute('aria-pressed', String(selected));
      if (favorite) {
        button.title = selected ? 'Убрать из избранного' : 'В избранное';
      } else {
        button.title = selected ? 'Убрать из сравнения' : 'Сравнить';
      }
    }
    for (const link of links) {
      link.hidden = compared.length < 2;
      link.href = comparisonLink(location.origin, compared);
      link.textContent = `Открыть сравнение (${compared.length})`;
    }
    inform(unavailable ? 'Браузер не разрешил прочитать сохранённые участки' : '');
  };

  root.addEventListener('click', (event) => {
    const button =
      event.target instanceof Element && event.target.closest<HTMLButtonElement>(selector);
    if (!button) {
      return;
    }
    const { favorite, compare } = button.dataset;
    const { favorites, compared } = restoreSelection(catalog, null);
    let saved;
    if (favorite) {
      saved = updateFavorites(catalog, favorites, favorite).saved;
    } else if (compare) {
      const next = toggleCode(compared, compare);
      if (next.length > compareLimit) {
        inform('В сравнении уже шесть участков. Уберите один, чтобы добавить другой.');
        return;
      }
      saved = saveSelection('compared', next);
    } else {
      return;
    }
    refresh();
    if (!saved) {
      inform('Выбор сохранится только в этой вкладке.');
    }
  });
  refresh();
  window.addEventListener('storage', refresh);
  document.addEventListener(
    'astro:before-swap',
    () => window.removeEventListener('storage', refresh),
    { once: true }
  );
});
