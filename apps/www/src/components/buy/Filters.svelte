<script lang="ts">
  import { count as quantity } from '@shelkovo/format';
  import SearchIcon from '@shelkovo/ui/icons/system/Search.svelte';
  import { tick } from 'svelte';

  import { syncMultiSelectLabel } from '@/components/multi-select-element';
  import { syncNumberField } from '@/components/number-field-element';
  import { PARCEL_FEATURES, PARCEL_PARTS } from '@/lib/parcels/schema';

  import '@/components/multi-select.css';
  import '@/components/number-field.css';
  import '@/components/number-range.css';
  import '@/components/removable-chip.css';

  import { choices, partCounts, sorts } from './filters';
  import type { Bound, FilterProps } from './filters.types';
  import { featureName, partName } from './format';

  let { rows, filters = $bindable(), count, onreset }: FilterProps = $props();
  const id = $props.id();
  const selects = [
    ['movement', 'Последнее изменение цены'],
    ['type', 'Тип предложения'],
    ['status', 'Статус'],
    ['source', 'Источник']
  ] as const;
  const checks = [
    ['deal', 'Сотка дешевле медианы'],
    ['resale', 'Вторичная продажа']
  ] as const;
  let more = $state(false);
  let trigger = $state<HTMLButtonElement>();
  let expand = $state<HTMLButtonElement>();
  let counts = $derived(partCounts(rows, filters));
  const locationLabel = 'Расположение';
  let extras = $derived.by(() => {
    const items = [];
    if (filters.unitTo)
      items.push({
        key: 'unitTo',
        label: `Сотка до ${filters.unitTo} тыс. ₽`,
        remove: () => {
          filters.unitTo = '';
        }
      });
    for (const [key] of selects) {
      if (!filters[key]) continue;
      const label = choices[key].find(([value]) => value === filters[key])![1];
      items.push({
        key,
        label,
        remove: () => {
          filters[key] = '';
        }
      });
    }
    for (const [key, label] of checks) {
      if (filters[key])
        items.push({
          key,
          label,
          remove: () => {
            filters[key] = false;
          }
        });
    }
    return items;
  });

  async function removeChip(
    button: HTMLButtonElement,
    remove: () => void,
    fallback?: HTMLButtonElement
  ) {
    const next = button.nextElementSibling ?? button.previousElementSibling;
    remove();
    await tick();
    (next instanceof HTMLButtonElement ? next : fallback)?.focus();
  }
</script>

{#snippet field(key: Bound, prefix: string, label: string)}
  {@const range = key !== 'unitTo'}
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
          inputmode="decimal"
          autocomplete="off"
          aria-label={label}
          bind:value={filters[key]}
        />
      </span>
    </label>
    <p class="ui-field-error" id="{id}-{key}-error" hidden>
      {range ? 'Введите число не меньше нуля.' : 'Введите число не меньше нуля, например 399,9.'}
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
    <div class="number-range" role="group" aria-labelledby="{id}-price-label">
      <span id="{id}-price-label">Цена, <span class="unit">млн ₽</span></span>
      <div class="bounds">
        {@render field('priceFrom', 'от', 'Цена от, в миллионах рублей')}
        {@render field('priceTo', 'до', 'Цена до, в миллионах рублей')}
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
          >{locationLabel}</button
        >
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
        {#each PARCEL_FEATURES as feature (feature)}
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
  <div id="{id}-extra" class="grid extra" hidden={!more}>
    {@render field('unitTo', 'до', 'Цена сотки до, в тысячах рублей')}
    {#each selects as [key, label] (key)}
      <div class="ui-select-wrap">
        <select class="ui-select ui-select-filter" aria-label={label} bind:value={filters[key]}>
          {#each choices[key] as [value, text] (value)}
            <option {value}>{text}</option>
          {/each}
        </select>
      </div>
    {/each}
    <div class="checks">
      {#each checks as [key, label] (key)}
        <label class="ui-checkbox"
          ><input type="checkbox" bind:checked={filters[key]} />{label}</label
        >
      {/each}
    </div>
  </div>
  {#if filters.features.length || (!more && extras.length)}
    <div class="chips" role="group" aria-label="Выбранные фильтры">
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
  <div class="bar results">
    <div class="summary">
      <strong aria-live="polite">{quantity(count, ['участок', 'участка', 'участков'])}</strong>
      <button type="button" class="ui-btn ui-btn-sm ui-btn-ghost" onclick={onreset}
        >Сбросить всё</button
      >
    </div>
    <div class="ui-select-wrap">
      <select class="ui-select" aria-label="Сортировка" bind:value={filters.sort}>
        {#each sorts as [value, label] (value)}
          <option {value}>{label}</option>
        {/each}
      </select>
    </div>
  </div>
</section>

<style>
  section {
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
  .summary,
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
    flex: 0 1 16rem;
  }
  .parts button {
    min-block-size: 2.5rem;
    padding: 0.375rem 0.75rem;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-2xl);
    background: var(--color-surface);
    color: var(--color-text);
    cursor: pointer;
  }
  .parts span {
    font-variant-numeric: tabular-nums;
    font-size: 0.875em;
  }
  .parts button:hover {
    border-color: var(--color-primary);
  }
  .parts [aria-pressed='true'],
  .more[aria-expanded='true'] {
    background: var(--color-primary-soft);
    color: var(--color-primary);
    border-color: currentColor;
  }
  .grid {
    display: grid;
    grid-template-columns: 1.5fr 1.5fr 1fr minmax(11rem, 0.9fr);
    gap: 0.75rem;
    align-items: start;
  }
  .extra {
    grid-template-columns: 1.5fr 1fr 0.8fr 1fr 1.1fr;
  }
  .checks {
    grid-column: 1 / -1;
    column-gap: 1.5rem;
  }
  .more {
    min-block-size: 2.5rem;
  }
  .results {
    border-block-start: 1px solid var(--color-border);
    padding-block: 0.75rem;
  }
  .summary strong {
    font-size: 1.125rem;
  }
  @container (max-width: 66rem) {
    .grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .extra > ui-number-field {
      grid-column: 1 / -1;
    }
  }
  @container (max-width: 36rem) {
    .grid {
      grid-template-columns: minmax(0, 1fr);
    }
    .bar > :last-child {
      flex-basis: 100%;
    }
    .parts {
      gap: 0.375rem;
    }
    .parts button {
      padding-inline: 0.5rem;
    }
  }
  @media (any-pointer: coarse) {
    .parts button,
    .ui-btn {
      min-block-size: 2.75rem;
    }
  }
</style>
