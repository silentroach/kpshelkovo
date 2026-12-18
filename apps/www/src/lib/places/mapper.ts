import { normalizeCoordinate } from '@/lib/geometry/coordinate-precision';
import { preprocessSiteMarkdown, preprocessSiteMarkdownContent } from '@/lib/markdown/render';
import type { SiteMentionRegistry } from '@/lib/mentions';

import { getPlaceClosureEndMs, placeClosureDateIso } from './closure-dates';
import { getPlaceClosureBoundaries, getPlaceClosurePhase } from './closures';
import { placeCanonical, placeMarkdownUrl, placeUrl } from './routes';
import type {
  Place,
  PlaceClosure,
  PlaceContact,
  PlaceCoordinates,
  PlaceEntry,
  PlaceGeometry
} from './types';

const buildYandexMapUrl = (coordinates: PlaceCoordinates): string =>
  `https://yandex.ru/maps/?pt=${normalizeCoordinate(coordinates.lng)},${normalizeCoordinate(coordinates.lat)}&z=18&l=map`;

const hasActiveClosure = (closures: readonly PlaceClosure[], nowMs: number): boolean =>
  closures.some((closure) => getPlaceClosurePhase(closure, nowMs) === 'active');

const canRestoreOpeningHours = (closures: readonly PlaceClosure[], buildMs: number): boolean =>
  closures.some((closure) => {
    const { end } = getPlaceClosureBoundaries(closure, buildMs);
    return end !== undefined && !hasActiveClosure(closures, end);
  });

export const mapRawPlace = (
  entry: PlaceEntry,
  opts?: {
    readonly buildMs?: number;
    readonly contact?: PlaceContact;
    readonly geometry?: PlaceGeometry;
    readonly mentionRegistry?: SiteMentionRegistry;
  }
): Place => {
  const markdown = entry.body?.trim() ?? '';
  const coordinates = entry.data.location.coordinates;
  const body = opts?.mentionRegistry
    ? preprocessSiteMarkdownContent(markdown, `place "${entry.id}" body`, opts.mentionRegistry, {
        type: 'place',
        slug: entry.id
      })
    : preprocessSiteMarkdown(markdown);

  const buildMs = opts?.buildMs ?? Date.now();
  const manualClosure = entry.data.availability === 'closed' ? true : undefined;
  const upcomingOrActive = entry.data.closures
    ?.map(({ started_at, ended_at, source_url }): PlaceClosure => ({
      start: started_at.at.valueOf(),
      end: ended_at ? getPlaceClosureEndMs(ended_at) : undefined,
      startIso: placeClosureDateIso(started_at),
      endIso: ended_at ? placeClosureDateIso(ended_at) : undefined,
      sourceUrl: source_url
    }))
    .filter((closure) => getPlaceClosurePhase(closure, buildMs) !== 'ended')
    .sort((a, b) => a.start - b.start);
  const closures = upcomingOrActive?.length ? upcomingOrActive : undefined;
  const closed = manualClosure || (closures && hasActiveClosure(closures, buildMs));
  const sourceHours = entry.data.opening_hours;
  const openingHours = sourceHours
    ? {
        description: sourceHours.description,
        periods: sourceHours.periods.map((period) => ({
          days: period.days,
          opensAt: period.opens_at,
          closesAt: period.closes_at
        }))
      }
    : undefined;
  const closureSnapshot = closures
    ? {
        buildMs,
        runtimeOpeningHours:
          openingHours && closed && !manualClosure && canRestoreOpeningHours(closures, buildMs)
            ? openingHours
            : undefined
      }
    : undefined;

  return {
    showOnMap: entry.data.show_on_map === true,
    showGeometryByDefault: entry.data.show_geometry_by_default,
    mapLayer: entry.data.map_layer,
    mapPreview: entry.data.map_preview,
    slug: entry.id,
    name: entry.data.title,
    nameCases: entry.data.name_cases,
    category: entry.data.category,
    marker: entry.data.marker,
    status: entry.data.status,
    availability: closed ? 'closed' : undefined,
    manualClosure,
    closures,
    closureSnapshot,
    summary: entry.data.summary,
    searchAliases: entry.data.search_aliases,
    body: body.markdown,
    mentions: body.mentions,
    address: entry.data.location.address,
    coordinates,
    geometry: opts?.geometry,
    mapUrl: entry.data.location.map_url ?? buildYandexMapUrl(coordinates),
    openingHours: closed ? undefined : openingHours,
    contact: opts?.contact,
    url: placeUrl(entry.id),
    markdownUrl: placeMarkdownUrl(entry.id),
    canonical: placeCanonical(entry.id)
  };
};
