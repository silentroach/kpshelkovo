<script lang="ts">
  import type { ParcelPart } from '@/lib/parcels/schema';

  let { code, part }: { readonly code?: string; readonly part?: ParcelPart } = $props();
</script>

<a
  class="ui-btn ui-icon-action"
  href={code ? `/map/?p=${encodeURIComponent(code)}` : `/map/?l=${part ?? 'parcels'}`}
  aria-label={code ? `Участок ${code} на карте` : 'Участки на карте'}
  target={code ? '_blank' : undefined}
  rel="noopener"
>
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.6"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d="m9 18-6 3V6l6-3 6 3 6-3v15l-6 3-6-3Zm0 0V3m6 18V6" />
  </svg>
</a>

<style>
  a.ui-btn {
    display: none;
  }
  @media (width < 720px) {
    a.ui-btn {
      display: grid;
      place-items: center;
      flex: none;
      width: 2.75rem;
      height: 2.75rem;
      padding: 0;
      border: 2px solid transparent;
      border-radius: 50%;
      background: color-mix(in oklch, var(--color-accent-soft) 48%, transparent) padding-box;
      box-shadow: inset 0 0 0 1px color-mix(in oklch, var(--color-accent-text) 18%, transparent);
    }
    a.ui-btn:is(:hover, :focus-visible) {
      background-color: var(--color-accent-soft);
    }
    svg {
      width: 1.125rem;
    }
  }
</style>
