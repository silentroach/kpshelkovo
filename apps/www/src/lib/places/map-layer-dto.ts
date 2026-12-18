import type { RoadMapPublicDto } from '@/lib/roads/map-public-schema';

import type { PlaceMapPublicItemDto, PlaceMapPublicPayloadDto } from './map-public-dto';
import type { PlaceMarkerClosure } from './place-marker-types';
import type { PlaceMapLayer } from './schema';

export interface PlaceMapLayerItemDto extends PlaceMapPublicItemDto {
  readonly showGeometryByDefault?: boolean;
  readonly closure?: PlaceMarkerClosure;
}

interface InteractivePlaceMapPayload extends PlaceMapPublicPayloadDto {
  readonly places: readonly PlaceMapLayerItemDto[];
}

export interface PlaceMapBasePayloadDto extends InteractivePlaceMapPayload {
  readonly placeLayers: Readonly<Partial<Record<PlaceMapLayer, readonly string[]>>>;
}

export interface PlaceMapLayerPayloadDto extends InteractivePlaceMapPayload {
  readonly roads?: Readonly<RoadMapPublicDto>;
}
