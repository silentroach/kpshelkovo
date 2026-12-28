<script lang="ts">
  import type { BuySummary } from '@/components/buy/data/types';
  import {
    boundary,
    distance,
    featureName,
    frontageAsphalt,
    money,
    numberLabel,
    partName,
    routesForDisplay,
    walkingDistance
  } from '@/components/buy/format';
  import { maintenance } from '@/components/buy/parcel/maintenance';
  import Silhouette from '@/components/buy/parcel/Silhouette.svelte';
  import { offerPath } from '@/lib/parcels/offer-path';

  import { priceExtras } from './selection';

  let {
    rows,
    differences,
    remove
  }: {
    readonly rows: readonly BuySummary[];
    readonly differences: boolean;
    readonly remove: (code: string) => void;
  } = $props();

  const extras = $derived(priceExtras(rows.map(({ offer }) => offer.price)));
  const size = $derived(
    Math.max(
      ...rows.map(({ scheme }) => {
        const points = scheme.rings.flat();
        const span = (axis: 0 | 1) => {
          const values = points.map((point) => point[axis]);
          return Math.max(...values) - Math.min(...values);
        };
        return Math.max(span(0), span(1));
      })
    )
  );

  const metrics = $derived.by(() => {
    const routes = rows.map(routesForDisplay);
    const places = new Map(
      routes.flatMap(({ walks }) => walks.map(({ slug, name }) => [slug, name] as const))
    );
    const metric = (
      label: string,
      value: (row: BuySummary, index: number) => string,
      key = label
    ) => ({
      key,
      label,
      cells: rows.map(value)
    });
    return [
      metric('За сотку', ({ unitPrice }) => (unitPrice ? money(unitPrice) : '')),
      metric('Обслуживание ОК', ({ parcel }) =>
        parcel.areaM2 ? `${money(maintenance(parcel.areaM2)?.month)}/мес.` : ''
      ),
      metric('Обслуживание ОК за 12 месяцев при той же ставке', ({ parcel }) =>
        parcel.areaM2 ? money(maintenance(parcel.areaM2)?.year) : ''
      ),
      metric('Площадь участка', ({ parcel }) =>
        parcel.areaM2 ? `${(parcel.areaM2 / 100).toLocaleString('ru-RU')} сот.` : 'Нет данных'
      ),
      metric('Дом', ({ offer }) =>
        offer.house?.areaM2 ? `${offer.house.areaM2} м²` : offer.house ? 'Есть' : 'Без дома'
      ),
      metric('Статус', ({ offer }) =>
        offer.source === 'developer' && offer.status === 'reserved' ? 'Бронь' : 'В продаже'
      ),
      metric('Отметка «Вторичная продажа»', ({ offer }) =>
        offer.source === 'developer' && offer.secondarySale ? 'Есть' : ''
      ),
      metric('Расположение', ({ parcel }) => parcel.features.map(featureName).sort().join(', ')),
      metric('Соседей по границе', ({ scheme }) => String(scheme.neighborCount)),
      metric('Общая граница с соседями', ({ scheme }) => boundary(scheme.sharedBoundaryM)),
      metric('Периметр', ({ access }) => boundary(access?.perimeterM)),
      metric('Граница вдоль дороги', ({ access }) => boundary(access?.roadM)),
      metric('Асфальт у участка', ({ access }) => frontageAsphalt(access)),
      metric('Открытый КПП', ({ checkpoints: { open } }, index) => {
        const { shared } = routes[index]!;
        if (shared) {
          return `${shared.name} · ${walkingDistance(shared.meters)} пешком`;
        }
        return open ? `${open.name} · ${distance(open.meters)}` : '';
      }),
      metric('По щебню до КПП', ({ checkpoints }) => distance(checkpoints.open?.gravelM)),
      ...Array.from(places, ([slug, name]) =>
        metric(
          `Пешком: ${name}`,
          (_, index) => {
            const walk = routes[index]!.walks.find((place) => place.slug === slug);
            return walk ? walkingDistance(walk.meters) : '';
          },
          slug
        )
      ),
      metric('Медиана за сотку', ({ comparison }) => (comparison ? money(comparison.median) : '')),
      metric('Разница с медианой', ({ comparison }) =>
        comparison
          ? `${comparison.percent.toLocaleString('ru-RU', { signDisplay: 'exceptZero', maximumFractionDigits: 1 })}%`
          : ''
      ),
      metric('Кадастровый номер', ({ parcel }) => parcel.cadastralNumbers.join(', '))
    ].filter(({ cells }) => cells.some(Boolean) && (!differences || new Set(cells).size > 1));
  });
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex (keyboard scrolling for wide comparisons) -->
<div
  class="scroll ui-sticky-table-surface"
  role="region"
  aria-label="Характеристики участков"
  tabindex="0"
