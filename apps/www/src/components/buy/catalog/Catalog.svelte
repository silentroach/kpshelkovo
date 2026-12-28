<script lang="ts">
  import { count, formatNumberUnitRu } from '@shelkovo/format';
  import { onMount, tick } from 'svelte';

  import type { BuySummary } from '@/components/buy/data/types';
  import { featureName, money, numberLabel, partName } from '@/components/buy/format';
  import Compare from '@/components/buy/selection/Compare.svelte';
  import { replaceComparison } from '@/components/buy/selection/selection';
  import SelectionButtons from '@/components/buy/selection/SelectionButtons.svelte';
  import { normalizeSearchHighlightQuery } from '@/lib/search/highlight';

  import { catalogHistory, type CatalogEntry } from './catalog-history';
  import DetailLoader from './DetailLoader.svelte';
  import {
    availableFeatures,
    catalogLink,
    defaultFilters,
    hasConditions,
    partCounts,
    readFilters,
    selectRows,
    writeFilters
  } from './filters';
  import Filters from './Filters.svelte';
  import MapAction from './MapAction.svelte';
  import Median from './Median.svelte';
  import Offers from './Offers.svelte';
  import { overview } from './overview';

  let {
    rows: snapshot,
    part
  }: {
    readonly rows: readonly BuySummary[];
    readonly part?: BuySummary['parcel']['part'];
  } = $props();
  const rows = $derived(part ? snapshot.filter(({ parcel }) => parcel.part === part) : snapshot);
  let ready = $state(false);
  let phone = $state(false);
  let navigation: ReturnType<typeof catalogHistory>;
  let detail = $state.raw<BuySummary>();
  let focusScreenTitle = false;
  let draft = $state<typeof filters>();
  let apply = false;
  let screen = $state<HTMLDialogElement>();
  let detailScroll = 0;
  let filters = $state(defaultFilters());
  let favorites = $state<string[]>([]);
  let compared = $state<string[]>([]);
  let onlyFavorites = $state(false);
  let expanded = $state<string>();
  let origin = $state.raw<BuySummary>();
  let comparison = $state<ReturnType<typeof Compare>>();
  let heading: HTMLElement;
  let back = $state<HTMLButtonElement>();
  let controls = $state<ReturnType<typeof Filters>>();

  const previous: {
    filters: typeof filters;
    onlyFavorites: boolean;
    origin?: BuySummary;
    expanded: string;
  }[] = [];

  const summary = $derived(overview(rows).summary);
  const features = $derived(availableFeatures(rows));
  function selection(source: readonly BuySummary[]) {
    const codes = origin?.comparison?.codes ?? origin?.similarCodes;
    return source.filter(
      ({ parcel }) =>
        (!codes || codes.includes(parcel.code)) &&
        (!onlyFavorites || favorites.includes(parcel.code))
    );
  }
  const pool = $derived(selection(rows));
  const result = $derived(selectRows(pool, filters));
  const preview = $derived(draft && selectRows(pool, draft));
  const alternatives = $derived(
    part && !result.rows.length && !result.error ? partCounts(selection(snapshot), filters).all : 0
  );
  const localFavorites = $derived(
    part ? rows.filter(({ parcel }) => favorites.includes(parcel.code)).length : favorites.length
  );

  function readLocation() {
    const params = new URLSearchParams(location.search);
    filters = readFilters(params, features, part);
    onlyFavorites = params.get('favorites') === '1';
    const code = params.get('similar');
    origin = rows.find(
      (row) => row.parcel.code === code && (row.comparison || row.similarCodes?.length)
    );
  }

  onMount(() => {
    const media = window.matchMedia('(width < 720px)');
    navigation = catalogHistory(revisit);
    const resize = () => {
      phone = media.matches;
      if (!phone && (draft || detail)) {
        history.back();
      }
      if (phone) {
        expanded = undefined;
      }
    };
    resize();
    media.addEventListener('change', resize);
    readLocation();
    ready = true;
    return () => {
      media.removeEventListener('change', resize);
      navigation.destroy();
    };
  });

  const isPointerActivation = (event?: MouseEvent) =>
    typeof PointerEvent !== 'undefined' &&
    event instanceof PointerEvent &&
    event.isTrusted &&
    event.detail > 0 &&
    ['touch', 'mouse', 'pen'].includes(event.pointerType);

  function openDetail(row: BuySummary, event?: MouseEvent) {
    navigation.open({ code: row.parcel.code, index: result.rows.indexOf(row) });
    focusScreenTitle = isPointerActivation(event);
    detailScroll = 0;
    detail = row;
  }

  function edit(event: MouseEvent) {
    navigation.open('filters');
    focusScreenTitle = isPointerActivation(event);
    draft = $state.snapshot(filters);
  }

  function closeScreen() {
    history.back();
  }

  async function revisit(target: CatalogEntry) {
    comparison?.restoreDialog(target.screen === 'compare');
    const fromDetail = detail;
    const fromFilters = !!draft;
    readLocation();
    if (apply && draft) {
      filters = draft;
    }
    apply = false;
    replaceComparison(compared);
    detailScroll = target.scroll ?? 0;
    detail =
      phone && target.screen === 'detail'
        ? rows.find((row) => row.parcel.code === target.code)
        : undefined;
    draft = phone && target.screen === 'filters' ? $state.snapshot(filters) : undefined;
    expanded = !phone && target.screen === 'detail' ? target.code : undefined;
    await tick();
    if (detail || draft) {
      return;
    }
    if (fromFilters) {
      controls?.focusEdit();
    } else if (target.code && (fromDetail || expanded)) {
      const fallback = result.rows[Math.min(target.index ?? 0, result.rows.length - 1)];
      const button =
        document.getElementById(`offer-${target.code}`) ??
        document.getElementById(`offer-${fallback?.parcel.code}`) ??
        document.getElementById('buy-empty');
      button?.focus({ preventScroll: true });
      if (button && target.top !== undefined) {
        window.scrollBy({
          top: button.getBoundingClientRect().top - target.top,
          behavior: 'instant'
        });
      }
    } else if (!target.code && target.nested && fromDetail) {
      back?.focus();
      back?.scrollIntoView({ block: 'center' });
    }
  }

  $effect(() => {
    if (!ready) {
      return;
    }
    const params = writeFilters(filters, onlyFavorites, origin);
    const url = new URL(location.href);
    const compare = url.searchParams.get('compare');
    if (compare) {
      params.set('compare', compare);
    }
    for (const [key, value] of new URLSearchParams(normalizeSearchHighlightQuery(url.search))) {
      params.append(key, value);
    }
    url.search = params.toString();
    if (url.href !== location.href) {
      history.replaceState(history.state, '', url);
    }
  });

  function reset() {
    filters = defaultFilters();
    onlyFavorites = false;
    origin = undefined;
    expanded = undefined;
    previous.length = 0;
  }

  async function similar(row: BuySummary) {
    if (detail) {
      navigation.similar(screen?.scrollTop ?? 0);
      detail = undefined;
    } else {
      previous.push({ filters, onlyFavorites, origin, expanded: row.parcel.code });
    }
    origin = row;
    expanded = undefined;
    filters = defaultFilters();
    onlyFavorites = false;
    await tick();
    back?.focus();
    back?.scrollIntoView({ block: 'center', behavior: phone ? 'instant' : 'auto' });
  }

  async function restore() {
    if (navigation.current()?.nested && !previous.length) {
      history.back();
      return;
    }
    const last = previous.pop();
    filters = last?.filters ?? defaultFilters();
    const code = last?.expanded ?? origin?.parcel.code;
    expanded = phone ? undefined : code;
    origin = last?.origin;
    onlyFavorites = last?.onlyFavorites ?? false;
    await tick();
    const target = document.getElementById(`offer-${code}`) ?? heading;
    target.focus();
    target.scrollIntoView({ block: 'center', behavior: phone ? 'instant' : 'auto' });
    if (phone) {
      const row = result.rows.find((item) => item.parcel.code === code);
      if (row) {
        openDetail(row);
      }
    }
  }
