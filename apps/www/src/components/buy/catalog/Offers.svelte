<script lang="ts">
  import { count, formatNumberUnitRu } from '@shelkovo/format';

  import type { BuySummary } from '@/components/buy/data/types';
  import { distance, featureName, money, numberLabel, partName } from '@/components/buy/format';
  import Silhouette from '@/components/buy/parcel/Silhouette.svelte';
  import SelectionButtons from '@/components/buy/selection/SelectionButtons.svelte';
  import { offerPath } from '@/lib/parcels/offer-path';

  import DetailLoader from './DetailLoader.svelte';
  import { sortMetric } from './filters';
  import type { Sort } from './filters.types';

  let {
    rows,
    part,
    sort,
    ready,
    expanded = $bindable(),
    favorites,
    compared,
    onfavorite,
    oncompare,
    onopen,
    onsimilar
  }: {
    readonly rows: readonly BuySummary[];
    readonly part?: BuySummary['parcel']['part'];
    readonly sort: Sort;
    readonly ready: boolean;
    expanded?: string;
    readonly favorites: readonly string[];
    readonly compared: readonly string[];
    readonly onfavorite: (code: string) => void;
    readonly oncompare: (code: string) => void;
    readonly onopen?: (row: BuySummary, event: MouseEvent) => void;
    readonly onsimilar: (row: BuySummary) => void;
  } = $props();

  const metric = $derived(sortMetric(sort));
  const headings = {
    change: 'Последнее изменение цены',
    median: 'К медиане',
    checkpoint: 'До КПП по дороге',
    neighbors: 'Соседи'
  };
  const signed = (amount: number) => `${amount > 0 ? '+' : ''}${money(amount)}`;
</script>

