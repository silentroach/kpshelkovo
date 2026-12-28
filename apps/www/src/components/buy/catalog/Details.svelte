<script lang="ts">
  import { count } from '@shelkovo/format';

  import type { BuyRow, BuySummary } from '@/components/buy/data/types';
  import { money } from '@/components/buy/format';
  import PriceHistory from '@/components/buy/offer/PriceHistory.svelte';
  import Access from '@/components/buy/parcel/Access.svelte';
  import { maintenance } from '@/components/buy/parcel/maintenance';
  import Scheme from '@/components/buy/parcel/Scheme.svelte';
  import CopyButton from '@/components/CopyButton.svelte';
  import { offerPath } from '@/lib/parcels/offer-path';

  let {
    row,
    summary,
    onsimilar
  }: {
    readonly row: BuyRow;
    readonly summary: BuySummary;
    readonly onsimilar: () => void;
  } = $props();

  const numbers = $derived(row.parcel.cadastralNumbers);
  const comparison = $derived(row.comparison);
  const offer = $derived(row.offer);
  const showPriceInfo = $derived(
    offer.source === 'private' || offer.house || offer.history.length > 1
  );
  const similarCount = $derived(comparison?.codes.length ?? summary.similarCodes?.length);
  const cost = $derived(maintenance(summary.parcel.areaM2));
</script>

<div class="details">
  <div class="columns">
    <div><Scheme {row} /></div>
    <div class="facts">
      <div class="actions">
        <a class="ui-link" href={offerPath(row.parcel.code)}>
          <svg
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <path d="M7 9h10M7 13h6" />
          </svg>
          Карточка участка
        </a>
        <a
          class="ui-link map"
          href={`/map/?p=${encodeURIComponent(row.parcel.code)}`}
          target="_blank"
          rel="noopener"
        >
          <svg
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="m9 18-6 3V6l6-3 6 3 6-3v15l-6 3-6-3Zm0 0V3m6 18V6" />
          </svg>
          На карте
        </a>
      </div>
      <dl>
        {#if offer.source === 'developer' && offer.status === 'reserved'}
          <div>
            <dt>Статус</dt>
            <dd>Бронь</dd>
          </div>
        {/if}
        {#if numbers.length}
          <div class="numbers">
            <dt>{numbers.length === 1 ? 'Кадастровый номер' : 'Кадастровые номера'}</dt>
            {#each numbers as number (number)}
              <dd>
                <CopyButton
                  value={number}
                  label={`Скопировать кадастровый номер ${number}`}
                  success="Кадастровый номер скопирован"
                >
                  {number}
                  <svg
                    viewBox="0 0 20 20"
                    width="17"
                    height="17"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.5"
                    aria-hidden="true"
                  >
                    <rect x="7" y="6" width="10" height="12" rx="2" />
                    <path d="M5 14a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2" />
                  </svg>
                </CopyButton>
              </dd>
            {/each}
          </div>
        {/if}
      </dl>
      <Access row={summary} />
    </div>
    {#if showPriceInfo || similarCount || cost}
      <div class="prices">
        {#if showPriceInfo}
          <div>
            {#if offer.house}
              <p>В цену входит дом.</p>
            {/if}
            <PriceHistory {offer} />
          </div>
        {/if}
        {#if similarCount}
          <div>
            {#if comparison}
              {const diff = $derived(Math.abs(comparison.difference))}
              {const percent = $derived(Math.abs(comparison.percent))}
              <strong>
                {#if diff}
                  {diff < 0.5 ? 'Меньше чем на 1 ₽' : `На ${money(diff)}`}
                  {comparison.difference < 0 ? 'дешевле' : 'дороже'} за сотку ({percent < 0.05
                    ? 'меньше 0,1'
                    : percent.toLocaleString('ru-RU', { maximumFractionDigits: 1 })}%)
                {:else}
                  Цена сотки совпадает с медианой
                {/if}
              </strong>
              <p>Медиана у похожих участков: {money(comparison.median)} за сотку.</p>
            {/if}
            <button type="button" class="ui-link" onclick={onsimilar}>
              Посмотреть
              {count(similarCount, ['похожий участок', 'похожих участка', 'похожих участков'])}
            </button>
          </div>
        {/if}
        {#if cost}
          <dl>
            <div>
              <dt>Обслуживание ОК</dt>
              <dd>≈ {money(cost.month)}/мес.</dd>
            </div>
          </dl>
        {/if}
      </div>
    {/if}
  </div>
</div>

<style>
  .details {
    container: details / inline-size;
    background: var(--color-primary-soft);
    padding: clamp(0.75rem, 2vw, 1.5rem);
    font: 400 0.875rem/1.4 var(--font-body);
    font-variant-numeric: tabular-nums;
    text-align: left;
    white-space: normal;
    overflow-wrap: anywhere;
    color: var(--color-text);
  }
  .columns {
    --gap: clamp(1rem, 2cqi, 1.5rem);
    display: grid;
    grid-template-columns: minmax(0, 34fr) minmax(19rem, 31fr) minmax(0, 39fr);
    gap: var(--gap);
  }
  .facts,
  dl {
    display: grid;
    align-content: start;
    gap: 1rem;
  }
  .facts {
    border-inline: 1px solid var(--color-border);
    padding-inline: var(--gap);
  }
  dl > div {
    display: grid;
    grid-template-columns: 1fr max-content;
    gap: 0.5rem;
  }
  dd {
    font-weight: 600;
  }
  .numbers {
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 1rem;
  }
  button,
  a {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    min-height: 2rem;
    text-align: left;
    cursor: pointer;
    font-weight: 600;
    justify-self: start;
  }
  button:hover,
  a:hover {
    text-decoration: underline;
  }
  svg {
    flex-shrink: 0;
  }
  .prices p {
    margin-block: 0.375rem;
  }
  .prices > :not(:first-child) {
    border-top: 1px solid var(--color-border);
    padding-top: 0.875rem;
  }
  @container details (width >= 54rem) {
    .columns:not(:has(.prices)) {
      grid-template-columns: minmax(0, 1fr) minmax(19rem, 1fr);
    }
    .facts:last-child {
      border-right: 0;
      padding-right: 0;
    }
  }
  @container details (width < 54rem) {
    .columns {
      grid-template-columns: minmax(0, 1fr) minmax(17rem, 1fr);
    }
    .facts {
      border-right: 0;
      padding-right: 0;
    }
    .prices {
      grid-column: 1 / -1;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr));
      gap: var(--gap);
      border-top: 1px solid var(--color-border);
      padding-top: var(--gap);
    }
    .prices > :not(:first-child) {
      border: 0;
      padding: 0;
    }
  }
  @container details (width < 34rem) {
    .columns,
    .prices {
      grid-template-columns: minmax(0, 1fr);
    }
    .facts {
      border: 0;
      border-top: 1px solid var(--color-border);
      padding: var(--gap) 0 0;
    }
  }
  @media (width < 720px) {
    .details {
      background: transparent;
      padding: 0.625rem 1rem 1rem;
      font-size: 0.9375rem;
    }
    .columns,
    .prices {
      grid-template-columns: minmax(0, 1fr);
    }
    .columns,
    dl {
      gap: 0;
    }
    .facts {
      border: 0;
      padding: 0;
    }
    .map {
      display: none;
    }
    .actions a {
      min-height: 2.75rem;
    }
    dl > div {
      padding-block: 0.625rem;
      border-bottom: 1px solid var(--color-border);
      align-items: center;
    }
    .numbers {
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr));
    }
    .numbers dd {
      text-align: right;
    }
    .prices {
      border: 0;
    }
  }
</style>
