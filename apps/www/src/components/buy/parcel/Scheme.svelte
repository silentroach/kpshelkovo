<script lang="ts">
  import type { ParcelCard } from '@/components/buy/data/types';
  import { boundary, numberLabel } from '@/components/buy/format';
  import { offerPath, parcelPath } from '@/lib/parcels/offer-path';

  import { directions, lengthLabel, schemeColors, schemeLayout } from './scheme';

  let { row, card = false }: { readonly row: ParcelCard; readonly card?: boolean } = $props();
  const id = $props.id();
  const plan = $derived(schemeLayout(row.scheme));
  const roadPath = (asphalt: boolean) =>
    plan.roads
      .filter((road) => road.asphalt === asphalt)
      .map(({ start, end }) => `M${start}L${end}`)
      .join('');
  const gravelPath = $derived(roadPath(false));
  const asphaltPath = $derived(roadPath(true));
  const lengths = $derived(row.scheme.sides.map(({ lengthM }) => lengthLabel(lengthM)).join('; '));
  const area = $derived(row.parcel.areaM2 ? (row.parcel.areaM2 / 100).toLocaleString('ru-RU') : '');
  const statuses = {
    sold: 'продан',
    available: 'свободен',
    reserved: 'забронирован',
    unavailable: 'недоступен'
  };
  const neighborText = ({ code, status, available, wooded }: (typeof plan.neighbors)[number]) => {
    const state = status ? statuses[status] : available ? 'частное объявление' : '';
    const info = [wooded && 'лесной участок', state].filter(Boolean).join(', ');
    return info ? `${code} (${info})` : code;
  };
  const neighbors = $derived(plan.neighbors.map(neighborText));
  const woodedNeighbors = $derived(plan.neighbors.filter(({ wooded }) => wooded));
  const hasTrees = $derived(plan.forest?.d || plan.plots.some(({ wooded }) => wooded));
  const unlabelled = $derived(plan.neighbors.filter(({ label }) => !label));
</script>