{#snippet indicator(row: BuySummary)}
  {#if metric === 'neighbors'}
    {count(row.scheme.neighborCount, ['сосед', 'соседа', 'соседей'])}
    <small>
      Общая граница:
      {formatNumberUnitRu(row.scheme.sharedBoundaryM, 'м', {
        maximumFractionDigits: 2
      })}
    </small>
  {:else if metric === 'checkpoint' && row.checkpoints.open}
    {distance(row.checkpoints.open.meters)}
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
  {const direction = $derived(
    sort === column ? 'ascending' : sort === `-${column}` ? 'descending' : undefined
  )}
  <th scope="col" class={{ features: column === 'feature' }} aria-sort={direction}>
    {title}{#if direction}
      <span aria-hidden="true"> {direction === 'ascending' ? '↑' : '↓'}</span>
    {/if}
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
    {const { parcel, offer } = $derived(row)}
    {const { code } = $derived(parcel)}
    {const label = $derived(numberLabel(row))}
    {const open = $derived(expanded === code)}
    <tbody>
      <tr class={['summary', { open }]}>
        <th scope="row">
          <div class="identity">
            <span class="shape" aria-hidden="true"><Silhouette {row} /></span>
            {#if ready}
              <button
                id={`offer-${code}`}
                class="toggle"
                aria-label={
                  part ? `Участок ${label}` : `Участок ${label}, ${partName(parcel.part)}`
                }
                aria-expanded={onopen ? undefined : open}
                aria-haspopup={onopen ? 'dialog' : undefined}
                onclick={(event) =>
                  onopen ? onopen(row, event) : (expanded = open ? undefined : code)
                }
              >
                {label}
              </button>
            {:else}
              <a class="number ui-link" href={offerPath(code)}>{label}</a>
            {/if}
            {#if !part}
              <span class="area" aria-hidden={ready}>
                <svg width="28" height="14" aria-hidden="true">
                  <use href={`#buy-${parcel.part}`} />
                </svg>
                {partName(parcel.part)}
              </span>
            {/if}
          </div>
        </th>
        <td
          class={[
            'features',
            { separated: row.unitPrice !== undefined && !!parcel.features.length }
          ]}
        >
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
          {#if parcel.areaM2}
            {formatNumberUnitRu(parcel.areaM2 / 100, 'сот.', { maximumFractionDigits: 2 })}
          {:else}
            <span class="missing">Площадь не указана</span><span class="dash">—</span>
          {/if}
        </td>
        <td class="price">
          <span class="amount">
            {#if offer.source === 'developer' && offer.status === 'reserved'}
              <span role="img" aria-label="Забронирован" title="Забронирован">
                <svg
                  width="0.875em"
                  height="0.875em"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.6"
                  aria-hidden="true"
                >
                  <rect x="3" y="7" width="10" height="8" rx="2" />
                  <path d="M5 7V4a3 3 0 0 1 6 0v3" />
                </svg>
              </span>
            {/if}
            {money(offer.price)}
          </span>
          {#if offer.source === 'private'}
            <a class="ui-link" href={offer.url}>Частное объявление</a>
          {/if}
        </td>
        <td class={['unit', { unavailable: row.unitPrice === undefined }]}>
          {money(row.unitPrice)}{#if row.unitPrice !== undefined}<span>/сот.</span>{/if}
        </td>
        {#if metric}
          <td class="metric"><span>{headings[metric]}: </span>{@render indicator(row)}</td>
        {/if}
        <td class="actions">
          {#if ready}
            <div>
              <SelectionButtons {code} {favorites} {compared} {onfavorite} {oncompare} />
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
            <DetailLoader {row} {onsimilar} />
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
  .toggle {
    cursor: pointer;
  }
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
  .summary a {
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
  .actions svg {
    width: 1.15rem;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linejoin: round;
    fill: none;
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
  .amount {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
  }
  .amount [role='img'] {
    position: relative;
    display: flex;
    color: var(--color-text-muted);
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
  .missing {
    display: none;
  }
  @media (width >= 720px) {
    @container (width < 62rem) {
      .summary {
        grid-template-columns: minmax(0, 1fr) auto auto auto;
        grid-template-areas: 'name size price actions' 'features features unit actions';
        column-gap: 1.25rem;
        row-gap: 0;
        padding-block: 0.5rem;
      }
      .shape {
        width: 2.75rem;
      }
      .features {
        padding-left: 3.15rem;
      }
      .summary:has(.metric) {
        grid-template-areas: 'name size price actions' 'features features unit actions' 'metric metric metric actions';
      }
    }
  }
  @media (width < 720px) {
    .missing {
      display: inline;
    }
    .dash,
    .unavailable,
    .size:has(.missing)::before {
      display: none;
    }
    table {
      margin-inline: -1rem;
      width: calc(100% + 2rem);
      border-inline: 0;
      border-radius: 0;
    }
    .summary {
      display: flex;
      flex-wrap: wrap;
      align-content: center;
      align-items: baseline;
      text-align: left;
      gap: 0.125rem 0.25rem;
      min-height: 6rem;
      padding: 0.5rem 3.875rem 0.5rem 5.375rem;
      overflow-wrap: anywhere;
      scroll-margin-bottom: 5rem;
    }
    .summary:has(.actions :global([aria-pressed='true'])) {
      background: var(--color-primary-soft-2);
    }
    .summary th,
    .metric {
      flex-basis: 100%;
    }
    .area svg,
    .chevron {
      display: none;
    }
    .area,
    .toggle,
    .number {
      font-size: 0.9375rem;
    }
    .toggle,
    .number {
      flex-basis: auto;
    }
    .shape,
    .actions {
      position: absolute;
      top: 50%;
      transform: translateY(-50%);
    }
    .shape {
      left: 1rem;
      width: 3.5rem;
    }
    .price {
      font-size: 1.25rem;
    }
    .size {
      order: 1;
      font-size: 1rem;
    }
    .size::before,
    .separated::before {
      content: '· ';
    }
    .unit,
    .summary .features {
      color: var(--color-text-muted);
      font-size: 0.875rem;
    }
    .summary::after {
      content: '';
      flex-basis: 100%;
      order: 2;
      margin-block: -0.0625rem;
    }
    .unit {
      order: 3;
    }
    .features {
      order: 4;
      flex: 1 1 6rem;
    }
    .metric {
      order: 5;
    }
    .actions {
      right: 1rem;
      width: 2.75rem;
      overflow-wrap: normal;
    }
    .actions div {
      flex-direction: column;
      gap: 0;
    }
  }
  @media (width < 370px) {
    .summary {
      padding-left: 4rem;
    }
    .shape {
      width: 2.5rem;
    }
    .price {
      font-size: 1.125rem;
    }
  }
</style>
