<script lang="ts">
  import { count } from '@shelkovo/format';
  import { onMount } from 'svelte';

  import type { BuySummary } from '@/components/buy/data/types';

  import '@/components/dialog.css';

  import { money, numberLabel, partName } from '@/components/buy/format';
  import { setupDialogs } from '@/components/dialog';

  let { row }: { readonly row: BuySummary } = $props();
  const id = $props.id();
  onMount(() => setupDialogs(document));
</script>

{#if row.comparison}
  {const total = $derived(row.comparison.codes.length)}
  {const middle = $derived(Math.ceil(total / 2))}
  <button
    type="button"
    class="ui-btn ui-btn-sm ui-btn-ghost"
    data-dialog-open
    aria-haspopup="dialog"
    aria-controls={id}
  >
    Как считаем
  </button>
  <dialog {id} class="ui-dialog" aria-labelledby={`${id}-title`}>
    <header>
      <h2 class="ui-card-title" id={`${id}-title`}>Как считаем медиану</h2>
      <form method="dialog">
        <button type="submit" class="ui-btn ui-btn-ghost" aria-label="Закрыть">
          <span aria-hidden="true">×</span>
        </button>
      </form>
    </header>
    <!-- svelte-ignore a11y_no_noninteractive_tabindex (keyboard scrolling at large text sizes) -->
    <div class="content" tabindex="0">
      <dl>
        <div>
          <dt>{numberLabel(row)} · {partName(row.parcel.part)}</dt>
          <dd>{money(row.unitPrice)} за сотку</dd>
        </div>
        <div>
          <dt>Медиана</dt>
          <dd>{money(row.comparison.median)} за сотку</dd>
        </div>
      </dl>
      <p>
        Для сравнения взяли
        {count(total, ['другой участок', 'других участка', 'других участков'])} без дома в той же
        части посёлка. У них те же особенности расположения, что и у {numberLabel(row)}, а площадь
        отличается не больше чем на 20%.
      </p>
      <p>
        Расположили цены за сотку от меньшей к большей.
        {#if total % 2}
          Взяли цену в середине списка ({middle}-ю из {total}). Это и есть медиана.
        {:else}
          В середине списка две цены ({middle}-я и {middle + 1}-я). Их среднее и есть медиана.
        {/if}
      </p>
      <p>
        В расчёт входят частные объявления и предложения застройщика, включая участки под бронью.
        Фильтры не влияют на медиану.
      </p>
    </div>
  </dialog>
{/if}

<style>
  dialog {
    font: 400 1rem/1.5 var(--font-body);
    text-align: left;
    white-space: normal;
  }
  dl > div {
    display: flex;
    justify-content: space-between;
    gap: 0.25rem 1rem;
    flex-wrap: wrap;
    padding-bottom: 0.375rem;
  }
  dd {
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  p {
    margin-top: 0.875rem;
  }
</style>
