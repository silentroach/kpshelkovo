<script module lang="ts">
  import type { BuyRow, BuySummary } from '@/components/buy/data/types';

  const details = new WeakMap<BuySummary, Promise<BuyRow>>();
  function load(row: BuySummary) {
    const cached = details.get(row);
    if (cached) {
      return cached;
    }
    const request = import('@/components/buy/data/load-detail')
      .then(({ loadDetail }) => loadDetail(row))
      .catch((error) => {
        details.delete(row);
        throw error;
      });
    details.set(row, request);
    return request;
  }
</script>

<script lang="ts">
  import { offerPath } from '@/lib/parcels/offer-path';

  function revealIfSlow(element: HTMLElement) {
    const timer = setTimeout(() => {
      element.hidden = false;
    }, 300);
    return () => clearTimeout(timer);
  }

  let {
    row,
    onsimilar,
    onloaded
  }: {
    readonly row: BuySummary;
    readonly onsimilar: (row: BuySummary) => void;
    readonly onloaded?: () => void;
  } = $props();
</script>

{#key row}
  <svelte:boundary>
    {const [detail, { default: Details }] = $derived(
      await Promise.all([load(row), import('./Details.svelte')])
    )}
    <div {@attach () => onloaded?.()}>
      <Details row={detail} summary={row} onsimilar={() => onsimilar(row)} />
    </div>

    {#snippet pending()}
      <p class="pending" hidden role="status" {@attach revealIfSlow}>Загружаем подробности…</p>
    {/snippet}

    {#snippet failed(_, reset)}
      <p role="alert">Не удалось загрузить подробности.</p>
      <button class="ui-btn ui-btn-sm" onclick={reset}>Повторить</button>
      <a class="ui-link" href={offerPath(row.parcel.code)}>Карточка участка</a>
      <a class="ui-link" href={`/map/?p=${row.parcel.code}`}>На карте</a>
      {#if row.offer.source === 'private'}
        <a class="ui-link" href={row.offer.url}>Частное объявление</a>
      {/if}
    {/snippet}
  </svelte:boundary>
{/key}

<style>
  .pending:not([hidden]) {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.625rem;
    padding: 1.25rem 1rem;
    color: var(--color-text-muted);
    font-size: 0.9375rem;
    line-height: 1.5;
  }
  .pending::before {
    content: '';
    width: 1rem;
    height: 1rem;
    border: 2px solid var(--color-border);
    border-top-color: var(--color-primary);
    border-radius: 50%;
  }
  @media (prefers-reduced-motion: no-preference) {
    .pending::before {
      animation: spin 1s linear infinite;
    }
  }
  @keyframes spin {
    to {
      transform: rotate(1turn);
    }
  }
</style>
