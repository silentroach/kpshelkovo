import yaml from '@/data/parcel-sources/price-history.yaml?raw';

import { loadParcelsData } from './load';
import { readPublications } from './publication-mapper';
import { reconcilePublications } from './publication-registry';

export const loadPrivateHistory = async () =>
  reconcilePublications(readPublications(yaml), await loadParcelsData()).history;
