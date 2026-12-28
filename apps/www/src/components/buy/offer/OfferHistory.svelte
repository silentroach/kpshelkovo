<script lang="ts">
  import { money } from '@/components/buy/format';
  import { developerPriceSeries } from '@/lib/parcels/offers';
  import type { ListingSeries } from '@/lib/parcels/publication-types';
  import type { ParcelPriceObservation } from '@/lib/parcels/types';

  import { priceChart, priceDate } from './price-chart';
  import PriceHistory from './PriceHistory.svelte';

  let {
    developer,
    privateSeries
  }: {
    readonly developer: readonly ParcelPriceObservation[];
    readonly privateSeries: readonly ListingSeries[];
  } = $props();
</script>

{#snippet source(group: readonly ParcelPriceObservation[], title: string, publication = false)}
  {const first = $derived(group[0])}
  {const chart = $derived(priceChart(group))}
  {const last = $derived(group.at(-1))}
  {#if first && last}
    <section>
      <h3>{title}</h3>
      {#if chart}
        <PriceHistory series={chart} />
        <dl>
          <div>
            <dt>Первая цена · {priceDate(first.on)}</dt>
            <dd>{money(first.price)}</dd>
          </div>
          <div>
            <dt>Последняя цена · {priceDate(last.on)}</dt>
            <dd>{money(last.price)}</dd>
          </div>
          <div>
            <dt>Минимум</dt>
            <dd>{money(chart.min)}</dd>
          </div>
          <div>
            <dt>Максимум</dt>
            <dd>{money(chart.max)}</dd>
          </div>
          <div>
            <dt>Изменение за весь период</dt>
            <dd>{chart.total}</dd>
          </div>
          {#if chart.lastChangeOn}
            <div>
              <dt>Последнее изменение зафиксировали</dt>
              <dd>{priceDate(chart.lastChangeOn)}</dd>
            </div>
          {/if}
        </dl>
      {:else}
        <p>
          {publication ? 'Цена при публикации' : `Цена на ${priceDate(first.on)}`}:
          <strong>{money(first.price)}</strong>
        </p>
      {/if}
    </section>
  {/if}
{/snippet}

{#each developerPriceSeries(developer) as group (group)}
  {const house = $derived(group[0]!.house)}
  {const suffix = $derived(
    house === undefined ? '' : house ? ': участок с домом' : ': участок без дома'
  )}
  {@render source(group, `Цены застройщика по генплану${suffix}`)}
{/each}
{#each privateSeries as publication, index (publication)}
  {const number = $derived(privateSeries.length > 1 ? ` № ${index + 1}` : '')}
  {const composition = $derived(publication.house ? 'с домом' : 'без дома')}
  {@render source(
    publication.observations,
    `Частное объявление${number} от ${priceDate(publication.publishedOn)}: участок ${composition}`,
    true
  )}
{/each}

<style>
  section {
    min-width: 0;
    font-variant-numeric: tabular-nums;
  }
  section + section {
    margin-block-start: 1rem;
    padding-block-start: 1rem;
    border-block-start: 1px solid var(--color-border);
  }
  h3 {
    font-size: 1.125rem;
    margin: 0 0 0.5rem;
  }
  dl {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr));
    gap: 0.75rem 1rem;
  }
  p,
  dl,
  dd {
    margin: 0;
  }
  dt {
    font-size: 0.875rem;
    color: var(--color-text-muted);
  }
</style>
