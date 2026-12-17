<script lang="ts">
  let { pressed = $bindable() }: { pressed: boolean } = $props();
  const label = 'Показать только отличающиеся свойства';
</script>

<button
  type="button"
  aria-pressed={pressed}
  aria-label={label}
  title={pressed ? 'Показать все свойства' : label}
  class={['ui-pill', pressed ? 'ui-pill-warning' : 'ui-pill-muted']}
  onclick={() => (pressed = !pressed)}
>
  <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
    <path
      d="M3 4.75A.75.75 0 0 1 3.75 4h12.5a.75.75 0 0 1 .57 1.238L12 10.84V15a.75.75 0 0 1-.352.636l-2.5 1.563A.75.75 0 0 1 8 16.563v-5.722L3.18 5.238A.75.75 0 0 1 3 4.75Z"
    />
  </svg>
</button>

<style>
  button {
    min-height: 2.25rem;
    padding: 0.375rem 0.75rem;
    cursor: pointer;
    transition: opacity 0.1s cubic-bezier(0.4, 0, 0.2, 1);
  }
  button:hover {
    opacity: 0.9;
  }
  button:active {
    opacity: 0.8;
  }
  svg {
    width: 1rem;
    height: 1rem;
  }
</style>
