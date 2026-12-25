import type { Estimate, EstimateRow, EstimateSourcePdf, EstimateSourceRef } from './schema';

export interface ReglamentDiscoverySourceRef extends EstimateSourceRef {
  readonly pdf_key: string;
  readonly pdf_url: string;
}

export interface ReglamentDiscoveryRow {
  readonly id: string;
  readonly title: string;
  readonly kind: EstimateRow['kind'];
  readonly description?: string;
  readonly baseline: Omit<EstimateRow['baseline'], 'sourceBreakdown' | 'breakdown'> & {
    readonly breakdown: EstimateRow['baseline']['sourceBreakdown'];
  };
  readonly source_refs: readonly ReglamentDiscoverySourceRef[];
  readonly children?: readonly ReglamentDiscoveryRow[];
}

interface ReglamentDiscoverySection {
  readonly id: string;
  readonly title: string;
  readonly official: Estimate['sections'][number]['baseline'];
  readonly source_refs: readonly ReglamentDiscoverySourceRef[];
  readonly rows: readonly ReglamentDiscoveryRow[];
}

export interface ReglamentDiscoveryPayload {
  readonly id: string;
  readonly year: number;
  readonly title: string;
  readonly tariff_area_sotki: number;
  readonly coefficients: Estimate['coefficients'];
  readonly official: Estimate['baseline'];
  readonly source_refs: readonly ReglamentDiscoverySourceRef[];
  readonly sources: readonly {
    readonly pdf: EstimateSourcePdf;
    readonly pdf_key: string;
    readonly pdf_url: string;
  }[];
  readonly caveats: readonly string[];
  readonly sections: readonly ReglamentDiscoverySection[];
}
