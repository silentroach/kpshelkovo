import type { GraphEntity } from '@jdevalk/seo-graph-core';
import { extractMarkdownText } from '@shelkovo/markdown';

import type { PageEntity } from '@/lib/json-ld-types';

import { eventExportEnd } from './end';
import { toPublicEventCoordinates } from './public-coordinates';
import type { EventParticipant, EventRecord } from './types';

const participantSchema = (person: EventParticipant): GraphEntity => ({
  '@type': person.type === 'person' ? 'Person' : 'Organization',
  name: person.name
});

export const buildEventJsonLd = (event: EventRecord, siteUrl: string): PageEntity => {
  const url = new URL(event.url, siteUrl).href;
  const coordinates = toPublicEventCoordinates(event.coordinates);
  const state =
    event.status === 'cancelled'
      ? 'Отменено. '
      : event.status === 'conditional'
        ? 'При наборе группы. '
        : '';
  return {
    '@type': 'Event',
    '@id': `${url}#event`,
    url,
    mainEntityOfPage: url,
    name: event.title,
    description: [
      `${state}${extractMarkdownText(event.body) ?? ''}`,
      event.price ? `Цена: ${event.price}.` : undefined,
      event.audience ? `Участники: ${event.audience}.` : undefined
    ]
      .filter(Boolean)
      .join(' '),
    inLanguage: 'ru-RU',
    startDate: event.timePrecision === 'date' ? event.startsDate : event.startsIso,
    endDate:
      event.through ??
      event.endsIso ??
      (event.startsAt ? eventExportEnd(event.startsAt).toISOString() : undefined),
    eventStatus:
      event.status === 'conditional'
        ? undefined
        : `https://schema.org/${event.status === 'cancelled' ? 'EventCancelled' : 'EventScheduled'}`,
    subjectOf: { '@type': 'WebPage', url: event.sourceUrl },
    location:
      event.location || event.coordinates
        ? {
            '@type': 'Place',
            name: event.location,
            url: event.place?.canonical,
            address: event.place ? event.place.address : event.location,
            geo: coordinates
              ? {
                  '@type': 'GeoCoordinates',
                  latitude: coordinates.lat,
                  longitude: coordinates.lng
                }
              : undefined
          }
        : undefined,
    organizer: event.organizer ? participantSchema(event.organizer) : undefined,
    performer: event.performer?.map(participantSchema)
  };
};
