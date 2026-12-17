<script lang="ts">
  import { count } from '@shelkovo/format';
  import { onMount } from 'svelte';

  import { setupDialogs } from '@/components/dialog';

  import '@/components/dialog.css';

  import { money, numberLabel, partName } from './format';
  import type { BuySummary } from './types';

  let { row }: { readonly row: BuySummary } = $props();
  const id = $props.id();
  onMount(() => setupDialogs(document));
</script>

{#if row.comparison}
  <button
    type="button"
    class="ui-btn ui-btn-sm ui-btn-ghost"
    data-dialog-open
    aria-haspopup="dialog"
    aria-controls={id}>Как считаем</button
  >
  <dialog {id} class="ui-dialog" aria-labelledby={`${id}-title`}>
    <header>
      <h2 class="ui-card-title" id={`${id}-title`}>Как считаем медиану</h2>
      <form method="dialog">
        <button type="submit" class="ui-btn ui-btn-ghost" aria-label="Закрыть"
          ><span aria-hidden="true">×</span></button
        >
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
        Для сравнения с {numberLabel(row)} взяли {count(row.comparison.codes.length, [
          'участок',
          'участка',
          'участков'
        ])}
        без дома в той же части посёлка с теми же особенностями расположения. Площадь отличается не больше
        чем на 20%.
      </p>
      <p>
        Учитываем свободные и забронированные участки застройщика, а также частные объявления. Если
        есть частное объявление, берём только его цену. Сам участок {numberLabel(row)} в расчёт не входит.
        Фильтры в таблице на расчёт не влияют.
      </p>
      <p>
        Сортируем цены сотки по возрастанию и берём цену в середине списка. Это медиана. Если цен
        чётное число, берём среднее двух центральных цен.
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
