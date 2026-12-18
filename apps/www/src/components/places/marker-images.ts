import {
  ANIMALS_MARKER,
  APPLE_MARKER,
  BEACH_MARKER,
  CHRISTMAS_TREE_MARKER,
  CONSTRUCTION_MARKER,
  DAM_MARKER,
  FISH_MARKER,
  FOODTRUCK_MARKER,
  KPP_MARKER,
  KTP_MARKER,
  PARK_MARKER,
  RACKET_MARKER,
  SKIS_MARKER,
  TITANIC_MARKER,
  TUBING_SLIDE_MARKER,
  VZU_MARKER
} from '@shelkovo/ui/markers';

import type { PlaceMarker } from '@/lib/places/schema';

import type { PlaceMarkerImage } from './marker-images.types';

export const PLACE_MARKER_IMAGES = {
  apple: APPLE_MARKER,
  animals: ANIMALS_MARKER,
  beach: BEACH_MARKER,
  'christmas-tree': CHRISTMAS_TREE_MARKER,
  construction: CONSTRUCTION_MARKER,
  dam: DAM_MARKER,
  fish: FISH_MARKER,
  foodtruck: FOODTRUCK_MARKER,
  kpp: KPP_MARKER,
  ktp: KTP_MARKER,
  park: PARK_MARKER,
  racket: RACKET_MARKER,
  skis: SKIS_MARKER,
  titanic: TITANIC_MARKER,
  'tubing-slide': TUBING_SLIDE_MARKER,
  vzu: VZU_MARKER
} as const satisfies Readonly<Record<PlaceMarker, PlaceMarkerImage>>;
