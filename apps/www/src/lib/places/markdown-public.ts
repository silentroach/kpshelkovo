import { normalizeCoordinate } from '@/lib/geometry/coordinate-precision';
import { absoluteUrl } from '@/lib/site';

import { toPublicOpeningHours } from './map-public';
import type { PlaceMarkdownPublicDto } from './markdown-public-dto';
import { PLACE_TIME_ZONE } from './opening-hours';
import { placesMarkdownUrl } from './routes';
import type { Place } from './types';

export const toPlaceMarkdownPublic = (place: Place): PlaceMarkdownPublicDto => {
  const openingHours = place.openingHours ? toPublicOpeningHours(place.openingHours) : undefined;

  return {
    title: place.name,
    category: place.category,
    status: place.status,
    availability: place.availability,
    closures: place.closures?.map(({ startIso, endIso, sourceUrl }) => ({
      start: startIso,
      end: endIso,
      url: sourceUrl ? absoluteUrl(sourceUrl) : undefined
    })),
    address: place.address,
    map: {
      url: absoluteUrl(place.mapUrl),
      coordinates: {
        lat: normalizeCoordinate(place.coordinates.lat),
        lng: normalizeCoordinate(place.coordinates.lng)
      }
    },
    html_url: place.canonical,
    contact_url: place.contact ? absoluteUrl(place.contact.url) : undefined,
    index_url: absoluteUrl(placesMarkdownUrl()),
    opening_hours: openingHours
      ? {
          timezone: PLACE_TIME_ZONE,
          periods: openingHours.periods,
          description: openingHours.description
        }
      : undefined
  };
};
