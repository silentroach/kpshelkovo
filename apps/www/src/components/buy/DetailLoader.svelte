<script module lang="ts">
  import type { BuyRow, BuySummary } from './types';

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
</script>

<script lang="ts">
  let {
    row,
    onsimilar,
    onloaded
  }: {
    readonly row: BuySummary;
    readonly onsimilar: (row: BuySummary) => void;
    readonly onloaded?: () => void;
  } = $props();
  let retry = $state(0);
</script>

{#key retry}
  {#await Promise.all([load(row), import('./Details.svelte')])}
    <p role="status">Загружаем подробности…</p>
  {:then [detail, component]}
    {const Details = $derived(component.default)}
    <div {@attach () => onloaded?.()}>
      <Details row={detail} onsimilar={() => onsimilar(row)} />
    </div>
  {:catch}
    <p role="alert">Не удалось загрузить подробности.</p>
    <button class="ui-btn ui-btn-sm" onclick={() => retry++}>Повторить</button>
    <a class="ui-link" href={`/map/?p=${row.parcel.code}`}>На карте</a>
    {#if row.offer.source === 'private'}
      <a class="ui-link" href={row.offer.url}>Частное объявление</a>
    {/if}
  {/await}
{/key}
