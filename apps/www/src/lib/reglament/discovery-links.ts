import { formatApiCatalogLink } from '@/lib/api-catalog-response';

import {
  reglamentApiCatalogPath,
  reglamentEstimate2026OpenApiPath,
  reglamentEstimate2026SchemaPath,
  reglamentEstimateDetails2026OpenApiPath,
  reglamentEstimateDetails2026SchemaPath
} from './routes';

export const OAS = 'application/vnd.oai.openapi+json';

export const abs = (root: string, path: string): string =>
  new URL(path.replace(/^\//, ''), `${root}/`).toString();

export const self = (root: string): string =>
  formatApiCatalogLink(abs(root, reglamentApiCatalogPath()));

const discoveryLinks = (root: string, schemaPath: string, openApiPath: string): string =>
  [
    `<${abs(root, schemaPath)}>; rel="service-desc"; type="application/schema+json"`,
    `<${abs(root, openApiPath)}>; rel="service-desc"; type="${OAS}"`,
    self(root)
  ].join(', ');

export const links = (root: string): string =>
  discoveryLinks(root, reglamentEstimate2026SchemaPath(), reglamentEstimate2026OpenApiPath());

export const detailLinks = (root: string): string =>
  discoveryLinks(
    root,
    reglamentEstimateDetails2026SchemaPath(),
    reglamentEstimateDetails2026OpenApiPath()
  );
