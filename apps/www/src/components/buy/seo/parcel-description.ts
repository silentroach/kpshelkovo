import { formatNumberUnitRu, pluralize } from '@shelkovo/format';

import type { BuySummary } from '@/components/buy/data/types';
import { featureName, numberLabel, walkingMinutes } from '@/components/buy/format';
import { parcelPartName } from '@/lib/parcels/designation';
import type { Place } from '@/lib/places/types';

function surface(access: BuySummary['access']) {
  if (!access?.roadM || access.asphaltM === undefined) {
    return;
  }
  if (!access.asphaltM) {
    return 'щебень';
  }
  return access.asphaltM < access.roadM ? 'асфальт и щебень' : 'асфальт';
}

export function parcelDescription(
  row: Pick<BuySummary, 'parcel' | 'access'>,
  places: ReadonlyMap<string, Pick<Place, 'name'>>,
  offer?: BuySummary['offer']
): string {
  const { parcel, access } = row;
  const [feature] = parcel.features;
  const adjective = feature === 'forest_plot' || feature === 'meadow';
  const kind = adjective ? `${featureName(feature)} участок` : 'Участок';
  const location = `в ${parcelPartName(parcel.code)}`;
  const detail = feature && !adjective ? ` ${featureName(feature).toLowerCase()}` : '';
  const reserved = offer?.source === 'developer' && offer.status === 'reserved';
  const heading = `${kind} ${numberLabel(row)} ${location}${detail}${reserved ? ' забронирован' : ''}`;
  const facts = [];
  if (parcel.areaM2) {
    const area = parcel.areaM2 / 100;
    const unit = Number.isInteger(area) ? pluralize(area, ['сотка', 'сотки', 'соток']) : 'сотки';
    facts.push(formatNumberUnitRu(area, unit, { maximumFractionDigits: 2 }));
  }
  if (offer?.house) {
    facts.push(offer.house.areaM2 ? `дом ${formatNumberUnitRu(offer.house.areaM2, 'м²')}` : 'дом');
  }
  const road = surface(access);
  if (road) {
    facts.push(`вдоль участка ${road}`);
  }
  const description = `${heading}${facts.length ? `: ${facts.join(', ')}` : ''}.`;
  let result = description;
  const routes = [];
  for (const { slug, category, meters } of access?.walks ?? []) {
    if (category === 'checkpoint' || category === 'closed-checkpoint') {
      continue;
    }
    const minutes = walkingMinutes(meters);
    const place = places.get(slug);
    if (minutes > 20 || !place) {
      continue;
    }
    const name = place.name.replace(/^(Детская площадка|Лыжня|Пляж)(?=\s|$)/u, (word) =>
      word.toLowerCase()
    );
    const time = formatNumberUnitRu(minutes, pluralize(minutes, ['минута', 'минуты', 'минут']));
    routes.push(`${name} — ${time}`);
    const candidate = `${description} В пешей доступности: ${routes.join(', ')}.`;
    if (candidate.length > 170) {
      break;
    }
    result = candidate;
    if (routes.length === 2) {
      break;
    }
  }
  return result;
}
