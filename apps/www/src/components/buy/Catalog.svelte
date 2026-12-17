<script lang="ts">
  import { count } from '@shelkovo/format';
  import { onMount, tick } from 'svelte';

  import Compare from './Compare.svelte';
  import {
    availableFeatures,
    defaultFilters,
    readFilters,
    selectRows,
    writeFilters
  } from './filters';
  import Filters from './Filters.svelte';
  import { money, numberLabel, partName } from './format';
  import Median from './Median.svelte';
  import Offers from './Offers.svelte';
  import type { BuySummary } from './types';

  let { rows }: { readonly rows: readonly BuySummary[] } = $props();
  let ready = $state(false);
  let filters = $state(defaultFilters());
  let favorites = $state<string[]>([]);
  let compared = $state<string[]>([]);
  let onlyFavorites = $state(false);
  let expanded = $state<string>();
  let origin = $state.raw<BuySummary>();
  let comparison = $state<ReturnType<typeof Compare>>();
  let heading: HTMLElement;
  let back = $state<HTMLButtonElement>();

  const previous: {
    filters: typeof filters;
    onlyFavorites: boolean;
    origin?: BuySummary;
    expanded: string;
  }[] = [];

  const summary = $derived.by(() => {
    if (!rows.length) return 'В каталоге пока нет предложений.';

    let minPrice: number | undefined;
    let minUnitPrice: number | undefined;
    for (const { offer, unitPrice } of rows) {
      if (offer.house) continue;
      if (offer.price !== undefined && (minPrice === undefined || offer.price < minPrice))
        minPrice = offer.price;
      if (unitPrice !== undefined && (minUnitPrice === undefined || unitPrice < minUnitPrice))
        minUnitPrice = unitPrice;
    }

    const total = count(rows.length, ['предложение', 'предложения', 'предложений']);
    const prices = [];
    if (minPrice !== undefined) prices.push(`от ${money(minPrice)} за участок`);
    if (minUnitPrice !== undefined) prices.push(`от ${money(minUnitPrice)} за сотку`);
    return `В каталоге ${total}.${prices.length ? ` Цены ${prices.join(' и ')}.` : ''}`;
  });

  const features = $derived(availableFeatures(rows));
  const pool = $derived.by(() => {
    const codes = origin?.comparison?.codes;
    return rows.filter(
      ({ parcel }) =>
        (!codes || codes.includes(parcel.code)) &&
        (!onlyFavorites || favorites.includes(parcel.code))
    );
  });
  const result = $derived(selectRows(pool, filters));

  onMount(() => {
    const params = new URLSearchParams(location.search);
    filters = readFilters(params, features);
    const code = params.get('similar');
    origin = rows.find((row) => row.comparison && row.parcel.code === code);
    ready = true;
  });

  $effect(() => {
    if (!ready) return;
    const params = writeFilters(filters);
    if (origin) params.set('similar', origin.parcel.code);
    const url = new URL(location.href);
    const compare = url.searchParams.get('compare');
    if (compare) params.set('compare', compare);
    url.search = params.toString();
    if (url.href !== location.href) history.replaceState(history.state, '', url);
  });

  function reset() {
    filters = defaultFilters();
    onlyFavorites = false;
    origin = undefined;
    expanded = undefined;
    previous.length = 0;
  }

  async function similar(row: BuySummary) {
    previous.push({ filters, onlyFavorites, origin, expanded: row.parcel.code });
    origin = row;
    expanded = undefined;
    filters = defaultFilters();
    onlyFavorites = false;
    await tick();
    back?.focus();
    back?.scrollIntoView({ block: 'center' });
  }

  async function restore() {
    const last = previous.pop();
    filters = last?.filters ?? defaultFilters();
    expanded = last?.expanded ?? origin?.parcel.code;
    origin = last?.origin;
    onlyFavorites = last?.onlyFavorites ?? false;
    await tick();
    const target = document.getElementById(`offer-${expanded}`) ?? heading;
    target.focus();
    target.scrollIntoView({ block: 'center' });
  }
</script>

