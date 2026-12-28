import { formatNumberUnitRu } from '@shelkovo/format';
import sharp from 'sharp';

import type { BuyRow } from '@/components/buy/data/types';
import { schemeColors, schemeLayout } from '@/components/buy/parcel/scheme';
import { formatParcelLabel } from '@/components/places/parcel-label';
import { parcelPartName } from '@/lib/parcels/designation';
import type { Parcel } from '@/lib/parcels/types';

import { previewHeight, previewWidth } from './offer-seo';
import { headline, regular, semibold } from './preview-fonts';

export function offerPreview(
  parcel: Pick<Parcel, 'code' | 'part' | 'areaM2' | 'aliases' | 'cadastralParts'>,
  scheme: BuyRow['scheme']
) {
  const plan = schemeLayout(scheme);
  const color = schemeColors[parcel.part];
  const number = formatParcelLabel({
    code: parcel.code,
    aliases: parcel.aliases,
    multipleCadastralParcels: parcel.cadastralParts.length > 1
  });
  const area = parcel.areaM2
    ? formatNumberUnitRu(parcel.areaM2 / 100, 'сот.', { maximumFractionDigits: 2 })
    : '';
  const neighbors = plan.plots.map(({ d }) => `<path d="${d}"/>`).join('');
  const roads = (asphalt: boolean) =>
    plan.roads
      .filter((road) => road.asphalt === asphalt)
      .map(({ start, end }) => `M${start}L${end}`)
      .join('');
  const gravel = roads(false);
  const junctions = plan.junctions
    .map(
      ({ point: [x, y], asphalt }) =>
        `<circle cx="${x}" cy="${y}" r="${plan.roadWidth / 2}" fill="${asphalt ? '#7b858e' : '#e8cda6'}"/>`
    )
    .join('');
  const vertices = plan.vertices.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.5"/>`).join('');
  const title = `Участок ${number}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${previewWidth}" height="${previewHeight}">
    <defs>
      <linearGradient id="fade">
        <stop stop-color="white"/>
        <stop offset=".18" stop-color="white" stop-opacity="0"/>
        <stop offset=".82" stop-color="white" stop-opacity="0"/>
        <stop offset="1" stop-color="white"/>
      </linearGradient>
      <linearGradient id="vertical" href="#fade" x2="0%" y2="100%"/>
      <rect id="frame" x="-130" y="-110" width="260" height="220"/>
      <clipPath id="context"><use href="#frame"/></clipPath>
    </defs>
    <rect width="100%" height="100%" fill="white"/>
    <g transform="translate(865 315) scale(2.3)" fill-rule="evenodd" stroke-linejoin="round">
      <g clip-path="url(#context)">
        <g fill="none" stroke-width="${plan.roadWidth}">
          ${junctions}
          <path d="${gravel}" stroke="#e8cda6"/>
          <path d="${gravel}" stroke="#b27a35" stroke-width="2" stroke-dasharray="5 3"/>
          <path d="${roads(true)}" stroke="#7b858e"/>
        </g>
        <g fill="#edf2f4" stroke="#85989f">${neighbors}</g>
        <use href="#frame" fill="url(#fade)"/>
        <use href="#frame" fill="url(#vertical)"/>
      </g>
      <path d="${plan.d}" fill="${color}" fill-opacity=".19" stroke="${color}" stroke-width="2"/>
      <g fill="white" stroke="${color}" stroke-width="1.2">${vertices}</g>
    </g>
    <g fill="#20332a">
      <g fill="${color}">${semibold(parcelPartName(parcel.code), 38, 68, 212)}</g>
      ${headline(title, 72, 64, 310)}
      ${area ? regular(area, 52, 68, 391) : ''}
      <g fill="#52695f">${regular('Шелково Онлайн', 30, 68, 561)}</g>
    </g>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
