<script lang="ts">
  import { numberLabel } from './format';
  import { lengthLabel, schemeColors, schemeLayout } from './scheme';
  import type { BuyRow } from './types';

  let { row }: { readonly row: BuyRow } = $props();
  const id = $props.id();
  const plan = $derived(schemeLayout(row.scheme));
  const area = $derived(row.parcel.areaM2 ? (row.parcel.areaM2 / 100).toLocaleString('ru-RU') : '');
  const statuses = {
    sold: 'продан',
    available: 'свободен',
    reserved: 'забронирован',
    unavailable: 'недоступен'
  };
  const neighbors = $derived(
    plan.neighbors.map(({ code, status }) => (status ? `${code} (${statuses[status]})` : code))
  );
</script>

<div class="scheme">
  <svg
    viewBox={plan.viewBox}
    style:color={schemeColors[row.parcel.part]}
    role="img"
    aria-label={`Участок ${numberLabel(row)}${area ? `, ${area} сот.` : ''}, север сверху`}
    aria-describedby={`${id}-description`}
    fill-rule="evenodd"
    stroke-linejoin="round"
    text-anchor="middle"
  >
    <title>Длины сторон в метрах с округлением до десятых</title>
    <desc id={`${id}-description`}>
      Длины сторон в метрах: {row.scheme.sides
        .map(({ lengthM }) => lengthLabel(lengthM))
        .join('; ')}.
      {neighbors.length ? `Соседние участки: ${neighbors.join(', ')}.` : ''}
    </desc>
    <defs>
      <pattern id={`${id}-sold`} width="6" height="6" patternUnits="userSpaceOnUse">
        <rect width="6" height="6" fill="#e1e6e5" />
        <path d="M0 6L6 0" stroke="#9aabaa" stroke-width="1.5" />
      </pattern>
      <filter id={`${id}-blur`} x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation="9" />
      </filter>
      <mask id={`${id}-fade`} maskUnits="userSpaceOnUse" x="-160" y="-120" width="320" height="240">
        <rect x="-136" y="-90" width="272" height="180" fill="white" filter={`url(#${id}-blur)`} />
      </mask>
    </defs>
    <g mask={`url(#${id}-fade)`} stroke="#85989f">
      {#each plan.neighbors as neighbor (neighbor.code)}
        <path d={neighbor.d} fill={neighbor.status === 'sold' ? `url(#${id}-sold)` : '#dfe7ea'}>
          <title>{neighbor.code}{neighbor.status ? `, ${statuses[neighbor.status]}` : ''}</title>
        </path>
      {/each}
    </g>
    <path
      d={plan.d}
      fill="currentColor"
      fill-opacity=".19"
      stroke="currentColor"
      stroke-width="1.8"
    />
    {#each plan.vertices as point (point)}
      <circle cx={point[0]} cy={point[1]} r="2" fill="white" stroke="currentColor" />
    {/each}
    <g class="labels">
      {#each plan.measures as measure (measure)}
        <text transform={`translate(${measure.x} ${measure.y}) rotate(${measure.angle})`} y="3">
          {measure.text}
        </text>
      {/each}
      {#each plan.neighbors as { code, text, label } (code)}
        {#if label}
          <text x={label.x} y={label.y + 4} font-size="12" font-weight="600" fill="#455661">
            {text}
          </text>
        {/if}
      {/each}
    </g>
    {#if area}
      <text x={plan.area[0]} y={plan.area[1] + 6} font-size="19" font-weight="600">{area}</text>
    {/if}
  </svg>
  {#if neighbors.length}
    <dl>
      <dt>Соседних участков</dt>
      <dd>{neighbors.length}</dd>
      <dt class="sold">Из них продано</dt>
      <dd>{row.scheme.soldCount}</dd>
      <dt>Общая граница с соседями</dt>
      <dd>{lengthLabel(row.scheme.sharedBoundaryM)} м</dd>
    </dl>
  {:else}
    <p>Нет смежных участков</p>
  {/if}
</div>

<style>
  .scheme {
    color: var(--color-text-muted);
    font-size: 0.8125rem;
  }

  svg {
    display: block;
    width: 100%;
    height: auto;
    max-height: 15.3125rem;
    margin: 0 auto 1.125rem;
    fill: var(--color-text);
  }

  .labels {
    font-size: 9px;
    paint-order: stroke;
    stroke: var(--color-surface);
    stroke-width: 3.5px;
    pointer-events: none;
  }

  dl {
    display: grid;
    grid-template-columns: 1fr max-content;
    align-items: baseline;
    gap: 0.25rem 0.75rem;
  }

  dd {
    color: var(--color-text);
    text-align: right;
    font-weight: 600;
  }

  .sold::after {
    content: '';
    display: inline-block;
    vertical-align: middle;
    margin-left: 0.375rem;
    width: 0.875rem;
    height: 0.875rem;
    border: 1px solid #85989f;
    background: repeating-linear-gradient(-45deg, #9aabaa 0 1px, #e1e6e5 1px 4px);
  }
  @media (width < 720px) {
    .scheme {
      font-size: 0.9375rem;
      color: var(--color-text);
    }
    svg {
      max-height: 13.75rem;
      margin-bottom: 0.25rem;
      background: var(--color-surface-muted);
      border-radius: var(--radius-lg);
    }
    dl {
      gap: 0;
    }
    dt,
    dd {
      padding-block: 0.625rem;
      border-bottom: 1px solid var(--color-border);
    }
  }
</style>
