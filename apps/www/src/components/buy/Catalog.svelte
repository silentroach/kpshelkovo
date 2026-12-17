<script lang="ts">
  import { onMount, tick } from 'svelte';

  import Compare from './Compare.svelte';
  import { defaultFilters, readFilters, selectRows, sortMetric, writeFilters } from './filters';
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
    filters = readFilters(params);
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
    <h1 class="ui-page-title" tabindex="-1" bind:this={heading}>Участки в продаже</h1>
    {#if ready}
      <button
        class="ui-btn ui-btn-md ui-btn-outline"
        aria-pressed={onlyFavorites}
        onclick={() => (onlyFavorites = !onlyFavorites)}>Избранное · {favorites.length}</button
      >
      <button
        class="ui-btn ui-btn-md ui-btn-solid"
        disabled={compared.length < 2}
        aria-haspopup="dialog"
        aria-controls="buy-compare"
        onclick={(event) => comparison?.open(event)}>Сравнить · {compared.length}</button
      >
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
    <Filters rows={pool} bind:filters count={result.rows.length} onreset={reset} />
  {/if}
  {#if result.rows.length}
    <Offers
      rows={result.rows}
      metric={sortMetric(filters.sort)}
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
          : 'Подходящих участков нет'}
      </h2>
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
    container-type: inline-size;
    padding-inline: var(--page-content-inset);
    padding-bottom: 2rem;
  }
  .title {
    padding-inline: 0;
  }
  .title,
  .similar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.75rem;
  }
  h1 {
    margin-right: auto;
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
    h1 {
      width: 100%;
    }
    .title button {
      flex: auto;
      padding-inline: 0.5rem;
    }
  }
</style>
