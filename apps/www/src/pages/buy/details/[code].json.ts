import type { APIRoute, GetStaticPaths } from 'astro';

import { getCatalog } from '@/components/buy/data/catalog';
import { buildDetail } from '@/components/buy/data/detail-public';

export const getStaticPaths = (async () =>
  (await getCatalog()).map(({ parcel, scheme, offer }) => {
    const detail = buildDetail(parcel.code, scheme, offer);
    return { params: { code: parcel.code }, props: { body: JSON.stringify(detail) } };
  })) satisfies GetStaticPaths;

export const GET: APIRoute<{ body: string }> = ({ props }) =>
  new Response(props.body, { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
