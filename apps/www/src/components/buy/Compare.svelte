<script lang="ts">
  import { onMount, tick } from 'svelte';

  import CopyButton from '@/components/CopyButton.svelte';
  import { openDialog, setupDialogs } from '@/components/dialog';
  import DifferencesToggle from '@/components/DifferencesToggle.svelte';

  import '@/components/dialog.css';
  import '@/components/removable-chip.css';
  import { clearToast, showToast } from '@/components/toast';

  import CompareTable from './CompareTable.svelte';
  import { numberLabel, partName } from './format';
  import {
    compareLimit,
    comparisonLink,
    replaceComparison,
    restoreSelection,
    saveSelection,
    toggleCode,
    updateFavorites
  } from './selection';
  import type { BuySummary } from './types';

  let {
    rows,
    favorites = $bindable(),
    compared = $bindable()
  }: {
    readonly rows: readonly BuySummary[];
    favorites: string[];
    compared: string[];
  } = $props();

  const catalog = $derived(new Map(rows.map((row) => [row.parcel.code, row])));
  const selected = $derived(compared.map((code) => catalog.get(code)!));
  let dialog: HTMLDialogElement;
  let tray = $state<HTMLElement>();
  let notice: HTMLElement;
  let trayHeight = $state(0);
  let link = $state('');
  let warning = $state('');
  let visible = $state(false);
  let differences = $state(false);
  let lastTrigger: HTMLElement | undefined;
  let favoritesInMemory = false;

  onMount(() => {
    setupDialogs(document);
    const shared = new URL(location.href).searchParams.get('compare');
    const selection = restoreSelection(catalog, shared);
    favorites = selection.favorites;
    compared = selection.compared;
    if (selection.missing) {
      warning = 'Некоторых предложений уже нет в каталоге';
    }
    if (selection.truncated) {
      warning = 'Показаны первые шесть доступных участков';
    }
    if (shared !== null) {
      if (compared.length >= 2) {
        replaceComparison(compared);
        open();
        return;
      }
      warning = 'По этой ссылке осталось меньше двух предложений. Выберите участки для сравнения.';
    }
    if (warning || selection.unavailable) {
      showToast(notice, warning || 'Браузер не разрешил прочитать сохранённые участки');
      warning = '';
    }
  });

  export function toggleFavorite(code: string) {
    if (!catalog.has(code)) {
      return;
    }
    if (favoritesInMemory) {
      favorites = toggleCode(favorites, code);
      return;
    }
    const result = updateFavorites(catalog, favorites, code);
    favorites = result.favorites;
    if (!result.saved) {
      favoritesInMemory = true;
      showToast(notice, 'Избранное доступно только в этой вкладке');
    }
  }

  function update(codes: string[]) {
    if (link) {
      clearToast();
    }
    compared = codes;
    link = '';
    replaceComparison(compared);
    if (dialog.open && compared.length < 2) {
      dialog.close();
    }
    if (!saveSelection('compared', compared)) {
      showToast(dialog.open ? dialog : notice, 'Сравнение доступно только в этой вкладке');
    }
  }

  export function toggleCompare(code: string) {
    if (!catalog.has(code)) {
      return;
    }
    const next = toggleCode(compared, code);
    if (next.length > compareLimit) {
      showToast(notice, 'Можно сравнить до шести участков. Уберите один, чтобы добавить другой.');
      return;
    }
    if (document.activeElement instanceof HTMLButtonElement) {
      lastTrigger = document.activeElement;
    }
    update(next);
  }

  function open(event?: MouseEvent) {
    if (compared.length < 2) {
      showToast(
        notice,
        compared.length ? 'Выберите ещё один участок' : 'Выберите хотя бы два участка для сравнения'
      );
      return;
    }
    visible = true;
    openDialog(dialog, event);
  }

  function close() {
    if (dialog.open) {
      return;
    }
    visible = false;
    differences = false;
    warning = '';
    link = '';
    if (document.activeElement === document.body || dialog.contains(document.activeElement)) {
      tray?.querySelector<HTMLButtonElement>('[aria-controls="buy-compare"]')?.focus();
    }
  }

  function focusCatalog() {
    const target = lastTrigger?.isConnected
      ? lastTrigger
      : dialog.parentElement?.querySelector('h1');
    target?.focus();
  }

  async function remove(code: string) {
    const index = compared.indexOf(code);
    update(toggleCode(compared, code));
    await tick();
    if (!compared.length) {
      focusCatalog();
      return;
    }
    const buttons = dialog.open
      ? dialog.querySelectorAll<HTMLButtonElement>('[data-remove]')
      : tray?.querySelectorAll<HTMLButtonElement>('[data-removable-chip]');
    if (!buttons) {
      return;
    }
    buttons[Math.min(index, buttons.length - 1)]?.focus();
  }

  async function showLink(show: boolean) {
    clearToast();
    link = show ? comparisonLink(location.origin, compared) : '';
    await tick();
    dialog
      .querySelector<HTMLButtonElement>(show ? 'ui-copy-button button' : '[data-share]')
      ?.focus();
  }