</script>

<div class="catalog ui-compact">
  <div class="ui-page-header title">
    <div class="intro">
      <div class="headline">
        <h1 class="ui-page-title" tabindex="-1" bind:this={heading} data-pagefind-body>
          Купить участок в Шелково{part ? ` ${partName(part)}` : ''}
        </h1>
        <MapAction {part} />
      </div>
      <p>
        <span data-pagefind-body>{summary}</span>
        <a class="ui-link map" href={`/map/?l=${part ?? 'parcels'}`}>Участки на карте</a>
      </p>
    </div>
    {#if ready && !phone}
      <button
        class="ui-btn ui-btn-md ui-btn-outline"
        aria-pressed={onlyFavorites}
        onclick={() => (onlyFavorites = !onlyFavorites)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="m12 2 3.1 6.4 7 1-5.1 5 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5.1-5 7-1Z" />
        </svg>
        Избранное <span>{localFavorites}</span>
      </button>
    {/if}
  </div>
  {#if ready}
    {#if onlyFavorites && favorites.length > localFavorites}
      <p class="favorites">
        <a class="ui-link" href="/buy/?favorites=1">Всё избранное ({favorites.length})</a>
      </p>
    {/if}
    {#if origin}
      <div class="similar">
        <button class="ui-btn ui-btn-outline ui-btn-sm" bind:this={back} onclick={restore}>
          ← Назад
        </button>
        <h2 class="ui-card-title">
          Похожие на {numberLabel(origin)} ({partName(origin.parcel.part)})
        </h2>
        {#if origin.comparison}<Median row={origin} />{/if}
      </div>
    {/if}
    <Filters
      bind:this={controls}
      {part}
      {phone}
      onedit={edit}
      bind:onlyFavorites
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
      {part}
      sort={filters.sort}
      {ready}
      {favorites}
      {compared}
      bind:expanded
      onopen={phone ? openDetail : undefined}
      onfavorite={(code) => comparison?.toggleFavorite(code)}
      oncompare={(code) => comparison?.toggleCompare(code)}
      onsimilar={similar}
    />
  {:else if rows.length || hasConditions(filters) || onlyFavorites}
    <div class="empty">
      <h2 class="ui-card-title" tabindex="-1" id="buy-empty">
        {onlyFavorites && !favorites.length
          ? 'В избранном пока нет участков'
          : (result.error ?? 'Подходящих участков нет')}
      </h2>
      {#if onlyFavorites && !favorites.length}
        <p>Нажмите на звёздочку рядом с участком.</p>
      {/if}
      {#if alternatives && (!onlyFavorites || hasConditions(filters) || origin)}
        <a class="ui-link" href={catalogLink(writeFilters(filters, onlyFavorites, origin))}>
          В других частях Шелково: {count(alternatives, ['участок', 'участка', 'участков'])}
        </a>
      {/if}
      {#if ready}
        <button
          class="ui-btn ui-btn-md ui-btn-outline"
          onclick={() => {
            reset();
            heading.focus();
          }}
        >
          Вернуть все участки
        </button>
      {/if}
    </div>
    <hr />
  {/if}
  {#if ready}
    <Compare
      rows={snapshot}
      {screen}
      {phone}
      onopen={() => navigation.open('compare')}
      onclose={() => {
        if (navigation.current()?.screen === 'compare') {
          closeScreen();
        }
      }}
      bind:this={comparison}
      bind:favorites
      bind:compared
    />
  {/if}
  {#if draft || detail}
    <dialog
      class="screen"
      bind:this={screen}
      aria-labelledby="buy-screen-title"
      {@attach (node) => {
        if (focusScreenTitle) {
          focusScreenTitle = false;
          const title = node.querySelector('#buy-screen-title');
          title?.setAttribute('tabindex', '-1');
          title?.setAttribute('autofocus', '');
        }
        node.showModal();
        return () => node.close();
      }}
      oncancel={(event) => {
        event.preventDefault();
        closeScreen();
      }}
    >
      <header>
        <h2 id="buy-screen-title">
          {detail ? `${numberLabel(detail)} · ${partName(detail.parcel.part)}` : 'Фильтры'}
        </h2>
        <button class="back" aria-label="Назад к списку" onclick={closeScreen}>
          <svg
            viewBox="0 0 24 24"
            width="22"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            aria-hidden="true"
          >
            <path d="m16 4-8 8 8 8" />
          </svg>
        </button>
        {#if detail}
          <div class="switches">
            <SelectionButtons
              header
              code={detail.parcel.code}
              {favorites}
              {compared}
              onfavorite={(code) => comparison?.toggleFavorite(code)}
              oncompare={(code) => comparison?.toggleCompare(code)}
            />
          </div>
        {/if}
      </header>
      <span data-toast role="status" aria-atomic="true"></span>
      {#if draft && preview}
        <div class="editor">
          <Filters
            phone
            {part}
            draft
            rows={pool}
            {features}
            bind:filters={draft}
            count={preview.rows.length}
            onreset={reset}
          />
          {#if preview.error}
            <p role="alert">{preview.error}</p>
          {/if}
          <button
            class="ui-btn ui-btn-solid"
            disabled={!!preview.error}
            onclick={() => {
              apply = true;
              closeScreen();
            }}
          >
            Показать {count(preview.rows.length, ['участок', 'участка', 'участков'])}
          </button>
          {#if hasConditions(draft)}
            <button
              class="ui-btn ui-btn-ghost"
              onclick={() => (draft = { ...defaultFilters(), sort: filters.sort })}
            >
              Сбросить всё
            </button>
          {/if}
        </div>
      {:else if detail}
        {const { parcel, offer, unitPrice } = $derived(detail)}
        <div class="overview">
          <div class="cost">
            <strong>{money(offer.price)}</strong><MapAction code={parcel.code} />
          </div>
          {parcel.areaM2
            ? formatNumberUnitRu(parcel.areaM2 / 100, 'сот.', { maximumFractionDigits: 2 })
            : 'Площадь не указана'}
          {#if unitPrice !== undefined}
            · {money(unitPrice)}/сот.
          {/if}
          {#if parcel.features.length}<p>{parcel.features.map(featureName).join(' · ')}</p>{/if}
          {#if offer.house}
            <p>Дом{offer.house.areaM2 ? ` ${formatNumberUnitRu(offer.house.areaM2, 'м²')}` : ''}</p>
          {/if}
          {#if offer.source === 'developer' && offer.secondarySale}
            <p>Вторичная продажа</p>
          {/if}
        </div>
        <DetailLoader
          row={detail}
          onsimilar={similar}
          onloaded={() => {
            if (screen) {
              screen.scrollTop = detailScroll;
            }
          }}
        />
      {/if}
    </dialog>
  {/if}
</div>

<style>
  :global(html:has(dialog.screen[open])) {
    overflow: hidden;
  }
  .screen {
    position: fixed;
    inset: 0;
    width: 100%;
    max-width: none;
    height: 100dvh;
    max-height: none;
    overflow-y: auto;
    overscroll-behavior: contain;
    scroll-padding-block-start: 4rem;
    margin: 0;
    padding: 0 0 env(safe-area-inset-bottom);
    border: none;
    color: var(--color-text);
    background: var(--color-bg);
  }
  .screen:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: -3px;
  }
  .screen header {
    display: grid;
    grid-template-columns: 1fr minmax(0, auto) 1fr;
    align-items: center;
    position: sticky;
    top: 0;
    z-index: 2;
    background: inherit;
    padding: 0.375rem 0.5rem;
    border-bottom: 1px solid var(--color-border);
  }
  .screen h2 {
    text-align: center;
    font: 600 1.125rem/1.25 var(--font-body);
    overflow-wrap: anywhere;
    max-width: calc(100vw - 12rem);
  }
  #buy-screen-title:focus-visible {
    outline: none;
    text-decoration: underline 2px var(--color-primary);
    text-underline-offset: 0.2em;
    text-decoration-skip-ink: none;
  }
  .switches,
  .cost {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .switches {
    justify-self: end;
  }
  .back {
    order: -1;
    width: 2.75rem;
    height: 2.75rem;
    display: grid;
    place-items: center;
    color: var(--color-primary);
    cursor: pointer;
  }
  .back:focus-visible:has(> svg) {
    outline: none;
  }
  .back:focus-visible > svg {
    border-radius: 50%;
    outline: 2px solid var(--color-primary);
    outline-offset: 2px;
  }
  @media (forced-colors: active) {
    #buy-screen-title:focus-visible {
      text-decoration-color: CanvasText;
    }
    .back:focus-visible > svg {
      outline-color: ButtonText;
    }
  }
  .overview {
    padding: 0.625rem 1rem 0;
  }
  .cost {
    font-size: 1.625rem;
  }
  .overview p {
    font-size: 0.875rem;
    color: var(--color-text-muted);
    margin-top: 0.25rem;
  }
  .editor {
    display: grid;
    padding: 1.25rem;
    gap: 0.875rem;
  }
  .editor button {
    font-size: 1rem;
  }
  .editor [role='alert'] {
    color: var(--color-danger-text);
  }
  .catalog {
    container-type: inline-size;
    padding-inline: var(--page-content-inset);
    padding-bottom: 2rem;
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
    gap: 0.375rem;
    margin-right: auto;
  }
  .headline {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
  }
  .favorites {
    margin-bottom: 0.875rem;
  }
  .intro a {
    white-space: nowrap;
  }
  .title > button {
    color: var(--color-primary);
    padding-inline: 0.75rem;
  }
  .title > button svg {
    width: 1.125rem;
    height: 1.125rem;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.75;
    stroke-linejoin: round;
  }
  .title > button span {
    min-width: 1.25rem;
    padding: 0.125rem 0.25rem;
    border-radius: var(--radius-sm);
    background: var(--color-primary-soft);
    font-variant-numeric: tabular-nums;
  }
  .title > [aria-pressed='true'] {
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
    gap: 0.75rem;
    padding: 2rem 1rem;
  }
  hr {
    margin: 0;
    border: 0;
    border-top: 1px solid var(--color-border);
  }
  .catalog:has(> hr) {
    padding-bottom: 0;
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
    .title > button {
      padding-inline: 0.375rem;
      gap: 0.25rem;
    }
  }
  @media (720px <= width < 1024px) {
    .title {
      align-items: flex-start;
      flex-wrap: nowrap;
      padding-bottom: 0.875rem;
    }
    .intro {
      width: auto;
      min-width: 0;
      text-wrap: balance;
    }
    .title > button {
      flex-shrink: 0;
    }
    h1 {
      font-size: clamp(1.75rem, 4.3vw, 2.125rem);
    }
  }
  @media (width < 720px) {
    .catalog {
      padding-inline: 0;
    }
    .title {
      padding-block: 0.625rem;
    }
    .intro {
      font-size: 0.9375rem;
    }
    h1 {
      font-size: clamp(1.375rem, 7vw, 1.875rem);
      text-wrap: balance;
    }
    .map {
      display: none;
    }
  }
</style>
