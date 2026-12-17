<script lang="ts">
  import DifferencesToggle from '@/components/DifferencesToggle.svelte';

  import type { ComparisonStatus, ComparisonTableProps } from './comparison-table.types';

  let { title = '', itemHeading, rows, showShelkovo }: ComparisonTableProps = $props();
  let showOnlyDifferences = $state(false);

  const visibleRows = $derived(
    showOnlyDifferences && showShelkovo
      ? rows.filter((row) => row.value !== row.shelkovoValue)
      : rows
  );
</script>

<div>
  {#if title}
    <div class="table-header">
      <h2 class="table-title">
        {title}
      </h2>
      {#if showShelkovo}
        <DifferencesToggle bind:pressed={showOnlyDifferences} />
      {/if}
    </div>
  {/if}

  {#snippet badge(status: ComparisonStatus)}
    <span class="ui-badge {status.tone}">
      <span class="status-icon" aria-hidden="true">{status.icon}</span>
      <span class="status-text">{status.text}</span>
    </span>
  {/snippet}

  <!-- Фокус нужен, чтобы стрелками прокручивать таблицу. -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div
    class="ui-sticky-table-shell ui-sticky-table-surface"
    data-ui-sticky-table-shell
    role="region"
    tabindex="0"
    aria-label={title ? `${title}: таблица сравнения` : 'Таблица сравнения'}
    style="--ui-sticky-table-min-width: 100%"
  >
    <table class="ui-table ui-sticky-table comparison-grid">
      <thead>
        <tr class="ui-table-head ui-sticky-table-head">
          <th class="item-heading">{itemHeading}</th>
          <th class="status-column">Статус</th>
          {#if showShelkovo}
            <th class="status-column">Шелково</th>
          {/if}
        </tr>
      </thead>
      <tbody>
        {#if visibleRows.length === 0}
          <tr class="ui-table-row">
            <td class="ui-table-cell empty-state" colspan={showShelkovo ? 3 : 2}>
              Отличий с Шелково не найдено
            </td>
          </tr>
        {:else}
          {#each visibleRows as row (row.key)}
            <tr class="ui-table-row">
              <td class="ui-table-cell item-cell">
                {row.label}
              </td>
              <td class="ui-table-cell ui-table-cell-center" aria-label={row.status.text}>
                {@render badge(row.status)}
              </td>
              {#if showShelkovo}
                <td class="ui-table-cell ui-table-cell-center" aria-label={row.shelkovoStatus.text}>
                  {@render badge(row.shelkovoStatus)}
                </td>
              {/if}
            </tr>
          {/each}
        {/if}
      </tbody>
    </table>
  </div>
</div>

<style>
  .table-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 1.25rem;
  }

  .table-title {
    color: var(--color-text);
    font-size: 1.25rem;
    line-height: 1.75rem;
  }

  .status-icon {
    width: 1rem;
    height: 1rem;
  }

  .status-icon {
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .status-text {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .comparison-grid {
    table-layout: fixed;
  }

  .item-heading,
  .item-cell {
    overflow-wrap: break-word;
  }

  .status-column {
    width: 5.5rem;
    text-align: center;
  }

  .empty-state {
    color: var(--color-text-muted);
    font-size: 0.875rem;
    line-height: 1.25rem;
    text-align: center;
  }

  .item-cell {
    color: var(--color-text);
    font-size: 0.875rem;
    line-height: 1.25rem;
  }

  @media screen and (width < 40rem) {
    .ui-table-cell-center {
      padding-inline: 0.25rem;
    }

    .ui-badge {
      width: 2rem;
      height: 2rem;
      justify-content: center;
      padding: 0;
    }

    .status-text {
      display: none;
    }
  }

  @media (min-width: 40rem) {
    .status-column {
      width: 12rem;
    }
  }
</style>
