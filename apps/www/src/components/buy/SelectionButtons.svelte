<script lang="ts">
  let {
    code,
    favorites,
    compared,
    onfavorite,
    oncompare,
    header
  }: {
    readonly code: string;
    readonly favorites: readonly string[];
    readonly compared: readonly string[];
    readonly onfavorite: (code: string) => void;
    readonly oncompare: (code: string) => void;
    readonly header?: boolean;
  } = $props();
</script>

{#snippet star()}
  <button
    aria-pressed={favorites.includes(code)}
    aria-label={`В избранное: ${code}`}
    title="Избранное"
    onclick={() => onfavorite(code)}
  >
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="m12 2 3.1 6.4 7 1-5.1 5 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5.1-5 7-1Z" />
    </svg>
  </button>
{/snippet}
{#if !header}{@render star()}{/if}
<button
  aria-pressed={compared.includes(code)}
  aria-label={`К сравнению: ${code}`}
  title="Сравнить"
  onclick={() => oncompare(code)}
>
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M3 9h6v12H3zM15 3h6v18h-6z" />
  </svg>
</button>
{#if header}{@render star()}{/if}

<style>
  button {
    position: relative;
    display: grid;
    flex: none;
    place-items: center;
    width: 2.5rem;
    height: var(--buy-control-height);
    border-radius: var(--radius-lg);
    color: var(--color-primary);
    cursor: pointer;
  }
  svg {
    width: 1.15rem;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linejoin: round;
    fill: none;
  }
  button:hover {
    background-color: var(--color-primary-soft-2);
  }
  [aria-pressed='true'] svg {
    fill: currentColor;
  }
  @media (width < 720px) {
    button {
      width: 2.75rem;
      border-radius: 50%;
      border: 0.25rem solid transparent;
      background-clip: padding-box;
    }
    [aria-pressed='true'] {
      background-color: var(--color-primary-soft);
    }
  }
</style>
