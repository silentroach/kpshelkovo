<script lang="ts">
  import { count as quantity } from '@shelkovo/format';
  import SearchIcon from '@shelkovo/ui/icons/system/Search.svelte';
  import { tick } from 'svelte';

  import { featureName, partName } from '@/components/buy/format';
  import { syncMultiSelectLabel } from '@/components/multi-select-element';
  import { parseNumberField } from '@/components/number-field';
  import { syncNumberField } from '@/components/number-field-element';

  import '@/components/multi-select.css';
  import '@/components/number-field.css';
  import '@/components/number-range.css';
  import '@/components/removable-chip.css';

  import { PARCEL_PARTS } from '@/lib/parcels/schema';

  import {
    formatRubles,
    hasConditions,
    isPrice,
    offerTypes,
    partCounts,
    sortGroups
  } from './filters';
  import type { Bound, FilterProps } from './filters.types';

  let {
    rows,
    part: pagePart,
    features,
    filters = $bindable(),
    count,
    narrowed,
    onreset,
    phone,
    draft,
    onlyFavorites = $bindable(false),
    onedit
  }: FilterProps = $props();
  let searching = $state(false);
  let search: HTMLInputElement;
  let edit = $state<HTMLButtonElement>();
  export function focusEdit() {
    edit?.focus({ preventScroll: true });
  }
  const shortSort = $derived(
    {
      price: 'Цена',
      unit: 'За сотку',
      median: 'К медиане',
      change: 'Изменение',
      area: 'Площадь',
      code: 'Номер',
      feature: 'Признаки',
      checkpoint: 'До КПП',
      neighbors: 'Соседи'
    }[filters.sort.replace(/^-/, '')]
  );
  const ranges = [
    ['priceFrom', 'От', '₽'],
    ['priceTo', 'До', '₽'],
    ['areaFrom', 'От', 'сот.'],
    ['areaTo', 'До', 'сот.']
  ] as const;
  const id = $props.id();
  const checks = ['deal', 'resale', 'asphalt', 'paved'] as const;
  const labels = {
    deal: 'Сотка дешевле медианы',
    resale: 'Вторичная продажа',
    asphalt: 'Асфальт у участка',
    paved: 'Асфальт до КПП'
  };
  let more = $state(false);
  let trigger = $state<HTMLButtonElement>();
  let expand = $state<HTMLButtonElement>();
  let summary = $state<HTMLHeadingElement>();
  let counts = $derived(partCounts(rows, filters));
  const unitPrice = $derived(parseNumberField(filters.unitTo));
  const hiddenUnitError = $derived(!more && unitPrice.kind === 'invalid');
  const locationLabel = 'Расположение';
  let extras = $derived.by(() => {
    const items = [];
    if (unitPrice.kind === 'value') {
      items.push({
        key: 'unitTo',
        label: `Сотка до ${filters.unitTo} тыс. ₽`,
        remove: () => {
          filters.unitTo = '';
        }
      });
    }
    if (filters.type) {
      items.push({
        key: 'type',
        label: offerTypes.find(([value]) => value === filters.type)![1],
        remove: () => {
          filters.type = '';
        }
      });
    }
    for (const key of checks) {
      if (filters[key]) {
        items.push({
          key,
          label: labels[key],
          remove: () => {
            filters[key] = false;
          }
        });
      }
    }
    return items;
  });

  function skipSeparator(input: HTMLInputElement, action: string) {
    const pos = input.selectionStart;
    if (pos === null || pos !== input.selectionEnd) {
      return;
    }
    if (action === 'deleteContentBackward' && input.value[pos - 1] === '\u00a0') {
      input.setSelectionRange(pos - 1, pos - 1);
    }
    if (action === 'deleteContentForward' && input.value[pos] === '\u00a0') {
      input.setSelectionRange(pos + 1, pos + 1);
    }
  }

  function groupPrice(input: HTMLInputElement) {
    const text = input.value.trim().replace(/₽$/u, '').trimEnd();
    const field = parseNumberField(text, true);
    if (field.kind === 'invalid' || (field.kind === 'empty' && input.value.includes('₽'))) {
      return;
    }
    const formatted = field.kind === 'empty' ? '' : formatRubles(field.value);
    if (formatted === input.value) {
      return;
    }
    // При вставке и правке в середине сохраняем число цифр справа от курсора.
    const right = input.value
      .slice(input.selectionStart ?? input.value.length)
      .replace(/\D/gu, '').length;
    let pos = formatted.length;
    for (let left = formatted === '0' ? 0 : right; left && pos > 0;) {
      if (formatted[--pos] !== '\u00a0') {
        left--;
      }
    }
    input.value = formatted;
    input.setSelectionRange(pos, pos);
  }

  async function removeChip(
    button: HTMLButtonElement,
    remove: () => void,
    fallback?: HTMLButtonElement
  ) {
    const next = button.nextElementSibling ?? button.previousElementSibling;
    remove();
    await tick();
    (next instanceof HTMLButtonElement ? next : (fallback ?? edit ?? summary))?.focus();
  }