<div class={['scheme', { large: card }]}>
  <svg
    viewBox={plan.viewBox}
    style:color={schemeColors[row.parcel.part]}
    role="group"
    aria-label={`Участок ${numberLabel(row)}${area ? `, ${area} сот.` : ''}, север сверху`}
    aria-describedby={`${id}-description`}
    fill-rule="evenodd"
    stroke-linejoin="round"
    text-anchor="middle"
  >
    <desc id={`${id}-description`}>
      Длины сторон в метрах:
      {lengths}.
      {neighbors.length ? `Соседние участки: ${neighbors.join(', ')}.` : ''}
    </desc>
    <defs>
      {#if hasTrees}
        <!-- Шаг кратен шагу штриховки проданных участков, ёлки стоят между диагоналями. -->
        <pattern
          id={`${id}-trees`}
          width="24"
          height="24"
          patternUnits="userSpaceOnUse"
          patternTransform="translate(3.5 0)"
        >
          <path
            d="M4 9l3-6 3 6ZM7 9v2M16 21l3-6 3 6ZM19 21v2"
            fill="#397150"
            fill-opacity=".35"
            stroke="#397150"
            stroke-opacity=".6"
          />
        </pattern>
      {/if}
      <pattern id={`${id}-sold`} width="12" height="12" patternUnits="userSpaceOnUse">
        <path d="M1 11L4 8M7 5L10 2" stroke="#73898b" stroke-opacity=".5" stroke-width="1" />
      </pattern>
      <filter id={`${id}-blur`} x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation="5" />
      </filter>
      <mask id={`${id}-fade`} maskUnits="userSpaceOnUse" {...plan.mask}>
        <rect {...plan.fade} fill="white" filter={`url(#${id}-blur)`} />
      </mask>
    </defs>
    <g mask={`url(#${id}-fade)`}>
      {#if plan.forest?.d}
        <g fill-rule="nonzero">
          <path d={plan.forest.d} fill="#d6ebce" />
          <path d={plan.forest.d} fill={`url(#${id}-trees)`} />
        </g>
      {/if}
      <g class="roads" stroke-width={plan.roadWidth}>
        {#each plan.junctions as junction (junction)}
          <circle
            cx={junction.point[0]}
            cy={junction.point[1]}
            r={plan.roadWidth / 2}
            fill={junction.asphalt ? '#7b858e' : '#e8cda6'}
          />
        {/each}
        {#if gravelPath}
          <path d={gravelPath} stroke="#e8cda6" />
          <path d={gravelPath} stroke="#b27a35" stroke-width="2" stroke-dasharray="5 3" />
        {/if}
        {#if asphaltPath}
          <path d={asphaltPath} stroke="#7b858e" />
        {/if}
      </g>
      {#each plan.plots as neighbor (neighbor.code)}
        {const { d, code, status, available } = $derived(neighbor)}
        {#snippet contour()}
          <path class="plot" {d} stroke="#85989f" fill={status === 'sold' ? '#e1e6e5' : '#dfe7ea'}>
            <title>{neighborText(neighbor)}</title>
          </path>
          {#if neighbor.wooded}
            <path {d} fill={`url(#${id}-trees)`} pointer-events="none" />
          {/if}
          {#if status === 'sold'}
            <path {d} fill={`url(#${id}-sold)`} pointer-events="none" />
          {/if}
        {/snippet}
        {#if card}
          <a
            href={available ? offerPath(code) : parcelPath(code)}
            aria-label={`Участок ${neighborText(neighbor)}`}
            tabindex={unlabelled.includes(neighbor) ? -1 : undefined}
          >
            {@render contour()}
          </a>
        {:else}
          {@render contour()}
        {/if}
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
    {#if plan.forest?.edge}
      <g fill="none" pointer-events="none" stroke-linecap="round">
        <path d={plan.forest.edge} stroke="white" stroke-width="6" />
        <path d={plan.forest.edge} stroke="#23733d" stroke-width="4" />
      </g>
    {/if}
    <g class="labels">
      {#each plan.measures as measure (measure)}
        <text transform={`translate(${measure.x} ${measure.y}) rotate(${measure.angle})`} y="3.5">
          {measure.text}
        </text>
      {/each}
      {#each plan.plots as { code, text, label, available } (code)}
        {#if label}
          <text
            class={{ available: card && available }}
            x={label.x}
            y={label.y + 4}
            font-size="13"
            font-weight="600"
            opacity="0.5"
            fill="#455661"
          >
            {text}
          </text>
        {/if}
      {/each}
      {#each directions as { x, y, text } (text)}
        <text {x} y={y + 6} font-size="18" font-weight="600" opacity="0.22" stroke="none">
          {text}
        </text>
      {/each}
    </g>
    {#if area}
      <text x={plan.area[0]} y={plan.area[1] + 6} font-size="19" font-weight="600">{area}</text>
    {/if}
  </svg>
  {#if asphaltPath || gravelPath || plan.forest?.d}
    <div class="legend">
      {#if asphaltPath}<span class="asphalt">Асфальт</span>{/if}
      {#if gravelPath}<span class="gravel">Щебень</span>{/if}
      {#if plan.forest?.d}<span class="forest">Лес</span>{/if}
    </div>
  {/if}
  {#if unlabelled.length}
    <p>
      Соседи без подписи на схеме:
      {#each unlabelled as { code, available, text }, i (code)}
        {i > 0 ? ', ' : ''}{#if card}
          <a href={available ? offerPath(code) : parcelPath(code)}>{text}</a>
        {:else}
          {text}
        {/if}
      {/each}
    </p>
  {/if}
  {#if !neighbors.length}
    <p>Нет смежных участков</p>
  {/if}
  {#if neighbors.length || plan.forest?.boundaries.length}
    <dl>
      {#if neighbors.length}
        <dt>Соседних участков</dt>
        <dd>{neighbors.length}</dd>
        <dt>
          Из них продано
          <svg class="sold" viewBox="0 0 18 18" aria-hidden="true">
            <rect width="18" height="18" fill={`url(#${id}-sold)`} />
          </svg>
        </dt>
        <dd>{row.scheme.soldCount}</dd>
        <dt>Общая граница с соседями</dt>
        <dd>{lengthLabel(row.scheme.sharedBoundaryM)} м</dd>
        {#if woodedNeighbors.length}
          <dt>
            {woodedNeighbors.length === 1 ? 'Соседний лесной участок' : 'Соседние лесные участки'}
          </dt>
          <dd>{woodedNeighbors.map(({ text }) => text).join(', ')}</dd>
        {/if}
      {/if}
      {#each plan.forest?.boundaries ?? [] as { direction, title, lengths } (direction)}
        <dt class="edge">Граница с лесом (<abbr {title}>{direction}</abbr>)</dt>
        <dd>{lengths[0]! < 0.1 ? '' : '≈ '}{lengths.map(boundary).join(' + ')}</dd>
      {/each}
    </dl>
  {/if}
</div>

<style>
  .scheme {
    color: var(--color-text-muted);
    font-size: 0.8125rem;
  }

  .scheme > svg {
    display: block;
    width: 100%;
    height: auto;
    max-height: 15.3125rem;
    margin: 0 auto 1.125rem;
    fill: var(--color-text);
  }

  .scheme.large > svg {
    max-height: none;
    margin-bottom: 0;
    background: transparent;
  }

  /* WebKit должен применять затухание ко всей дороге, включая стыки. */
  .roads {
    isolation: isolate;
  }

  .labels {
    font-size: 10px;
    paint-order: stroke;
    stroke: var(--color-surface);
    stroke-width: 3.5px;
    pointer-events: none;
  }

  .available {
    fill: var(--color-primary);
  }

  svg a:is(:hover, :focus-visible) .plot {
    fill: color-mix(in oklab, var(--color-primary) 22%, var(--color-primary-soft));
  }

  svg a:focus-visible .plot {
    stroke: var(--color-primary);
    stroke-width: 3;
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.25rem 1rem;
    margin-block: 0.5rem 1rem;
  }

  .legend span::before {
    content: '';
    display: inline-block;
    width: 1.5rem;
    margin-right: 0.375rem;
    vertical-align: middle;
  }

  .asphalt::before {
    height: 0.625rem;
    background: #7b858e;
  }

  .forest::before {
    height: 0.625rem;
    background: #d6ebce;
  }

  .edge::before {
    content: '';
    display: inline-block;
    width: 1rem;
    margin-right: 0.375rem;
    vertical-align: middle;
    border-top: 0.25rem solid #23733d;
  }

  .edge abbr {
    text-decoration: none;
  }

  .gravel::before {
    height: 0.625rem;
    background: repeating-linear-gradient(to right, #b27a35 0 5px, transparent 5px 8px) center /
      100% 2px no-repeat #e8cda6;
  }

  dl {
    display: grid;
    grid-template-columns: 1fr fit-content(45%);
    align-items: baseline;
    gap: 0.25rem 0.75rem;
  }

  dd {
    color: var(--color-text);
    text-align: right;
    font-weight: 600;
  }

  .sold {
    display: inline-block;
    vertical-align: middle;
    margin-left: 0.375rem;
    width: 0.875rem;
    height: 0.875rem;
    border: 1px solid #85989f;
    background: #e1e6e5;
  }
  @media (width < 720px) {
    .scheme {
      font-size: 0.9375rem;
      color: var(--color-text);
    }
    .scheme > svg {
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
    }
    dl > :nth-last-child(n + 3) {
      border-bottom: 1px solid var(--color-border);
    }
  }
</style>
