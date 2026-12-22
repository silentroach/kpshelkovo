<script lang="ts">
  import { count, formatNumberUnitRu } from '@shelkovo/format';

  import { sortMetric } from './filters';
  import type { Sort } from './filters.types';
  import { featureName, money, numberLabel, partName } from './format';
  import Silhouette from './Silhouette.svelte';
  import type { BuyRow, BuySummary } from './types';

  let {
    rows,
    sort,
    ready,
    expanded = $bindable(),
    favorites,
    compared,
    onfavorite,
    oncompare,
    onsimilar
  }: {
    readonly rows: readonly BuySummary[];
    readonly sort: Sort;
    readonly ready: boolean;
    expanded?: string;
    readonly favorites: readonly string[];
    readonly compared: readonly string[];
    readonly onfavorite: (code: string) => void;
    readonly oncompare: (code: string) => void;
    readonly onsimilar: (row: BuySummary) => void;
  } = $props();

  const metric = $derived(sortMetric(sort));
  const headings = {
    change: 'Последнее изменение цены',
    median: 'К медиане',
    checkpoint: 'До КПП по прямой',
    neighbors: 'Соседи'
  };
  const signed = (amount: number) => `${amount > 0 ? '+' : ''}${money(amount)}`;
  const details = new WeakMap<BuySummary, Promise<BuyRow>>();
  function load(row: BuySummary) {
    const cached = details.get(row);
    if (cached) {
      return cached;
    }
    const request = import('./load-detail')
      .then(({ loadDetail }) => loadDetail(row))
      .catch((error) => {
        details.delete(row);
        throw error;
      });
    details.set(row, request);
    return request;
  }
  let retry = $state(0);
</script>

