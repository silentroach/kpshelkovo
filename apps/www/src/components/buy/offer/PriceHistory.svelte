<script lang="ts">
  import '@/components/tooltip';
  import '@/components/tooltip.css';
  import type { BuyRow } from '@/components/buy/data/types';
  import { money } from '@/components/buy/format';

  import { priceChart, priceDate as date } from './price-chart';

  let {
    offer,
    series
  }:
    | { readonly offer: BuyRow['offer']; readonly series?: never }
    | { readonly series: NonNullable<ReturnType<typeof priceChart>>; readonly offer?: never } =
    $props();
  const change = $derived(offer?.source === 'developer' ? offer.lastChange : undefined);
  const chart = $derived(
    series ?? (offer?.source === 'developer' ? priceChart(offer.history) : undefined)
  );
  const id = $props.id();
</script>

{#if offer?.source === 'private'}
  <a class="ui-link" href={offer.url}>Частное объявление от {date(offer.publishedOn)}</a>
{:else if chart}
  {const history = $derived(chart.points)}
  {#if offer}
    <div class="summary">
      <strong>История цены по генплану</strong>
      {#if change}
        <span class={{ lower: change.amount < 0, higher: change.amount > 0 }}>
          {#if change.amount}
            {change.amount < 0 ? '−' : '+'}{money(Math.abs(change.amount))} с
            {date(change.previousOn)}
          {:else}
            Та же цена, что и {date(change.previousOn)}
          {/if}
        </span>
      {/if}
    </div>
  {/if}
  <div class="graph">
    <div class="axis">
      <span>{money(chart.max)}</span>
      {#if chart.max !== chart.min && chart.points.length === 3 && chart.points[1]?.y === 50}
        <span class="middle">{money(chart.points[1].price)}</span>
      {/if}
      {#if chart.max !== chart.min}
        <span>{money(chart.min)}</span>
      {/if}
    </div>
    <div class="scroll" style:--plot-width={`${(chart.points.length - 1) * 40}px`}>
      <div class="price-plot">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path
            d="M0 0H100 M0 50H100 M0 100H100"
            stroke="var(--color-border)"
            stroke-dasharray="3 4"
            vector-effect="non-scaling-stroke"
          />
          <polygon points={`0,100 ${chart.line} 100,100`} fill="currentColor" opacity=".08" />
          <polyline
            points={chart.line}
            stroke="currentColor"
            stroke-width="2"
            fill="none"
            vector-effect="non-scaling-stroke"
          />
        </svg>
        {#each chart.points as point, index (point)}
          {const tipId = $derived(`${id}-price-${index}`)}
          <ui-tooltip data-open-on-click>
            <button
              type="button"
              style:left={`${point.x}%`}
              style:top={`${point.y}%`}
              aria-label={`Цена на ${date(point.on)}: ${money(point.price)}`}
              aria-describedby={tipId}
            ></button>
            <span id={tipId} role="tooltip" popover="manual">
              <span class="ui-floating-surface">
                <span class="ui-floating-surface__context">{date(point.on)}</span>
                <span class="ui-floating-surface__heading">{money(point.price)}</span>
                {#if point.change}
                  <span>{point.change}</span>
                {/if}
              </span>
            </span>
          </ui-tooltip>
        {/each}
      </div>
      <div class="dates">
        <span>{date(history[0]!.on)}</span>
        {#if history.length === 3}<span class="middle">{date(history[1]!.on)}</span>{/if}
        <span>{date(history.at(-1)!.on)}</span>
      </div>
    </div>
  </div>
{/if}

<style>
  .summary {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: baseline;
    gap: 0.25rem 0.625rem;
  }
  strong {
    font-size: 1rem;
  }
  .higher {
    color: var(--color-danger-text);
  }
  .lower,
  .price-plot {
    color: var(--color-primary);
  }
  .graph {
    display: grid;
    grid-template-columns: minmax(0, max-content) minmax(5rem, 1fr);
  }
  .axis {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    text-align: right;
    font-size: 0.8125rem;
    color: var(--color-text-muted);
    height: calc(6rem + 40px);
    padding-block: 12px;
    overflow-wrap: anywhere;
  }
  .axis span:only-child {
    margin-block: auto;
  }
  .scroll {
    overflow-x: auto;
    padding: 20px 20px 0;
  }
  .price-plot,
  .dates {
    min-width: max(8rem, var(--plot-width));
  }
  .dates {
    display: flex;
    justify-content: space-between;
    padding-block: 0.625rem 0.5rem;
    line-height: 20px;
    font-size: 0.75rem;
    color: var(--color-text-muted);
  }
  .price-plot {
    position: relative;
    height: 6rem;
  }
  svg {
    width: 100%;
    height: 100%;
    overflow: visible;
  }
  button {
    position: absolute;
    transform: translate(-50%, -50%);
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    border-radius: 50%;
    cursor: pointer;
  }
  button::before {
    content: '';
    width: 12px;
    height: 12px;
    background: currentColor;
    border-radius: 50%;
  }
  button:focus-visible {
    outline-offset: -3px;
  }
  .middle {
    display: none;
  }
  @media (width < 720px) {
    .summary {
      display: grid;
    }
    strong {
      font-size: 1.125rem;
    }
    @container details (width >= 22rem) {
      .middle {
        display: inline;
      }
    }
  }
</style>
