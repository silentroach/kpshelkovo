import type { APIRoute, GetStaticPaths } from 'astro';

import { getBuySnapshot } from '@/components/buy/data/catalog';

export const getStaticPaths = (async () => {
  const { version, body } = await getBuySnapshot();
  return [{ params: { version }, props: { body } }];
}) satisfies GetStaticPaths;

export const GET: APIRoute<{ body: string }> = ({ props }) =>
  new Response(props.body, { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