</script>

{#snippet field(key: Bound, prefix: string, label: string)}
  {const range = $derived(key !== 'unitTo')}
  {const price = $derived(isPrice(key))}
  <ui-number-field
    class={{ bound: range }}
    {@attach (node: HTMLElement) => syncNumberField(node, filters[key])}
  >
    <label>
      {#if !range}
        <span>Сотка, <span class="unit">тыс. ₽</span></span>
      {/if}
      <span class="entry">
        <span class="prefix">{prefix}</span>
        <input
          class="ui-input"
          id="{id}-{key}"
          type="text"
          inputmode={price ? 'numeric' : 'decimal'}
          data-integer={price ? '' : undefined}
          onbeforeinput={
            price ? (event) => skipSeparator(event.currentTarget, event.inputType) : undefined
          }
          oninputcapture={price ? (event) => groupPrice(event.currentTarget) : undefined}
          autocomplete="off"
          aria-label={label}
          bind:value={filters[key]}
        />
      </span>
    </label>
    <p class="ui-field-error" id="{id}-{key}-error" hidden>
      {price
        ? 'Введите целое число от нуля.'
        : range
          ? 'Введите число не меньше нуля.'
          : 'Введите число не меньше нуля, например 399,9.'}
    </p>
  </ui-number-field>
{/snippet}

{#snippet chip(value: string, label: string, remove: () => void, fallback?: HTMLButtonElement)}
  <button
    type="button"
    class="ui-btn ui-btn-sm ui-btn-primary ui-btn-soft"
    data-removable-chip
    {value}
    aria-label="Убрать: {label}"
    onclick={(event) => removeChip(event.currentTarget, remove, fallback)}
  >
    <span data-removable-chip-label>{label}</span>
    <span aria-hidden="true">×</span>
  </button>
{/snippet}

{#snippet searchField()}
  <label class="ui-input-icon">
    <SearchIcon />
    <input
      class="ui-input"
      type="search"
      autocomplete="off"
      placeholder="Номер участка"
      aria-label="Номер участка, код или кадастровый номер"
      bind:this={search}
      bind:value={filters.q}
    />
  </label>
{/snippet}

{#snippet sorting()}
  <div class="ui-select-wrap">
    {#if phone}
      <span aria-hidden="true">
        {shortSort}{#if shortSort === 'Цена'}<span class="long">{' участка'}</span>{/if}
        {filters.sort.startsWith('-') ? '↓' : '↑'}
      </span>
    {/if}
    <select class="ui-select" aria-label="Сортировка" bind:value={filters.sort}>
      {#each sortGroups as group (group.label)}
        <optgroup label={group.label}>
          {#each group.options as [value, label, descending] (value)}
            {#if descending}
              <option {value}>{label}</option>
              <option value="-{value}">{descending}</option>
            {:else}
              <option {value} aria-label="{label}, по возрастанию">{label} ↑</option>
              <option value="-{value}" aria-label="{label}, по убыванию">{label} ↓</option>
            {/if}
          {/each}
        </optgroup>
      {/each}
    </select>
  </div>
{/snippet}

<section aria-label="Фильтры" class={{ draft }}>
  {#if phone && !draft}
    <div class="toolbar">
      <button
        class="ui-btn ui-btn-outline"
        bind:this={edit}
        onclick={onedit}
        aria-haspopup="dialog"
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M1 4h3m4 0h7M1 12h7m4 0h3" />
          <circle cx="6" cy="4" r="2" />
          <circle cx="10" cy="12" r="2" />
        </svg>
        Фильтры
      </button>
      {@render sorting()}
      <button
        class="ui-btn ui-btn-outline"
        aria-label="Поиск по номеру"
        aria-expanded={searching || !!filters.q}
        onclick={async () => {
          searching = !searching || !!filters.q;
          await tick();
          if (searching) {
            search.focus();
          }
        }}
      >
        <SearchIcon />
      </button>
      <button
        class="ui-btn ui-btn-outline"
        aria-label="Только избранное"
        aria-pressed={onlyFavorites}
        onclick={() => (onlyFavorites = !onlyFavorites)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="m12 2 3.1 6.4 7 1-5.1 5 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5.1-5 7-1Z" />
        </svg>
      </button>
    </div>
    {#if searching || filters.q}{@render searchField()}{/if}
  {:else}
    {#if draft && !pagePart}<strong>Часть Шелково</strong>{/if}
    {#if !draft || !pagePart}
      <div class="bar">
        {#if !pagePart}
          <div class="parts" role="group" aria-label="Части Шелково">
            <button
              type="button"
              aria-pressed={!filters.parts.length}
              onclick={() => (filters.parts = [])}
            >
              Все <span>{counts.all}</span>
            </button>
            {#each PARCEL_PARTS as part (part)}
              {const selected = $derived(filters.parts.includes(part))}
              <button
                type="button"
                aria-pressed={selected}
                onclick={() =>
                  (filters.parts = selected
                    ? filters.parts.filter((p) => p !== part)
                    : [...filters.parts, part])
                }
              >
                <svg width="28" height="14" aria-hidden="true"><use href={`#buy-${part}`} /></svg>
                {partName(part)} <span>{counts[part]}</span>
              </button>
            {/each}
          </div>
        {/if}
        {#if !draft}{@render searchField()}{/if}
      </div>
    {/if}
    <div class="grid">
      <div class="number-range price" role="group" aria-labelledby="{id}-price-label">
        <span id="{id}-price-label">{draft ? 'Цена участка' : 'Цена'}, ₽</span>
        <div class="bounds">
          {@render field('priceFrom', 'от', 'Цена от, в рублях')}
          {@render field('priceTo', 'до', 'Цена до, в рублях')}
        </div>
      </div>
      <div class="number-range" role="group" aria-labelledby="{id}-area-label">
        <span id="{id}-area-label">Площадь, <span class="unit">сот.</span></span>
        <div class="bounds">
          {@render field('areaFrom', 'от', 'Площадь от, в сотках')}
          {@render field('areaTo', 'до', 'Площадь до, в сотках')}
        </div>
      </div>
      {#if draft}
        <div class="folds">
          <details>
            <summary>Расположение</summary>
            {#each features as feature (feature)}
              <label class="ui-checkbox">
                <input type="checkbox" value={feature} bind:group={filters.features} />
                {featureName(feature)}
              </label>
            {/each}
          </details>
          <details>
            <summary>Подъезд к участку</summary>
            {@render check('asphalt')}
            {@render check('paved')}
          </details>
          <details>
            <summary>Цена за сотку</summary>
            {@render field('unitTo', 'до', 'Цена сотки до, в тысячах рублей')}
          </details>
          <details>
            <summary>Дом и вторичная продажа</summary>
            {@render typeField()}
            {@render check('resale')}
          </details>
          <details>
            <summary>Цена ниже медианы</summary>
            {@render check('deal')}
          </details>
        </div>
      {:else}
        <ui-multi-select id="{id}-locations">
          <div class="ui-select-wrap">
            <button
              type="button"
              class="ui-select"
              bind:this={trigger}
              aria-expanded="false"
              aria-controls="{id}-locations-panel"
              {@attach (node) =>
                syncMultiSelectLabel(node, locationLabel, filters.features.map(featureName))
              }
            >
              {locationLabel}
            </button>
          </div>
          <fieldset
            class="ui-floating-surface"
            id="{id}-locations-panel"
            hidden
            onchange={(event) => {
              // При сбросе ui-multi-select отправляет одно событие от всей группы.
              if (event.target === event.currentTarget) filters.features = [];
            }}
          >
            <legend class="ui-visually-hidden">{locationLabel}</legend>
            {#each features as feature (feature)}
              <label class="ui-checkbox">
                <input type="checkbox" value={feature} bind:group={filters.features} />
                <span>{featureName(feature)}</span>
              </label>
            {/each}
            <div class="actions">
              <button type="button" class="ui-btn ui-btn-sm ui-btn-ghost" data-clear>
                Сбросить
              </button>
              <button type="button" class="ui-btn ui-btn-sm ui-btn-solid" data-done>Готово</button>
            </div>
          </fieldset>
        </ui-multi-select>
        <button
          class="ui-btn ui-btn-outline ui-btn-sm more"
          type="button"
          bind:this={expand}
          aria-controls="{id}-extra"
          aria-describedby={hiddenUnitError ? `${id}-unit-error` : undefined}
          aria-expanded={more}
          onclick={() => (more = !more)}
        >
          <svg
            aria-hidden="true"
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            stroke-width="1.4"
          >
            <path d="M1 4h3m4 0h7M1 12h7m4 0h3" />
            <circle cx="6" cy="4" r="2" />
            <circle cx="10" cy="12" r="2" />
          </svg>
          Ещё фильтры {#if extras.length}<span>{extras.length}</span>{/if}
        </button>
      {/if}
    </div>
    {#if hiddenUnitError && !draft}
      <p class="ui-field-error" id="{id}-unit-error">
        Цена сотки: введите число не меньше нуля, например 399,9.
      </p>
    {/if}
    {#if !draft}
      <div id="{id}-extra" class="grid extra" hidden={!more}>
        {@render field('unitTo', 'до', 'Цена сотки до, в тысячах рублей')}
        {@render typeField()}
        <div class="checks">
          {#each checks as key (key)}
            {@render check(key)}
          {/each}
        </div>
      </div>
    {/if}
  {/if}
  {#snippet check(key: (typeof checks)[number])}
    <label class="ui-checkbox">
      <input type="checkbox" bind:checked={filters[key]} />{labels[key]}
    </label>
  {/snippet}
  {#snippet typeField()}
    <div class="ui-select-wrap">
      <select
        class="ui-select ui-select-filter"
        aria-label="Тип предложения"
        bind:value={filters.type}
      >
        {#each offerTypes as [value, text] (value)}
          <option {value}>{text}</option>
        {/each}
      </select>
    </div>
  {/snippet}
  {#if
    filters.p ||
    filters.features.length ||
    ((!more || phone) && extras.length) ||
    (phone && !draft && (narrowed || hasConditions(filters)))
  }
    <div class="chips" role="group" aria-label="Выбранные фильтры">
      {#if phone && !draft}
        {#each filters.parts as part (part)}
          {@render chip(
            part,
            partName(part),
            () => (filters.parts = filters.parts.filter((p) => p !== part))
          )}
        {/each}
        {#each ranges as [key, prefix, unit] (key)}
          {#if filters[key]}
            {@render chip(key, `${prefix} ${filters[key]} ${unit}`, () => (filters[key] = ''))}
          {/if}
        {/each}
      {/if}
      {#if filters.p}
        {@render chip(filters.p, `Участок ${filters.p}`, () => (filters.p = ''))}
      {/if}
      {#each filters.features as feature (feature)}
        {@render chip(
          feature,
          featureName(feature),
          () => {
            filters.features = filters.features.filter((f) => f !== feature);
          },
          trigger
        )}
      {/each}
      {#if !more || phone}
        {#each extras as item (item.key)}
          {@render chip(item.key, item.label, item.remove, expand)}
        {/each}
      {/if}
      {#if phone && !draft}
        <button
          class="ui-btn ui-btn-sm ui-btn-ghost"
          onclick={() => {
            onreset();
            edit?.focus();
          }}
        >
          Сбросить всё
        </button>
      {/if}
    </div>
  {/if}
  {#if !phone}
    <div
      class={[
        'results',
        { wide: filters.sort.endsWith('change') || filters.sort.endsWith('checkpoint') }
      ]}
    >
      <div class="result-count">
        <h2 tabindex="-1" bind:this={summary} aria-live="polite">
          {quantity(count, ['участок', 'участка', 'участков'])}
        </h2>
        {#if narrowed || hasConditions(filters)}
          <button
            type="button"
            class="ui-btn ui-btn-sm ui-btn-ghost"
            onclick={async () => {
              onreset();
              await tick();
              summary?.focus();
            }}
          >
            Сбросить всё
          </button>
        {/if}
      </div>
      {@render sorting()}
    </div>
  {/if}
</section>

<style>
  section {
    --right-column: 14rem;
    container-type: inline-size;
    display: grid;
    gap: 0.875rem;
    font: 400 0.9375rem / 1.3 var(--font-body);
  }
  section [hidden] {
    display: none;
  }
  .bar,
  .parts,
  .checks,
  .chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }
  .bar {
    justify-content: space-between;
  }
  .bar > :last-child {
    flex: 0 1 var(--right-column);
  }
  .parts button {
    display: grid;
    grid-auto-flow: column;
    align-content: center;
    align-items: baseline;
    gap: 0.4375rem;
    min-block-size: var(--ui-control-height);
    padding: 0.25rem 0.75rem;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    background: var(--color-surface);
    color: var(--color-text);
    cursor: pointer;
  }
  .parts svg {
    align-self: center;
  }
  .parts span {
    color: var(--color-text-muted);
    font-weight: 400;
    font-variant-numeric: tabular-nums;
    font-size: 0.875em;
  }
  .parts button:hover {
    border-color: var(--color-primary);
  }
  .parts [aria-pressed='true'],
  .more[aria-expanded='true'] {
    font-weight: 600;
    background: var(--color-primary-soft);
    color: var(--color-primary);
    border-color: currentColor;
  }
  .grid {
    display: grid;
    grid-template-columns: minmax(20rem, 1.5fr) 1.5fr 1fr var(--right-column);
    gap: 0.75rem;
    align-items: start;
  }
  .price > span {
    min-inline-size: auto;
  }
  .price .bounds {
    flex-basis: 16rem;
  }
  .checks {
    grid-column: span 2;
    align-self: center;
    column-gap: 1.5rem;
  }
  .results {
    display: grid;
    align-items: center;
    grid-template-columns: 1fr var(--right-column);
    gap: 0.5rem;
    border-block-start: 1px solid var(--color-border);
    padding-block: 0.75rem;
  }
  .result-count {
    display: flex;
    min-block-size: calc(var(--ui-control-height) + 0.375rem);
    align-self: start;
    align-items: baseline;
    flex-wrap: wrap;
    column-gap: 0.875rem;
  }
  .results h2 {
    margin: 0;
    font: 700 1.5rem / var(--ui-control-height) var(--font-heading);
    letter-spacing: -0.015em;
  }
  @container (max-width: 66rem) {
    .grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @container (max-width: 41rem) {
    .number-range {
      grid-column: 1 / -1;
    }
  }
  @container (max-width: 36rem) {
    .extra > * {
      grid-column: 1 / -1;
    }
    .bar > :last-child {
      flex-basis: 100%;
    }
    .parts {
      display: grid;
      grid-template-columns: auto repeat(2, minmax(0, 1fr));
      flex-basis: 100%;
      gap: 0.375rem;
    }
    .parts button:first-child {
      grid-row: 1 / 3;
      align-self: stretch;
      grid-auto-flow: row;
      justify-items: center;
      min-inline-size: 2.75rem;
    }
    .parts button:not(:first-child) span {
      margin-inline-start: auto;
    }
    .parts button:not(:first-child) {
      grid-template-columns: auto 1fr auto;
      text-align: start;
    }
    .parts button {
      padding-inline: 0.375rem;
      gap: 0.25rem;
      font-size: 0.875rem;
    }
    .parts svg {
      inline-size: 1.55em;
    }
    .results {
      grid-template-columns: auto minmax(0, 1fr);
      row-gap: 0;
    }
    .results h2 {
      font-size: 1.1875rem;
    }
    .results:has(.result-count button) {
      grid-template-columns: minmax(0, 1fr);
      row-gap: 0.375rem;
    }
    .result-count {
      justify-content: space-between;
    }
    .results .ui-select-wrap {
      inline-size: min(100%, var(--right-column));
      justify-self: end;
    }
    .results:has(.result-count button) .ui-select-wrap {
      inline-size: 100%;
    }
  }
  @media (width >= 720px) {
    @container (36rem < width < 56rem) {
      .bar > :last-child {
        flex: 1 0 10rem;
      }
      .parts {
        flex: 4 1 auto;
        gap: 0.25rem;
      }
      .parts button {
        flex: auto;
        justify-content: center;
        padding-inline: 0.375rem;
        gap: 0.25rem;
        font-size: 0.875rem;
      }
      .parts svg {
        width: 1.25rem;
      }
    }
  }
  @container (max-width: 23rem) {
    .results.wide {
      grid-template-columns: minmax(0, 1fr);
      row-gap: 0.375rem;
    }
    .results.wide .ui-select-wrap {
      inline-size: 100%;
    }
  }
  @container (max-width: 22rem) {
    .grid {
      column-gap: 0.375rem;
    }
    .parts button {
      font-size: 0.8125rem;
      padding-inline: 0.1875rem;
      gap: 0.125rem;
    }
    .ui-select-wrap > .ui-select,
    .more {
      font-size: 0.875rem;
      padding-inline-start: 0.375rem;
    }
    .more {
      padding-inline-end: 0.375rem;
      gap: 0.25rem;
    }
    .ui-select-wrap > .ui-select {
      padding-inline-end: 1.5rem;
    }
    .ui-select-wrap::after {
      inset-inline-end: 0.625rem;
    }
  }
  .toolbar {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr) repeat(2, 2.75rem);
    gap: 0.375rem;
  }
  .toolbar button,
  .toolbar .ui-select-wrap {
    padding-inline: 0.5rem;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    background: var(--color-surface);
    color: var(--color-primary);
    font-size: 1rem;
    gap: 0.375rem;
  }
  .toolbar .ui-select-wrap {
    position: relative;
    display: grid;
    place-items: center;
    white-space: nowrap;
    padding: 0;
  }
  .toolbar .ui-select-wrap::after {
    display: none;
  }
  .toolbar select {
    position: absolute;
    inset: 0;
    width: 100%;
    opacity: 0;
  }
  .toolbar .ui-select-wrap:has(:focus-visible) {
    outline: 2px solid currentColor;
  }
  .toolbar button :global(svg) {
    width: 1.125rem;
    height: 1.125rem;
  }
  .toolbar svg {
    width: 1.125rem;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
  }
  .toolbar [aria-pressed='true'] svg {
    fill: currentColor;
  }
  .draft {
    gap: 0.25rem;
    font-size: 1rem;
  }
  .draft .parts {
    display: flex;
    justify-content: space-between;
    gap: 0;
    flex-basis: 100%;
  }
  .draft .parts button {
    display: block;
    padding-inline: 0.375rem;
    border: 0;
    font-size: 1rem;
    background: transparent;
  }
  .draft .parts [aria-pressed='true'] {
    background: var(--color-primary-soft);
  }
  .draft .parts :is(svg, span) {
    display: none;
  }
  .draft .grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 1rem;
    margin-top: 0.375rem;
  }
  .draft .number-range {
    display: grid;
    font-size: 1rem;
  }
  .draft .number-range > span {
    font-weight: 600;
  }
  .draft input {
    font-size: 1rem;
  }
  details {
    border-bottom: 1px solid var(--color-border);
  }
  summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 2.75rem;
    cursor: pointer;
  }
  summary::-webkit-details-marker {
    display: none;
  }
  summary::after {
    content: '';
    width: 0.4rem;
    height: 0.4rem;
    border: solid currentColor;
    border-width: 0 1px 1px 0;
    transform: rotate(45deg);
    margin-right: 0.375rem;
  }
  details[open] summary::after {
    transform: rotate(225deg);
  }
  @media (width < 720px) {
    section:not(.draft) {
      margin-bottom: 0.75rem;
      gap: 0.5rem;
    }
  }
  @container (width < 22rem) {
    .long {
      display: none;
    }
    .toolbar button,
    .toolbar .ui-select-wrap {
      font-size: 0.875rem;
    }
    .toolbar button {
      padding-inline: 0.25rem;
    }
  }
  @container (width < 18rem) {
    .toolbar {
      grid-template-columns: 1fr 1fr;
    }
  }
  @container (18rem <= width < 19rem) {
    .toolbar {
      gap: 0.25rem;
    }
    .toolbar button:first-child {
      gap: 0.25rem;
      padding-inline: 0.1875rem;
    }
  }
</style>