{#snippet indicator(row: BuySummary)}
  {#if metric === 'neighbors'}
    {count(row.scheme.neighborCount, ['сосед', 'соседа', 'соседей'])}
    <small>
      Общая граница: {formatNumberUnitRu(row.scheme.sharedBoundaryM, 'м', {
        maximumFractionDigits: 2
      })}
    </small>
  {:else if metric === 'checkpoint' && row.checkpoints.open}
    {formatNumberUnitRu(Math.round(row.checkpoints.open.meters), 'м')}
    <small>{row.checkpoints.open.name}</small>
  {:else if metric === 'change' && row.offer.source === 'developer' && row.offer.lastChange}
    {signed(row.offer.lastChange.amount)}
    <small>
      {formatNumberUnitRu(row.offer.lastChange.percent, '%', {
        maximumFractionDigits: 1,
        signDisplay: 'exceptZero'
      })}
    </small>
  {:else if metric === 'median' && row.comparison}
    {formatNumberUnitRu(row.comparison.percent, '%', {
      maximumFractionDigits: 1,
      signDisplay: 'exceptZero'
    })}
    <small>{signed(row.comparison.difference)}/сот.</small>
  {:else}
    —
  {/if}
{/snippet}

{#snippet heading(column: Sort, title: string)}
  {@const direction =
    sort === column ? 'ascending' : sort === `-${column}` ? 'descending' : undefined}
  <th scope="col" class={{ features: column === 'feature' }} aria-sort={direction}>
    {title}{#if direction}<span aria-hidden="true">
         {direction === 'ascending' ? '↑' : '↓'}
      </span>{/if}
  </th>
{/snippet}

<table aria-label="Участки в продаже">
  <thead>
    <tr>
      {@render heading('code', 'Участок')}
      {@render heading('feature', 'Особенности')}
      {@render heading('area', 'Площадь')}
      {@render heading('price', 'Цена')}
      {@render heading('unit', 'За сотку')}
      {#if metric}{@render heading(metric, headings[metric])}{/if}
      <th class="actions"></th>
    </tr>
  </thead>
  {#each rows as row (row.parcel.code)}
    {@const { parcel, offer } = row}
    {@const { code } = parcel}
    {@const label = numberLabel(row)}
    {@const open = expanded === code}
    <tbody>
      <tr class={['summary', { open }]}>
        <th scope="row">
          <div class="identity">
            <span class="shape" aria-hidden="true"><Silhouette {row} /></span>
            {#if ready}
              <button
                id={`offer-${code}`}
                class="toggle"
                aria-label={`Участок ${label}, ${partName(parcel.part)}`}
                aria-expanded={open}
                onclick={() => (expanded = open ? undefined : code)}
              >
                {label}
              </button>
            {:else}
              <span class="number">{label}</span>
            {/if}
            <span class="area" aria-hidden={ready}>
              <svg width="28" height="14" aria-hidden="true">
                <use href={`#buy-${parcel.part}`} />
              </svg>
              {partName(parcel.part)}
            </span>
          </div>
        </th>
        <td class="features">
          {parcel.features.map(featureName).join(' · ')}
          {#if offer.house}
            <strong>
              Дом{offer.house.areaM2 ? ` ${formatNumberUnitRu(offer.house.areaM2, 'м²')}` : ''}
            </strong>
          {/if}
          {#if offer.source === 'developer' && offer.secondarySale}
            <small>Вторичная продажа</small>
          {/if}
        </td>
        <td class="size">
          {parcel.areaM2
            ? formatNumberUnitRu(parcel.areaM2 / 100, 'сот.', { maximumFractionDigits: 2 })
            : '—'}
        </td>
        <td class="price">
          {#if offer.source === 'developer' && offer.status === 'reserved'}
            <span role="img" aria-label="Забронирован" title="Забронирован">
              <svg
                width="14"
                height="14"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
                aria-hidden="true"
              >
                <rect x="3" y="7" width="10" height="8" rx="2" /><path d="M5 7V4a3 3 0 0 1 6 0v3" />
              </svg>
            </span>
          {/if}
          {money(offer.price)}
          {#if offer.source === 'private'}
            <a class="ui-link" href={offer.url}>Частное объявление</a>
          {/if}
        </td>
        <td class="unit">
          {money(row.unitPrice)}{#if row.unitPrice !== undefined}<span>/сот.</span>{/if}
        </td>
        {#if metric}
          <td class="metric"><span>{headings[metric]}: </span>{@render indicator(row)}</td>
        {/if}
        <td class="actions">
          {#if ready}
            <div>
              <button
                aria-pressed={favorites.includes(code)}
                aria-label={`В избранное: ${code}`}
                title="Избранное"
                onclick={() => onfavorite(code)}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="m12 2 3.1 6.4 7 1-5.1 5 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5.1-5 7-1Z" />
                </svg>
              </button>
              <button
                aria-pressed={compared.includes(code)}
                aria-label={`К сравнению: ${code}`}
                title="Сравнить"
                onclick={() => oncompare(code)}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M3 9h6v12H3zM15 3h6v18h-6z" />
                </svg>
              </button>
              <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true">
                <path d="m6 9 6 6 6-6" />
              </svg>
            </div>
          {:else}
            <a class="ui-link" href={`/map/?p=${code}`}>На карте</a>
          {/if}
        </td>
      </tr>
      {#if open}
        <tr class="details">
          <td colspan={metric ? 7 : 6}>
            {#key retry}
              {#await Promise.all([load(row), import('./Details.svelte')])}
                <p role="status">Загружаем подробности…</p>
              {:then [detail, component]}
                {@const Details = component.default}
                <Details row={detail} onsimilar={() => onsimilar(row)} />
              {:catch}
                <p role="alert">Не удалось загрузить подробности.</p>
                <button class="ui-btn ui-btn-sm" onclick={() => retry++}>Повторить</button>
                <a class="ui-link" href={`/map/?p=${code}`}>На карте</a>
              {/await}
            {/key}
          </td>
        </tr>
      {/if}
    </tbody>
  {/each}
</table>

<style>
  table {
    width: 100%;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    overflow: clip;
    background: var(--color-surface);
    color: var(--color-text);
    border-collapse: separate;
    border-spacing: 0;
    font-variant-numeric: tabular-nums;
    line-height: 1.35;
  }
  thead th,
  .summary {
    text-align: right;
  }
  thead,
  small,
  .area {
    color: var(--color-text-muted);
  }
  thead th {
    background: var(--color-surface-muted);
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.045em;
    text-transform: uppercase;
    padding: 0.75rem 0.6rem;
  }
  th[aria-sort] {
    color: var(--color-primary);
  }
  th[aria-sort] span {
    font-size: 1rem;
    line-height: 1;
  }
  .summary .features,
  .unit {
    font-size: 0.875rem;
  }
  .summary > * {
    padding: 0.5rem 0.6rem;
    border-top: 1px solid var(--color-border);
  }
  tr > :where(:first-child) {
    padding-left: 1rem;
  }
  tr > :where(:last-child) {
    padding-right: 1rem;
  }
  thead th:first-child,
  .summary th,
  .features {
    text-align: left;
  }
  .summary {
    position: relative;
    font-size: 0.9375rem;
  }
  .open,
  .summary:has(.toggle:hover) {
    background: var(--color-primary-soft);
  }
  .identity,
  .actions div,
  .area {
    font-size: 0.8125rem;
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }
  .identity {
    flex-wrap: wrap;
  }
  .area {
    font-weight: 400;
    gap: 0.2rem;
  }
  .shape {
    width: 3rem;
  }
  .toggle,
  .actions button {
    cursor: pointer;
  }
  .actions button,
  .toggle,
  .number {
    color: var(--color-primary);
  }
  .toggle,
  .number {
    flex: 0 0 4ch;
    font-size: 1.0625rem;
    font-weight: 600;
    text-align: left;
    overflow-wrap: anywhere;
  }
  .toggle::after {
    content: '';
    position: absolute;
    inset: 0;
  }
  .actions button,
  .summary a,
  .price [role='img'] {
    position: relative;
  }
  .actions {
    width: 8.5rem;
  }
  .actions div {
    justify-content: flex-end;
    gap: 0.125rem;
  }
  .chevron {
    margin-left: 0.375rem;
    color: var(--color-text-muted);
    pointer-events: none;
  }
  .open .chevron {
    transform: rotate(180deg);
  }
  .actions button {
    display: grid;
    flex: none;
    place-items: center;
    width: 2.5rem;
    height: var(--buy-control-height);
    border-radius: var(--radius-lg);
  }
  .actions svg {
    width: 1.15rem;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linejoin: round;
    fill: none;
  }
  .actions button:hover {
    background: var(--color-primary-soft-2);
  }
  .actions [aria-pressed='true'] svg {
    fill: currentColor;
  }
  small,
  .features strong,
  .price a {
    display: block;
  }
  small,
  .price a {
    font-size: 0.8125rem;
    font-weight: 400;
  }
  .price {
    font-size: 1rem;
    font-weight: 600;
  }
  .price svg {
    display: inline-block;
    vertical-align: -0.1em;
  }
  .unit span,
  .metric span {
    display: none;
  }
  .details > td {
    padding: 0;
    border-top: 1px solid var(--color-border);
    text-align: left;
  }
  @container (width < 62rem) {
    table,
    tbody,
    .details,
    .details > td {
      display: block;
    }
    thead {
      position: absolute;
      clip-path: inset(50%);
      width: 1px;
      overflow: hidden;
    }
    .summary {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto auto;
      grid-template-areas: 'name price actions' 'features unit actions' 'size metric metric';
      gap: 0.25rem 0.6rem;
      align-items: center;
      padding: 0.75rem 1rem;
    }
    tbody + tbody {
      border-top: 1px solid var(--color-border);
    }
    .summary > * {
      padding: 0;
      border: 0;
    }
    .summary th {
      grid-area: name;
    }
    .actions {
      grid-area: actions;
      width: auto;
    }
    .features {
      grid-area: features;
    }
    .price {
      grid-area: price;
    }
    .unit {
      grid-area: unit;
    }
    .size {
      grid-area: size;
      text-align: left;
    }
    .metric {
      grid-area: metric;
    }
    .unit span,
    .metric span,
    .metric small {
      display: inline;
    }
    .metric small {
      margin-left: 0.4rem;
    }
  }
  @container (width < 36rem) {
    .summary {
      grid-template-columns: minmax(0, 1fr) auto;
      grid-template-areas: 'name actions' 'size price' 'features unit';
      gap: 0.1875rem 0.25rem;
      padding: 0.375rem 0.625rem 0.5rem;
    }
    .metric {
      grid-area: auto / 1 / auto / -1;
      text-align: left;
    }
    .size {
      font-weight: 600;
    }
    .identity {
      gap: 0.3rem;
    }
    .shape {
      width: 2.25rem;
    }
    .summary .features,
    .unit {
      font-size: 0.8125rem;
    }
    .features {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0.25rem 0.625rem;
    }
  }
  @container (width < 21rem) {
    .shape {
      width: 1.5rem;
    }
    .actions button {
      width: 2.25rem;
    }
    .area svg {
      width: 1.25rem;
    }
  }
</style>