<div class="catalog">
  <div class="ui-page-header title">
    <div class="intro">
      <h1 class="ui-page-title" tabindex="-1" bind:this={heading}>Участки в продаже в Шелково</h1>
      <p>{summary}</p>
      <p>
        Участки с генпланов на карте:
        <a class="ui-link" href="/map/?l=shr">Шелково Ривер</a>,
        <a class="ui-link" href="/map/?l=shf">Шелково Форест</a>,
        <a class="ui-link" href="/map/?l=shv">Шелково Вилладж</a>,
        <a class="ui-link" href="/map/?l=shp">Шелково Парк</a>.
      </p>
    </div>
    {#if ready}
      <button
        class="ui-btn ui-btn-md ui-btn-outline"
        aria-pressed={onlyFavorites}
        onclick={() => (onlyFavorites = !onlyFavorites)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="m12 2 3.1 6.4 7 1-5.1 5 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5.1-5 7-1Z" />
        </svg>
        Избранное <span>{favorites.length}</span>
      </button>
    {/if}
  </div>
  {#if ready}
    {#if origin}
      <div class="similar">
        <button class="ui-btn ui-btn-outline ui-btn-sm" bind:this={back} onclick={restore}
          >← Назад</button
        >
        <h2 class="ui-card-title">
          Похожие на {numberLabel(origin)} ({partName(origin.parcel.part)})
        </h2>
        <Median row={origin} />
      </div>
    {/if}
    <Filters
      rows={pool}
      {features}
      bind:filters
      count={result.rows.length}
      narrowed={onlyFavorites || !!origin}
      onreset={reset}
    />
  {/if}
  {#if result.rows.length}
    <Offers
      rows={result.rows}
      sort={filters.sort}
      {ready}
      {favorites}
      {compared}
      bind:expanded
      onfavorite={(code) => comparison?.toggleFavorite(code)}
      oncompare={(code) => comparison?.toggleCompare(code)}
      onsimilar={similar}
    />
  {:else}
    <div class="empty">
      <h2 class="ui-card-title">
        {onlyFavorites && !favorites.length
          ? 'В избранном пока нет участков'
          : (result.error ?? 'Подходящих участков нет')}
      </h2>
      {#if onlyFavorites && !favorites.length}
        <p>Чтобы добавить участок в избранное, нажмите на звёздочку в его строке.</p>
      {/if}
      {#if result.nearest}
        {@const row = result.nearest}
        <p>
          Ближайший по цене вариант:
          <a href={`/map/?p=${row.parcel.code}`}>{numberLabel(row)} ({partName(row.parcel.part)})</a
          >
          за {money(row.offer.price)}. Это на {money(result.excess)} выше бюджета.
        </p>
      {/if}
      {#if ready}
        <button
          class="ui-btn ui-btn-md ui-btn-outline"
          onclick={() => {
            reset();
            heading.focus();
          }}>Вернуть все участки</button
        >
      {/if}
    </div>
  {/if}
  {#if ready}
    <Compare {rows} bind:this={comparison} bind:favorites bind:compared />
  {/if}
</div>

<style>
  .catalog {
    --buy-control-height: 2rem;
    container-type: inline-size;
    padding-inline: var(--page-content-inset);
    padding-bottom: 2rem;
  }
  @media (any-pointer: coarse) {
    .catalog {
      --buy-control-height: 2.75rem;
    }
  }
  .catalog :global(:is(.ui-btn, .ui-input, .ui-select, .ui-checkbox, .ui-pill)) {
    min-block-size: var(--buy-control-height);
    padding-block: 0.25rem;
  }
  .title {
    padding-inline: 0;
    padding-bottom: 1.5rem;
  }
  .title,
  .similar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.75rem;
  }
  .intro {
    display: grid;
    gap: 0.5rem;
    margin-right: auto;
  }
  .intro a {
    white-space: nowrap;
  }
  .title button {
    color: var(--color-primary);
    padding-inline: 0.75rem;
  }
  .title svg {
    width: 1.125rem;
    height: 1.125rem;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.75;
    stroke-linejoin: round;
  }
  .title span {
    min-width: 1.25rem;
    padding: 0.125rem 0.25rem;
    border-radius: var(--radius-sm);
    background: var(--color-primary-soft);
    font-variant-numeric: tabular-nums;
  }
  .title [aria-pressed='true'] {
    color: var(--color-primary);
    border-color: currentColor;
    background: var(--color-primary-soft);
  }
  .similar {
    margin-bottom: 1rem;
  }
  .empty {
    display: grid;
    justify-items: center;
    text-align: center;
    gap: 1rem;
    padding: 2rem 0;
  }
  @container (width < 46rem) {
    .title {
      gap: 0.5rem;
      padding-bottom: 0.875rem;
    }
    .intro {
      width: 100%;
    }
    h1 {
      font-size: clamp(1.75rem, 9.5cqi, 2.125rem);
    }
    .title button {
      padding-inline: 0.375rem;
      gap: 0.25rem;
    }
  }
</style>
