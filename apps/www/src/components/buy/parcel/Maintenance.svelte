<script lang="ts">
  import type { BuySummary } from '@/components/buy/data/types';
  import { money } from '@/components/buy/format';

  import { maintenance } from './maintenance';

  let { row }: { readonly row: Pick<BuySummary, 'parcel'> } = $props();
  const cost = $derived(maintenance(row.parcel.areaM2));
</script>

{#if cost}
  <p>
    <a class="ui-link" href="/kb/ok/service-list/">Обслуживание ОК</a>
    <strong>≈ {money(cost.month)} в месяц</strong>
  </p>
{/if}
