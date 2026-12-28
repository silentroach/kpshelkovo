import type { InferGetStaticPropsType } from 'astro';

import { getCatalog } from '@/components/buy/data/catalog';
import { offerPreview } from '@/components/buy/seo/offer-seo-image';
import { offerPath } from '@/lib/parcels/offer-path';

export async function getStaticPaths() {
  return (await getCatalog()).map(({ parcel, scheme }) => {
    const [, , area, number] = offerPath(parcel.code).split('/');
    return { params: { area, number }, props: { parcel, scheme } };
  });
}

export async function GET({ props }: { props: InferGetStaticPropsType<typeof getStaticPaths> }) {
  const png = await offerPreview(props.parcel, props.scheme);
  return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png' } });
}
