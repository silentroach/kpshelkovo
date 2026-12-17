<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    value,
    label,
    success,
    children
  }: {
    readonly value: string;
    readonly label: string;
    readonly success: string;
    readonly children?: Snippet;
  } = $props();
</script>

<ui-copy-button>
  <button
    type="button"
    class={children ? 'ui-link' : 'ui-btn ui-btn-sm ui-btn-outline'}
    {value}
    aria-label={label}
    data-success={success}
  >
    {#if children}
      {@render children()}
    {:else}
      {label}
    {/if}
  </button>
  <label hidden>
    Скопируйте текст вручную
    <input class="ui-input" type="text" readonly {value} />
  </label>
  <span data-toast role="status" aria-atomic="true"></span>
</ui-copy-button>

<style>
  .ui-link {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    min-height: 2rem;
    text-align: left;
    cursor: pointer;
    font-weight: 600;
  }
</style>