>
  <table class={['ui-table', { pair: rows.length === 2 }]}>
    <thead>
      <tr class="ui-table-head">
        <th scope="col"><span>Участок</span></th>
        {#each rows as row (row.parcel.code)}
          <th scope="col">
            <button
              type="button"
              class="ui-btn ui-btn-sm ui-btn-ghost"
              data-remove
              aria-label={`Убрать ${numberLabel(row)}, ${partName(row.parcel.part)} из сравнения`}
              onclick={() => remove(row.parcel.code)}
            >
              <span>{numberLabel(row)} {partName(row.parcel.part)}</span>
              <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
                <path d="m4 4 8 8m0-8-8 8" stroke="currentColor" stroke-width="1.6" />
              </svg>
            </button>
          </th>
        {/each}
      </tr>
    </thead>
    <tbody>
      <tr class="ui-table-row">
        <th scope="row">Контуры в одном масштабе</th>
        {#each rows as row (row.parcel.code)}
          <td>
            <a class="shape ui-link" href={offerPath(row.parcel.code)}>
              <Silhouette {row} {size} />
              Карточка {numberLabel(row)}
            </a>
          </td>
        {/each}
      </tr>
      {#if !differences || rows.some(({ offer }) => offer.price !== rows[0]?.offer.price)}
        <tr class="ui-table-row">
          <th scope="row">Цена</th>
          {#each rows as row, i (row.parcel.code)}
            <td>
              <strong>{money(row.offer.price)}</strong>
              {#if extras[i]}<div class="extra">+{money(extras[i])} к минимуму</div>{/if}
            </td>
          {/each}
        </tr>
      {/if}
      {#each metrics as metric (metric.key)}
        <tr class="ui-table-row">
          <th scope="row">{metric.label}</th>
          {#each rows as row, i (row.parcel.code)}
            <td>{metric.cells[i] || '—'}</td>
          {/each}
        </tr>
      {/each}
      {#if !differences || rows.some(({ offer }) => offer.source === 'private')}
        <tr class="ui-table-row">
          <th scope="row">Источник цены</th>
          {#each rows as { offer, parcel } (parcel.code)}
            <td>
              {#if offer.source === 'private'}
                <a class="ui-link" href={offer.url} target="_blank" rel="noopener noreferrer">
                  Частное объявление
                </a>
              {:else}
                Застройщик
              {/if}
            </td>
          {/each}
        </tr>
      {/if}
      <tr class="ui-table-row">
        <th scope="row">На карте</th>
        {#each rows as row (row.parcel.code)}
          <td>
            <a class="ui-link" href={`/map/?p=${row.parcel.code}`} target="_blank" rel="noopener">
              Показать {numberLabel(row)}
            </a>
          </td>
        {/each}
      </tr>
    </tbody>
  </table>
</div>

<style>
  .scroll {
    margin-block-start: 0.75rem;
    overflow: auto;
    outline-offset: -3px;
    font-variant-numeric: tabular-nums;
    font-size: 0.875rem;
    line-height: 1.25rem;
  }
  thead {
    position: sticky;
    inset-block-start: 0;
    z-index: 1;
    box-shadow: 0 1px var(--color-border);
  }
  thead th {
    vertical-align: middle;
    padding-block: 0;
    background: var(--color-surface-muted);
  }
  tbody th {
    font-weight: 400;
  }
  tbody tr:not(:hover) th {
    background: var(--color-surface);
  }
  th,
  td {
    min-inline-size: 10rem;
    text-align: center;
    overflow-wrap: anywhere;
  }
  tbody :is(th, td) {
    padding: 0.625rem 1rem;
  }
  th:first-child {
    position: sticky;
    inset-inline-start: 0;
    text-align: start;
    min-inline-size: min(13rem, 32vw);
    width: min(13rem, 32vw);
  }
  button {
    min-block-size: var(--ui-control-height);
    max-inline-size: 100%;
    white-space: normal;
    font: inherit;
    letter-spacing: inherit;
    text-transform: inherit;
    color: inherit;
  }
  button svg {
    flex: none;
  }
  .shape {
    display: block;
    inline-size: min(6rem, 28vw);
    margin-inline: auto;
  }
  .extra {
    color: var(--color-text-muted);
    font-size: 0.875rem;
  }
  @media (width < 720px) {
    .scroll {
      border-inline: 0;
      border-radius: 0;
    }
    .pair {
      table-layout: fixed;
    }
    .pair thead th:first-child span {
      position: absolute;
      clip-path: inset(50%);
    }
    thead th:first-child {
      padding-inline-start: 0.75rem;
    }
    .pair :is(th, td) {
      min-inline-size: 0;
    }
    thead th {
      padding-inline: 0;
      font-size: 0.875rem;
      letter-spacing: normal;
      text-transform: none;
      color: var(--color-primary);
    }
    button {
      align-items: center;
      gap: 0.25rem;
      padding-inline: 0.25rem;
    }
    tbody th {
      padding: 0.625rem 0.25rem 0.625rem 0.75rem;
      color: var(--color-text-muted);
      font-size: 0.8125rem;
      line-height: 1.25;
      hyphens: auto;
    }
    tbody td {
      padding: 0.625rem 0.25rem;
    }
    tr:has(.extra) > * {
      vertical-align: top;
    }
    .extra {
      font-size: 0.8125rem;
      line-height: 1.25;
      margin-top: 0.125rem;
    }
    .shape {
      max-width: 100%;
    }
  }
</style>
