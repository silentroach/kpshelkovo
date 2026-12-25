import type {
  ReglamentDiscoveryPayload,
  ReglamentDiscoveryRow,
  ReglamentDiscoverySourceRef
} from './estimate-payload.types';
import { reglamentSourcePdfUrl } from './routes';
import {
  ESTIMATE_SOURCE_PDFS,
  type Estimate,
  type EstimateRow,
  type EstimateSourcePdf,
  type EstimateSourceRef
} from './schema';

const REGLAMENT_CAVEATS = [
  'Мы перенесли данные из таблиц PDF вручную. В source_refs указаны страницы документов и примечания к строкам.',
  'В разбивке расходов пропуск не означает нулевую сумму. Нули указаны явно.'
] as const;

const source = (pdf: EstimateSourcePdf) => ({
  pdf,
  pdf_key: `815/regulation/${pdf}.pdf`,
  pdf_url: reglamentSourcePdfUrl(pdf)
});

const sourceRef = (ref: EstimateSourceRef): ReglamentDiscoverySourceRef => ({
  ...ref,
  ...source(ref.pdf)
});

const rowPayload = (row: EstimateRow): ReglamentDiscoveryRow => ({
  id: row.id,
  title: row.title,
  kind: row.kind,
  description: row.description,
  baseline: {
    base: row.baseline.base,
    frequency: row.baseline.frequency,
    price: row.baseline.price,
    annual_gross: row.baseline.annual_gross,
    tariff_per_sotka_month: row.baseline.tariff_per_sotka_month,
    breakdown: row.baseline.sourceBreakdown
  },
  source_refs: row.source_refs.map(sourceRef),
  children: row.children?.map(rowPayload)
});

export const buildReglamentPayload = (estimate: Estimate): ReglamentDiscoveryPayload => ({
  id: estimate.id,
  year: estimate.year,
  title: estimate.title,
  tariff_area_sotki: estimate.tariff_area_sotki,
  coefficients: estimate.coefficients,
  official: estimate.baseline,
  source_refs: estimate.source_refs.map(sourceRef),
  sources: ESTIMATE_SOURCE_PDFS.map(source),
  caveats: REGLAMENT_CAVEATS,
  sections: estimate.sections.map((section) => ({
    id: section.id,
    title: section.title,
    official: section.baseline,
    source_refs: section.source_refs.map(sourceRef),
    rows: section.rows.map(rowPayload)
  }))
});
