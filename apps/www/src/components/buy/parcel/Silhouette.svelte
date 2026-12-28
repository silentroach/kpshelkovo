<script lang="ts">
  import type { BuySummary } from '@/components/buy/data/types';

  import { schemeColors, silhouette } from './scheme';

  let { row, size }: { readonly row: BuySummary; readonly size?: number } = $props();
  const shape = $derived(silhouette(row.scheme.rings, size));
</script>

<svg
  viewBox={shape.viewBox}
  width="100%"
  style:color={schemeColors[row.parcel.part]}
  role="img"
  aria-label={`Контур участка ${row.parcel.code}, север сверху`}
>
  <path
    d={shape.d}
    transform="scale(1 -1)"
    fill="currentColor"
    fill-opacity=".19"
    fill-rule="evenodd"
    stroke="currentColor"
    stroke-linejoin="round"
    stroke-width="1.5"
    vector-effect="non-scaling-stroke"
  />
</svg>

<style>
  svg {
    display: block;
    aspect-ratio: 1;
  }
</style>
