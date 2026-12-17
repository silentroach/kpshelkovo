import type { APIRoute, GetStaticPaths } from 'astro';

import { getCatalog } from '@/components/buy/data';
import { detailSchema } from '@/components/buy/detail-schema';

export const getStaticPaths = (async () =>
  (await getCatalog()).map(({ parcel, scheme, offer }) => {
    const detail = detailSchema.parse({
      code: parcel.code,
      labelM: scheme.labelM,
      sides: scheme.sides,
      neighbors: scheme.neighbors,
      history: offer.source === 'developer' ? offer.history : []
    });
    return { params: { code: parcel.code }, props: { body: JSON.stringify(detail) } };
  })) satisfies GetStaticPaths;

export const GET: APIRoute<{ body: string }> = ({ props }) =>
  new Response(props.body, { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