</script>

<span data-toast role="status" aria-atomic="true" bind:this={notice}></span>
{#if selected.length}
  <div style:height={`${trayHeight}px`} aria-hidden="true"></div>
  <section bind:this={tray} bind:offsetHeight={trayHeight} aria-label="Участки для сравнения">
    <div class="chips">
      {#each selected as row (row.parcel.code)}
        {@const label = numberLabel(row)}
        <button
          type="button"
          class="ui-btn ui-btn-sm ui-btn-primary ui-btn-soft"
          data-removable-chip
          value={row.parcel.code}
          aria-label={`Убрать ${label}, ${partName(row.parcel.part)} из сравнения`}
          onclick={() => remove(row.parcel.code)}
        >
          <span data-removable-chip-label>
            {label}
            {#if selected.some((item) => item !== row && numberLabel(item) === label)}
              {partName(row.parcel.part)}
            {/if}
          </span>
          <span aria-hidden="true">×</span>
        </button>
      {/each}
    </div>
    {#if selected.length > 1}
      <button
        class="ui-btn ui-btn-md ui-btn-solid"
        type="button"
        aria-haspopup="dialog"
        aria-controls="buy-compare"
        onclick={open}
      >
        Сравнить
      </button>
    {:else}
      <span>Выберите ещё участок</span>
    {/if}
    <button
      class="ui-btn ui-btn-sm ui-btn-ghost"
      type="button"
      onclick={() => {
        update([]);
        focusCatalog();
      }}
    >
      Очистить
    </button>
  </section>
{/if}

<dialog
  bind:this={dialog}
  id="buy-compare"
  class="ui-dialog wide"
  aria-labelledby="buy-compare-title"
  onclose={close}
>
  <header>
    <h2 class="ui-card-title" id="buy-compare-title">Сравнение участков</h2>
    <form method="dialog">
      <button class="ui-btn ui-btn-ghost" type="submit" aria-label="Закрыть">
        <span aria-hidden="true">×</span>
      </button>
    </form>
  </header>
  <span data-toast role="status" aria-atomic="true"></span>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex (keyboard scrolling at large text sizes) -->
  <div class="content" tabindex="0">
    {#if visible && selected.length >= 2}
      <div class="comparison" hidden={!!link}>
        {#if warning}<p>{warning}</p>{/if}
        <div class="tools">
          <button
            type="button"
            class="ui-btn ui-btn-sm ui-btn-outline"
            data-share
            onclick={() => showLink(true)}
          >
            Получить ссылку
          </button>
          <DifferencesToggle bind:pressed={differences} />
        </div>
        <CompareTable rows={selected} {remove} {differences} />
      </div>
      {#if link}
        <div class="share">
          <p>{link}</p>
          <CopyButton value={link} label="Скопировать ссылку" success="Ссылка скопирована" />
          <button
            type="button"
            class="ui-btn ui-btn-sm ui-btn-outline"
            onclick={() => showLink(false)}
          >
            Вернуться к сравнению
          </button>
        </div>
      {/if}
    {/if}
  </div>
</dialog>

<style>
  section,
  .chips,
  .share {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  section,
  .share {
    flex-wrap: wrap;
  }
  section {
    position: fixed;
    z-index: 40;
    inset-inline: 0;
    inset-block-end: 0;
    justify-content: center;
    padding: 0.5rem 0.75rem calc(0.5rem + env(safe-area-inset-bottom));
    background: var(--color-surface);
    border-block-start: 1px solid var(--color-border);
    box-shadow: var(--shadow-2);
    font-size: 0.875rem;
    max-height: 40dvh;
    overflow: auto;
  }
  .chips {
    overflow-x: auto;
    padding: 4px;
  }
  .chips button {
    flex-shrink: 0;
  }
  .content,
  .comparison:not([hidden]) {
    display: flex;
    flex-direction: column;
  }
  .comparison {
    min-block-size: 12rem;
  }
  .tools {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.75rem;
  }
  .share p {
    flex-basis: 100%;
    overflow-wrap: anywhere;
  }
</style>
