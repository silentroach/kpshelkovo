import { defaultTreeAdapter, parse } from 'parse5';
import type { DefaultTreeAdapterMap } from 'parse5';

import type { ParcelPart } from './schema.ts';
import { GenplanPagePlotSchema, GenplanSnapshotSchema } from './source-schemas.ts';
import type { GenplanSnapshot } from './source-schemas.ts';

const attribute = (element: DefaultTreeAdapterMap['element'], name: string) =>
  element.attrs.find((attr) => attr.name === name)?.value;

const readHouse = (card: DefaultTreeAdapterMap['element'], id: string) => {
  let marker = false;
  const text: string[] = [];
  const collect = (element: DefaultTreeAdapterMap['element']): void => {
    if (['script', 'style', 'li'].includes(element.tagName)) {
      return;
    }
    if (element.tagName === 'img' && attribute(element, 'src')?.endsWith('/house-48.png')) {
      marker = true;
    }
    for (const child of element.childNodes) {
      if (defaultTreeAdapter.isTextNode(child)) {
        text.push(child.value);
      }
      if (defaultTreeAdapter.isElementNode(child)) {
        collect(child);
      }
    }
  };
  collect(card);
  if (!marker) {
    return;
  }

  const content = text.join(' ');
  const title = /Участок\s+(\S+)/i.exec(content)?.[1];
  if (title && title !== id) {
    throw new Error(`house card ${id} names plot ${title}`);
  }
  const areas = [...content.matchAll(/Дом\s+(\d+(?:[.,]\d+)?)\s*м\s*[²2]/gi)];
  if (areas.length > 1) {
    throw new Error(`ambiguous house area for ${id}`);
  }
  const area = areas[0]?.[1];
  return { areaM2: area ? Number(area.replace(',', '.')) : undefined };
};

export const parseGenplanPage = (
  html: string,
  part: ParcelPart,
  page: string,
  capturedAt: string
): GenplanSnapshot => {
  const scripts: string[] = [];
  const houses = new Map<string, { readonly areaM2?: number }>();
  const visit = (node: DefaultTreeAdapterMap['parentNode'], plotId?: string): void => {
    if (defaultTreeAdapter.isElementNode(node)) {
      if (node.tagName === 'li') {
        plotId = attribute(node, 'data-id');
      }
      if (plotId && attribute(node, 'class')?.split(/\s+/).includes('about-object')) {
        const house = readHouse(node, plotId);
        if (house) {
          if (houses.has(plotId)) {
            throw new Error(`${page}: duplicate house card ${plotId}`);
          }
          houses.set(plotId, house);
        }
      }
    }
    if (defaultTreeAdapter.isElementNode(node) && node.tagName === 'script') {
      const text = (defaultTreeAdapter.getChildNodes(node) ?? [])
        .filter(defaultTreeAdapter.isTextNode)
        .map(defaultTreeAdapter.getTextNodeContent)
        .join('')
        .trim();
      if (text.includes("window['houses_data']")) {
        scripts.push(text);
      }
    }
    for (const child of defaultTreeAdapter.getChildNodes(node)) {
      if (defaultTreeAdapter.isElementNode(child)) {
        visit(child, plotId);
      }
    }
  };
  visit(parse(html));
  if (scripts.length !== 1) {
    throw new Error(
      `${page}: expected exactly one houses_data assignment, found ${scripts.length}`
    );
  }
  const json = /^window\['houses_data'\]\s*=\s*(\[[\s\S]*\]);?$/.exec(scripts[0] ?? '')?.[1];
  if (!json) {
    throw new Error(`${page}: unsupported houses_data script`);
  }
  const source = GenplanPagePlotSchema.array().min(1).parse(JSON.parse(json));
  for (const id of houses.keys()) {
    if (!source.some((plot) => plot.id === id)) {
      throw new Error(`${page}: house card for unknown plot ${id}`);
    }
  }
  return GenplanSnapshotSchema.parse({
    part,
    page,
    capturedAt,
    plots: source.map((plot) => ({
      id: plot.id,
      cadastralReference: plot.cadastral_number ?? undefined,
      status: plot.status,
      location: plot.location,
      objectprice: plot.objectprice ?? undefined,
      secondary_sale: plot.secondary_sale === 'Да' ? plot.secondary_sale : undefined,
      house: houses.get(plot.id)
    }))
  });
};
