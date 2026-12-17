<script lang="ts">
  import { featureName, money, numberLabel, partName } from './format';
  import { priceExtras } from './selection';
  import Silhouette from './Silhouette.svelte';
  import type { BuySummary } from './types';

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
    const metric = (label: string, value: (row: BuySummary) => string) => ({
      label,
      cells: rows.map(value)
    });
    return [
      metric('За сотку', ({ unitPrice }) => (unitPrice ? money(unitPrice) : '')),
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
      metric('Общая граница с соседями', ({ scheme }) => `${Math.round(scheme.sharedBoundaryM)} м`),
      metric('До открытого КПП по прямой', ({ checkpoints: { open } }) =>
        open ? `${Math.round(open.meters)} м · ${open.name}` : 'Нет данных'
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
<div class="scroll" role="region" aria-label="Характеристики участков" tabindex="0">
  <table class={{ pair: rows.length === 2 }}>
    <thead>
      <tr>
        <th scope="col">Участок</th>
        {#each rows as row (row.parcel.code)}
          <th scope="col">
            <button
              type="button"
              class="ui-btn ui-btn-sm ui-btn-primary ui-btn-soft"
              data-remove
              aria-label={`Убрать ${numberLabel(row)}, ${partName(row.parcel.part)} из сравнения`}
              onclick={() => remove(row.parcel.code)}
            >
              {numberLabel(row)} <span aria-hidden="true">×</span>
            </button>
            <div>{partName(row.parcel.part)}</div>
          </th>
        {/each}
      </tr>
    </thead>
    <tbody>
      <tr>
        <th scope="row">Контуры в одном масштабе</th>
        {#each rows as row (row.parcel.code)}
          <td><div class="shape"><Silhouette {row} {size} /></div></td>
        {/each}
      </tr>
      {#if !differences || rows.some(({ offer }) => offer.price !== rows[0]?.offer.price)}
        <tr>
          <th scope="row">Цена</th>
          {#each rows as row, i (row.parcel.code)}
            <td>
              <strong>{money(row.offer.price)}</strong>
              {#if extras[i]}<div class="extra">+{money(extras[i])} к минимуму</div>{/if}
            </td>
          {/each}
        </tr>
      {/if}
      {#each metrics as metric (metric.label)}
        <tr>
          <th scope="row">{metric.label}</th>
          {#each rows as row, i (row.parcel.code)}
            <td>{metric.cells[i] || '—'}</td>
          {/each}
        </tr>
      {/each}
      {#if !differences || rows.some(({ offer }) => offer.source === 'private')}
        <tr>
          <th scope="row">Источник цены</th>
          {#each rows as { offer, parcel } (parcel.code)}
            <td>
              {#if offer.source === 'private'}
                <a class="ui-link" href={offer.url} target="_blank" rel="noopener noreferrer"
                  >Частное объявление</a
                >
              {:else}
                Застройщик
              {/if}
            </td>
          {/each}
        </tr>
      {/if}
      <tr>
        <th scope="row">На карте</th>
        {#each rows as row (row.parcel.code)}
          <td
            ><a class="ui-link" href={`/map/?p=${row.parcel.code}`} target="_blank" rel="noopener"
              >Показать {numberLabel(row)}</a
            ></td
          >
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
    font-size: 0.9375rem;
  }
  table {
    inline-size: 100%;
    border-spacing: 0;
  }
  th,
  td {
    min-inline-size: 10rem;
    padding: 0.625rem;
    border-block-end: 1px solid var(--color-border);
    text-align: center;
    overflow-wrap: anywhere;
  }
  th:first-child {
    position: sticky;
    inset-inline-start: 0;
    background: var(--color-surface);
    text-align: start;
    color: var(--color-text-muted);
    font-weight: 400;
    min-inline-size: min(10rem, 32vw);
    width: min(10rem, 32vw);
  }
  button {
    min-block-size: 44px;
    max-inline-size: 100%;
    white-space: normal;
    border-radius: var(--radius-2xl);
  }
  .shape {
    inline-size: min(6rem, 28vw);
    margin-inline: auto;
  }
  .extra {
    color: var(--color-text-muted);
    font-size: 0.875rem;
  }
  @media (width < 40rem) {
    .pair,
    .pair :is(thead, tbody) {
      display: block;
    }
    .pair tr {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .pair :is(th, td) {
      min-inline-size: 0;
      padding: 0.375rem 0.125rem;
    }
    .pair th:first-child {
      grid-column: 1 / -1;
      width: auto;
      text-align: center;
      border: none;
      position: static;
    }
  }
</style>
