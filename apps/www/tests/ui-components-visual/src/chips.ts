function removeChip(button: HTMLButtonElement, fallback: HTMLElement) {
  const buttons = Array.from(
    button.parentElement!.querySelectorAll<HTMLButtonElement>('button:not([hidden])')
  );
  const index = buttons.indexOf(button);
  button.hidden = true;
  (buttons[index + 1] ?? buttons[index - 1] ?? fallback).focus();
}

function filterLabel(control: HTMLInputElement | HTMLSelectElement) {
  if (control instanceof HTMLSelectElement) {
    return control.value;
  }
  if (control.type === 'checkbox') {
    return control.checked ? control.labels?.[0]?.textContent.trim() : '';
  }
  if (control.dataset.state !== 'value') {
    return '';
  }

  const value = control.value.trim().replace('.', ',');
  switch (control.id) {
    case 'price-from':
      return `Цена от ${value}\u00a0млн\u00a0₽`;
    case 'price-to':
      return `Цена до ${value}\u00a0млн\u00a0₽`;
    case 'size-from':
      return `Площадь от ${value}\u00a0сот.`;
    case 'size-to':
      return `Площадь до ${value}\u00a0сот.`;
    case 'price-per-sotka':
      return `Сотка до ${value}\u00a0тыс.\u00a0₽`;
    default:
      return '';
  }
}

const filters = document.querySelector<HTMLElement>('.filters')!;
const more = filters.querySelector<HTMLButtonElement>('.more')!;
const extra = filters.querySelector<HTMLElement>('#extra')!;
const active = filters.querySelector<HTMLElement>('#active')!;
const template = active.querySelector('template')!;
const controls = filters.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
  'input:not([type="search"]), .ui-select-filter'
);

const chips = Array.from(controls, (control) => {
  const fragment = document.importNode(template.content, true);
  const button = fragment.querySelector('button')!;
  const label = button.querySelector<HTMLElement>('[data-removable-chip-label]')!;
  const additional = extra.contains(control);
  const trigger = control.closest('#locations')?.querySelector('button');
  active.append(fragment);

  button.addEventListener('click', () => {
    removeChip(button, additional ? more : (trigger ?? control));
    if (control instanceof HTMLInputElement && control.type === 'checkbox') {
      control.checked = false;
    } else {
      control.value = '';
    }
    control.dispatchEvent(
      new Event(control.type === 'text' ? 'input' : 'change', { bubbles: true })
    );
  });
  return { control, button, label, additional };
});

function updateFilters() {
  let count = 0;
  for (const { control, button, label, additional } of chips) {
    const text = filterLabel(control);
    if (text && additional) {
      count++;
    }
    button.hidden = !text || (additional && !extra.hidden);
    if (text && label.textContent !== text) {
      label.textContent = text;
      button.ariaLabel = `Снять фильтр «${text}»`;
    }
  }
  active.hidden = !chips.some(({ button }) => !button.hidden);
  more.querySelector('span')!.textContent = count ? String(count) : '';
}

more.addEventListener('click', () => {
  extra.hidden = !extra.hidden;
  more.ariaExpanded = String(!extra.hidden);
  updateFilters();
});
filters.addEventListener('input', (event) => {
  if (event.target instanceof HTMLInputElement && event.target.type === 'text') {
    updateFilters();
  }
});
filters.addEventListener('change', updateFilters);
updateFilters();

const restore = document.querySelector<HTMLButtonElement>('.choices > button')!;
const parcels = document.querySelectorAll<HTMLButtonElement>('#comparison button');
for (const button of parcels) {
  button.addEventListener('click', () => {
    restore.disabled = false;
    removeChip(button, restore);
  });
}
restore.addEventListener('click', () => {
  for (const button of parcels) {
    button.hidden = false;
  }
  parcels[0].focus();
  restore.disabled = true;
});
