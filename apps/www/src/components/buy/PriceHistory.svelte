<script lang="ts">
  import '@/components/tooltip';
  import '@/components/tooltip.css';
  import { money } from './format';
  import { priceChart } from './price-chart';
  import type { BuyRow } from './types';

  let { offer }: { readonly offer: BuyRow['offer'] } = $props();
  const history = $derived(offer.source === 'developer' ? offer.history : []);
  const change = $derived(offer.source === 'developer' ? offer.lastChange : undefined);
  const chart = $derived(priceChart(history));
  const date = (on: string) => on.split('-').reverse().join('.');
  const id = $props.id();
</script>

{#if offer.source === 'private'}
  <a class="ui-link" href={offer.url}>Частное объявление от {date(offer.publishedOn)}</a>
{:else if history[0]}
  <div class="summary">
    <strong>История цены по генплану</strong>
    {#if change}
      <span class={{ lower: change.amount < 0, higher: change.amount > 0 }}>
        {#if change.amount}
          {change.amount < 0 ? '−' : '+'}{money(Math.abs(change.amount))} с {date(
            change.previousOn
          )}
        {:else}
          Та же цена, что и {date(change.previousOn)}
        {/if}
      </span>
    {/if}
  </div>
  {#if chart}
    <div class="graph">
      <div class="axis">
        <span>{money(chart.max)}</span>
        {#if chart.max !== chart.min}
          <span>{money(chart.min)}</span>
        {/if}
      </div>
      <div class="scroll">
        <div class="price-plot" style:min-width={`${(chart.points.length - 1) * 40}px`}>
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
            {@const tipId = `${id}-price-${index}`}
            <ui-tooltip data-open-on-click>
              <button
                type="button"
                style:left={`${point.x}%`}
                style:top={`${point.y}%`}
                aria-label={`Цена на ${date(point.on)}`}
                aria-describedby={tipId}
              ></button>
              <span id={tipId} role="tooltip" popover="manual">
                <span class="ui-floating-surface">
                  <span class="ui-floating-surface__context">{date(point.on)}</span>
                  <span class="ui-floating-surface__heading">{money(point.price)}</span>
                </span>
              </span>
            </ui-tooltip>
          {/each}
        </div>
      </div>
    </div>
  {:else}
    <p>Пока записали только одну цену, {date(history[0].on)}.</p>
  {/if}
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
    padding-block: 12px;
    overflow-wrap: anywhere;
  }
  .axis span:only-child {
    margin-block: auto;
  }
  .scroll {
    overflow-x: auto;
    padding: 20px;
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
</style>
