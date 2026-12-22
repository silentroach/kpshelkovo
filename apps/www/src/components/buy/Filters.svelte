<script lang="ts">
  import { count as quantity } from '@shelkovo/format';
  import SearchIcon from '@shelkovo/ui/icons/system/Search.svelte';
  import { tick } from 'svelte';

  import { syncMultiSelectLabel } from '@/components/multi-select-element';
  import { parseNumberField } from '@/components/number-field';
  import { syncNumberField } from '@/components/number-field-element';
  import { PARCEL_PARTS } from '@/lib/parcels/schema';

  import '@/components/multi-select.css';
  import '@/components/number-field.css';
  import '@/components/number-range.css';
  import '@/components/removable-chip.css';

  import {
    formatRubles,
    hasConditions,
    isPrice,
    offerTypes,
    partCounts,
    sortGroups
  } from './filters';
  import type { Bound, FilterProps } from './filters.types';
  import { featureName, partName } from './format';

  let { rows, features, filters = $bindable(), count, narrowed, onreset }: FilterProps = $props();
  const id = $props.id();
  const checks = [
    ['deal', 'Сотка дешевле медианы'],
    ['resale', 'Вторичная продажа']
  ] as const;
  let more = $state(false);
  let trigger = $state<HTMLButtonElement>();
  let expand = $state<HTMLButtonElement>();
  let summary: HTMLHeadingElement;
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
    for (const [key, label] of checks) {
      if (filters[key]) {
        items.push({
          key,
          label,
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
    (next instanceof HTMLButtonElement ? next : (fallback ?? summary)).focus();
  }
</script>

{#snippet field(key: Bound, prefix: string, label: string)}
  {@const range = key !== 'unitTo'}
  {@const price = isPrice(key)}
  <ui-number-field class:bound={range} {@attach (node) => syncNumberField(node, filters[key])}>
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
          onbeforeinput={price
            ? (event) => skipSeparator(event.currentTarget, event.inputType)
            : undefined}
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

<section aria-label="Фильтры">
  <div class="bar">
    <div class="parts" role="group" aria-label="Части Шелково">
      <button
        type="button"
        aria-pressed={!filters.parts.length}
        onclick={() => (filters.parts = [])}
      >
        Все <span>{counts.all}</span>
      </button>
      {#each PARCEL_PARTS as part (part)}
        {@const selected = filters.parts.includes(part)}
        <button
          type="button"
          aria-pressed={selected}
          onclick={() =>
            (filters.parts = selected
              ? filters.parts.filter((p) => p !== part)
              : [...filters.parts, part])}
        >
          <svg width="28" height="14" aria-hidden="true"><use href={`#buy-${part}`} /></svg>
          {partName(part)} <span>{counts[part]}</span>
        </button>
      {/each}
    </div>
    <label class="ui-input-icon">
      <SearchIcon />
      <input
        class="ui-input"
        type="search"
        autocomplete="off"
        placeholder="Номер участка"
        aria-label="Номер участка, код или кадастровый номер"
        bind:value={filters.q}
      />
    </label>
  </div>
  <div class="grid">
    <div class="number-range price" role="group" aria-labelledby="{id}-price-label">
      <span id="{id}-price-label">Цена, ₽</span>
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
    <ui-multi-select id="{id}-locations">
      <div class="ui-select-wrap">
        <button
          type="button"
          class="ui-select"
          bind:this={trigger}
          aria-expanded="false"
          aria-controls="{id}-locations-panel"
          {@attach (node) =>
            syncMultiSelectLabel(node, locationLabel, filters.features.map(featureName))}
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
          <button type="button" class="ui-btn ui-btn-sm ui-btn-ghost" data-clear>Сбросить</button>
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
        <path d="M1 4h3m4 0h7M1 12h7m4 0h3" /><circle cx="6" cy="4" r="2" /><circle
          cx="10"
          cy="12"
          r="2"
        />
      </svg>
      Ещё фильтры {#if extras.length}<span>{extras.length}</span>{/if}
    </button>
  </div>
  {#if hiddenUnitError}
    <p class="ui-field-error" id="{id}-unit-error">
      Цена сотки: введите число не меньше нуля, например 399,9.
    </p>
  {/if}
  <div id="{id}-extra" class="grid extra" hidden={!more}>
    {@render field('unitTo', 'до', 'Цена сотки до, в тысячах рублей')}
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
    <div class="checks">
      {#each checks as [key, label] (key)}
        <label class="ui-checkbox">
          <input type="checkbox" bind:checked={filters[key]} />{label}
        </label>
      {/each}
    </div>
  </div>
  {#if filters.p || filters.features.length || (!more && extras.length)}
    <div class="chips" role="group" aria-label="Выбранные фильтры">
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
      {#if !more}
        {#each extras as item (item.key)}
          {@render chip(item.key, item.label, item.remove, expand)}
        {/each}
      {/if}
    </div>
  {/if}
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
            summary.focus();
          }}
        >
          Сбросить всё
        </button>
      {/if}
    </div>
    <div class="ui-select-wrap">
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
  </div>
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
    min-block-size: var(--buy-control-height);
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
    grid-template-columns: 1.5fr 1.5fr 1fr var(--right-column);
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
    min-block-size: calc(var(--buy-control-height) + 0.375rem);
    align-self: start;
    align-items: baseline;
    flex-wrap: wrap;
    column-gap: 0.875rem;
  }
  .results h2 {
    margin: 0;
    font: 700 1.5rem / var(--buy-control-height) var(--font-heading);
    letter-spacing: -0.015em;
  }
  @container (max-width: 66rem) {
    .grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @container (max-width: 36rem) {
    .number-range,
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
</style>
