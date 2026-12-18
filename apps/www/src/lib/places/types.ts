import type { CollectionEntry } from 'astro:content';

import type {
  EditorialFeatureCollection,
  EditorialPolygonGeometry,
  EditorialPosition
} from '@/lib/geometry/editorial-types';
import type { PreprocessedSiteMarkdownBody } from '@/lib/markdown/render';
import type {
  EntityMentionLabelCaseForms,
  EntityMentionTarget,
  SiteBacklinkKind,
  SiteBacklinks,
  SiteMentionRef,
  SiteMentionSection
} from '@/lib/mentions';

import type { RawPlace } from './raw-schema';
import type {
  PlaceCategory,
  PlaceMapLayer,
  PlaceMarker,
  PlaceStatus,
  PlaceWeekday
} from './schema';

export type PlaceEntry = Pick<CollectionEntry<'places'>, 'id' | 'body'> & {
  readonly data: RawPlace;
};

export interface PlaceCoordinates {
  readonly lat: number;
  readonly lng: number;
}

export type PlaceGeometryPosition = EditorialPosition;
export type PlacePolygonGeometry = EditorialPolygonGeometry;
export type PlaceGeometry = EditorialFeatureCollection;

export interface PlaceContact {
  readonly id: string;
  readonly url: string;
}

export interface PlaceOpeningHoursPeriod {
  readonly days: readonly PlaceWeekday[];
  readonly opensAt: string;
  readonly closesAt: string;
}

export interface PlaceOpeningHours {
  readonly description?: string;
  readonly periods: readonly PlaceOpeningHoursPeriod[];
}

export interface PlaceClosure {
  /** Inclusive Moscow start, in epoch milliseconds. */
  readonly start: number;
  /** Exclusive end, in epoch milliseconds. A date-only end advances to the following midnight. */
  readonly end?: number;
  /** ISO date or date-time at the precision given by the source. */
  readonly startIso: string;
  readonly endIso?: string;
  readonly sourceUrl?: string;
}

export interface PlaceClosureSnapshot {
  readonly buildMs: number;
  /** Hours hidden at build time that can become effective within the client's 24-hour window. */
  readonly runtimeOpeningHours?: PlaceOpeningHours;
}

export type PlaceNameCaseForms = EntityMentionLabelCaseForms;

export interface PlaceMentionTarget extends EntityMentionTarget {
  readonly type: 'place';
  readonly name: string;
  readonly nameCases?: PlaceNameCaseForms;
}

export type PlaceMentionSection = SiteMentionSection;
export type PlaceBacklinkKind = SiteBacklinkKind;
export type PlaceMentionRef = SiteMentionRef;
export type PlaceBacklinks = SiteBacklinks;

export interface Place {
  readonly showOnMap: boolean;
  /** Keep the extra geometry visible while the place is visible on the main map. */
  readonly showGeometryByDefault?: boolean;
  readonly mapLayer?: PlaceMapLayer;
  readonly mapPreview?: 'square';
  readonly slug: string;
  readonly name: string;
  readonly nameCases?: PlaceNameCaseForms;
  readonly category?: PlaceCategory;
  readonly marker?: PlaceMarker;
  readonly status: PlaceStatus;
  /** Editorial access closure at build time, independent of lifecycle; absence does not mean “open”. */
  readonly availability?: 'closed';
  readonly manualClosure?: true;
  /** Active and upcoming periods, ordered by start time. */
  readonly closures?: readonly PlaceClosure[];
  readonly closureSnapshot?: PlaceClosureSnapshot;
  readonly summary: string;
  readonly searchAliases?: readonly string[];
  readonly body: PreprocessedSiteMarkdownBody;
  readonly mentions: readonly EntityMentionTarget[];
  readonly address?: string;
  readonly coordinates: PlaceCoordinates;
  readonly geometry?: PlaceGeometry;
  readonly mapUrl: string;
  /** Effective schedule at build time; withheld during editorial closure. */
  readonly openingHours?: PlaceOpeningHours;
  readonly contact?: PlaceContact;
  readonly url: string;
  readonly markdownUrl: string;
  readonly canonical: string;
}

export interface PlacesDataset {
  readonly places: readonly Place[];
  readonly bySlug: ReadonlyMap<string, Place>;
}

export interface PlaceWithBacklinks extends Place {
  readonly backlinks: PlaceBacklinks;
}

export interface PlacesWithBacklinksDataset {
  readonly places: readonly PlaceWithBacklinks[];
  readonly bySlug: ReadonlyMap<string, PlaceWithBacklinks>;
}
