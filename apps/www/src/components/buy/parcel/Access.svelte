<script lang="ts">
  import '@/components/tooltip';
  import '@/components/tooltip.css';
  import type { BuySummary } from '@/components/buy/data/types';
  import {
    boundary,
    distance,
    frontageAsphalt,
    routesForDisplay,
    walkingDistance
  } from '@/components/buy/format';
  import type { Place } from '@/lib/places/types';

  let {
    row,
    places,
    heading = false
  }: {
    readonly row: Pick<BuySummary, 'access' | 'checkpoints'>;
    readonly places?: ReadonlyMap<string, Pick<Place, 'url'>>;
    readonly heading?: boolean;
  } = $props();
  const id = $props.id();
  const access = $derived(row.access);
  const routes = $derived(routesForDisplay(row));
  const gates = $derived(
    [
      row.checkpoints.open,
      row.checkpoints.closed,
      routes.barrier?.slug !== row.checkpoints.closed?.slug ? routes.barrier : undefined
    ].filter((gate) => gate !== undefined)
  );
</script>

{#snippet placeName(place: Pick<Place, 'slug' | 'name'>)}
  {const href = $derived(places?.get(place.slug)?.url)}
  {#if href}
    <a class="ui-link" {href}>{place.name}</a>
  {:else}
    {place.name}
  {/if}
{/snippet}

{#if access || gates.length}
  <div class="access">
    {#if heading}
      <h2 class="ui-section-title">Границы и подъезд</h2>
    {/if}
    {#if access}
      <dl>
        <dt>Периметр</dt>
        <dd>{boundary(access.perimeterM)}</dd>
        {#if access.roadM !== undefined}
          <dt>Граница вдоль дороги</dt>
          <dd>{boundary(access.roadM)}</dd>
        {/if}
        {#if access.asphaltM !== undefined}
          <dt>Асфальт у участка</dt>
          <dd>{frontageAsphalt(access)}</dd>
        {/if}
      </dl>
    {/if}
    {#if gates.length || routes.walks.length}
      {#if access?.walks.length}
        <p class="walking"><strong>Время пешком</strong> <span>при скорости 4,5 км/ч</span></p>
      {/if}
      <dl>
        {#each gates as gate (gate.slug)}
          <dt class="gate">
            {@render placeName(gate)}
            {#if gate !== row.checkpoints.open}
              <ui-tooltip data-open-on-click>
                <button type="button" aria-labelledby="{id}-closed-{gate.slug}">
                  <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
                    <circle cx="10" cy="10" r="9" fill="currentColor" />
                    <path d="M4 10h12" stroke="var(--color-surface)" stroke-width="3" />
                  </svg>
                </button>
                <span id="{id}-closed-{gate.slug}" role="tooltip" popover="manual">
                  <span class="ui-floating-surface">Временно закрыт</span>
                </span>
              </ui-tooltip>
            {/if}
          </dt>
          <dd>
            {#if gate.slug === routes.barrier?.slug}
              {#if distance(gate.meters) !== distance(routes.barrier.meters)}
                {distance(gate.meters)}<br />Пешком:
              {/if}
              {walkingDistance(routes.barrier.meters)}
            {:else}
              {gate.slug === routes.shared?.slug
                ? walkingDistance(routes.shared.meters)
                : distance(gate.meters)}
            {/if}
          </dd>
        {/each}
        {#each routes.walks as walk (walk.slug)}
          <dt>{@render placeName(walk)}{walk.category === 'checkpoint' ? ' пешком' : ''}</dt>
          <dd>{walkingDistance(walk.meters)}</dd>
        {/each}
      </dl>
    {/if}
    {#if access?.fullyPaved && row.checkpoints.open?.gravelM}
      <p>На кратчайшем пути есть щебень. До открытого КПП можно доехать и целиком по асфальту.</p>
    {/if}
  </div>
{/if}

<style>
  .access {
    display: grid;
    gap: 1rem;
    font-variant-numeric: tabular-nums;
  }
  .walking {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    column-gap: 0.35em;
    margin-bottom: -0.5rem;
  }
  .walking span {
    color: var(--color-text-muted);
    font-size: 0.875rem;
  }
  dl {
    display: grid;
    grid-template-columns: 1fr fit-content(55%);
    gap: 0.5rem;
    overflow-wrap: anywhere;
  }
  dd {
    text-align: right;
    font-weight: 600;
  }
  .gate {
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }
  button {
    display: inline-grid;
    place-items: center;
    vertical-align: middle;
    width: 1.5rem;
    height: 1.5rem;
    color: var(--color-danger);
    cursor: help;
  }
</style>
