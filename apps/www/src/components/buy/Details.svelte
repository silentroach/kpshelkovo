<script lang="ts">
  import { count } from '@shelkovo/format';

  import CopyButton from '@/components/CopyButton.svelte';

  import { money } from './format';
  import PriceHistory from './PriceHistory.svelte';
  import Scheme from './Scheme.svelte';
  import type { BuyRow } from './types';

  let {
    row,
    onsimilar
  }: {
    readonly row: BuyRow;
    readonly onsimilar: () => void;
  } = $props();

  const numbers = $derived(row.parcel.cadastralNumbers);
  const comparison = $derived(row.comparison);
  const offer = $derived(row.offer);
  const showPriceInfo = $derived(
    offer.source === 'private' || offer.house || offer.history.length > 1
  );
  const gates = $derived(
    [row.checkpoints.open, row.checkpoints.closed].filter((gate) => gate !== undefined)
  );
</script>

<div class="details">
  <div class="columns">
    <div><Scheme {row} /></div>
    <div class="facts">
      <dl>
        {#if offer.source === 'developer' && offer.status === 'reserved'}
          <div>
            <dt>Статус</dt>
            <dd>Бронь</dd>
          </div>
        {/if}
        {#each gates as gate (gate.slug)}
          <div>
            <dt>
              До {gate.name} по прямой
              {#if gate === row.checkpoints.closed}
                <small>Временно закрыт</small>
              {/if}
            </dt>
            <dd>{Math.round(gate.meters).toLocaleString('ru-RU')} м</dd>
          </div>
        {/each}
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
      <a
        class="ui-link"
        href={`/map/?p=${encodeURIComponent(row.parcel.code)}`}
        target="_blank"
        rel="noopener"
      >
        Показать на карте
      </a>
    </div>
    {#if showPriceInfo || comparison}
      <div class="prices">
        {#if showPriceInfo}
          <div>
            {#if offer.house}
              <p>В цену входит дом.</p>
            {/if}
            <PriceHistory {offer} />
          </div>
        {/if}
        {#if comparison}
          {const diff = $derived(Math.abs(comparison.difference))}
          {const percent = $derived(Math.abs(comparison.percent))}
          <div class="similar">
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
            <button type="button" class="ui-link" onclick={onsimilar}>
              Посмотреть
              {count(comparison.codes.length, [
                'похожий участок',
                'похожих участка',
                'похожих участков'
              ])}
            </button>
          </div>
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
  small {
    display: block;
    font-size: 0.8125rem;
    color: var(--color-text-muted);
  }
  dd {
    font-weight: 600;
  }
  .numbers {
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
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
  .similar:not(:first-child) {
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
    .similar:not(:first-child) {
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
    .facts > a {
      display: none;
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
