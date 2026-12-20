import { estimateDetails2026 } from '@/data/reglament/estimate-details-2026';
import { formatApiCatalogLink } from '@/lib/api-catalog-response';

import { buildPublicEstimateDetails2026Json } from './detail-json';
import {
  buildPublicEstimateDetails2026JsonSchema,
  ESTIMATE_DETAILS_2026_PUBLIC_SCHEMA_NAME,
  publicEstimateDetailDatasetSchema
} from './detail-public-schema';
import {
  reglamentApiCatalogPath,
  reglamentEstimateDetailsChecksMarkdownPath,
  reglamentEstimateDetails2026DataPath,
  reglamentEstimateDetails2026OpenApiPath,
  reglamentEstimateDetails2026SchemaPath,
  reglamentEstimateDetailsLaborMarkdownPath,
  reglamentEstimateDetailsMachinesMarkdownPath,
  reglamentEstimateDetailsMarkdownPath,
  reglamentEstimateDetailsMaterialsMarkdownPath,
  reglamentEstimate2026DataPath,
  reglamentEstimate2026OpenApiPath,
  reglamentEstimate2026SchemaPath,
  reglamentAssetsMarkdownPath,
  reglamentAssetsPath,
  reglamentFull2026DataPath,
  reglamentFullAssetsMarkdownPath,
  reglamentFullChecksMarkdownPath,
  reglamentFullMarkdownPath,
  reglamentFullServiceMapMarkdownPath,
  reglamentFullServicesMarkdownPath,
  reglamentFullSourcePdfUrl,
  reglamentLlmsPath,
  reglamentMarkdownPath,
  reglamentPath,
  reglamentScenariosMarkdownPath,
  reglamentScenariosPath,
  reglamentServicesMarkdownPath,
  reglamentSourcePdfUrl
} from './routes';
import type { Estimate, EstimateRow, EstimateSourcePdf, EstimateSourceRef } from './schema';
import { ESTIMATE_ROW_KINDS, ESTIMATE_SOURCE_PDFS } from './schema';

export const OAS = 'application/vnd.oai.openapi+json';

const ESTIMATE_PAYLOAD_SCHEMA = 'Estimate2026Payload';
const ESTIMATE_DETAILS_2026_SOURCE_IDS: readonly string[] = Object.keys(
  publicEstimateDetailDatasetSchema.parse(
    JSON.parse(buildPublicEstimateDetails2026Json(estimateDetails2026))
  ).sources
);

export const REGLAMENT_CAVEATS = [
  'Мы перенесли данные из таблиц PDF вручную. В source_refs указаны страницы документов и примечания к строкам.',
  'В разбивке расходов пропуск не означает нулевую сумму. Нули указаны явно.'
] as const;

const estimateDescription =
  'Сводная смета на 2026 год: объёмы работ, расходы, коэффициенты, тариф за сотку в месяц и ссылки на документы.';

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

export interface ReglamentDiscoverySection {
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

const abs = (root: string, path: string): string =>
  new URL(path.replace(/^\//, ''), `${root}/`).toString();

const server = (root: string): string => root.replace(/\/$/, '');

const star = (value: string): readonly { readonly value: string; readonly language: 'ru' }[] => [
  { value, language: 'ru' }
];

const text = (minLength = 0): Record<string, unknown> => ({
  type: 'string',
  minLength: minLength > 0 ? minLength : undefined
});

const integer = (minimum = 0): Record<string, unknown> => ({
  type: 'integer',
  minimum
});

const number = (minimum?: number): Record<string, unknown> => ({
  type: 'number',
  minimum
});

const list = (
  items: Record<string, unknown>,
  extra?: Record<string, unknown>
): Record<string, unknown> => ({
  type: 'array',
  items,
  ...extra
});

const obj = (
  properties: Record<string, unknown>,
  required: readonly string[]
): Record<string, unknown> => ({
  type: 'object',
  additionalProperties: false,
  properties,
  required
});

function rewriteSchemaRefs(value: unknown, schemaRef: string): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => rewriteSchemaRefs(item, schemaRef));
  }

  if (!value || typeof value !== 'object') {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => {
      if (key === '$ref' && typeof entry === 'string' && entry.startsWith('#/')) {
        return [key, `${schemaRef}${entry.slice(1)}`];
      }

      return [key, rewriteSchemaRefs(entry, schemaRef)];
    })
  );
}

export const estimateSourcePdfKey = (pdf: EstimateSourcePdf): string => `815/regulation/${pdf}.pdf`;

const sourceRef = (ref: EstimateSourceRef): ReglamentDiscoverySourceRef => ({
  ...ref,
  pdf_key: estimateSourcePdfKey(ref.pdf),
  pdf_url: reglamentSourcePdfUrl(ref.pdf)
});

const sources = (): ReglamentDiscoveryPayload['sources'] =>
  ESTIMATE_SOURCE_PDFS.map((pdf) => ({
    pdf,
    pdf_key: estimateSourcePdfKey(pdf),
    pdf_url: reglamentSourcePdfUrl(pdf)
  }));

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
  sources: sources(),
  caveats: REGLAMENT_CAVEATS,
  sections: estimate.sections.map((section) => ({
    id: section.id,
    title: section.title,
    official: section.baseline,
    source_refs: section.source_refs.map(sourceRef),
    rows: section.rows.map(rowPayload)
  }))
});

export function schema(root: string): Record<string, unknown> {
  const sourceRefSchema = { $ref: '#/$defs/sourceRef' };
  const displayValueSchema = { $ref: '#/$defs/displayValue' };

  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: abs(root, reglamentEstimate2026SchemaPath()),
    title: ESTIMATE_PAYLOAD_SCHEMA,
    description: estimateDescription,
    type: 'object',
    additionalProperties: false,
    required: [
      'id',
      'year',
      'title',
      'tariff_area_sotki',
      'coefficients',
      'official',
      'source_refs',
      'sources',
      'caveats',
      'sections'
    ],
    properties: {
      id: text(1),
      year: integer(2000),
      title: text(1),
      tariff_area_sotki: number(0),
      coefficients: { $ref: '#/$defs/coefficients' },
      official: { $ref: '#/$defs/officialTotals' },
      source_refs: list(sourceRefSchema, { minItems: 1 }),
      sources: list({ $ref: '#/$defs/sourcePdf' }, { minItems: 1 }),
      caveats: list(text(1), { minItems: 1 }),
      sections: list({ $ref: '#/$defs/section' }, { minItems: 1 })
    },
    $defs: {
      sourcePdfKey: {
        enum: [...ESTIMATE_SOURCE_PDFS]
      },
      rowKind: {
        enum: [...ESTIMATE_ROW_KINDS]
      },
      sourcePdf: obj(
        {
          pdf: { $ref: '#/$defs/sourcePdfKey' },
          pdf_key: text(1),
          pdf_url: text(1)
        },
        ['pdf', 'pdf_key', 'pdf_url']
      ),
      sourceRef: obj(
        {
          pdf: { $ref: '#/$defs/sourcePdfKey' },
          pdf_key: text(1),
          pdf_url: text(1),
          page: integer(1),
          fragment: text(1),
          note: text(1)
        },
        ['pdf', 'pdf_key', 'pdf_url', 'page']
      ),
      displayValue: obj(
        {
          value: number(),
          unit: text(1),
          label: text(1)
        },
        ['value', 'unit']
      ),
      coefficients: obj(
        {
          insurance_rate: number(0),
          overhead_rate: number(0),
          profit_rate: number(0),
          usn_rate: number(0),
          vat_rate: number(0)
        },
        ['insurance_rate', 'overhead_rate', 'profit_rate', 'usn_rate', 'vat_rate']
      ),
      costBreakdown: obj(
        {
          primary_salary: number(0),
          machinist_salary: number(0),
          machines: number(0),
          materials: number(0),
          contractors: number(0),
          insurance: number(0),
          overhead: number(0),
          profit: number(0),
          usn: number(0),
          income: number(0)
        },
        []
      ),
      officialTotals: obj(
        {
          annual_gross: number(0),
          tariff_per_sotka_month: number(0)
        },
        ['annual_gross', 'tariff_per_sotka_month']
      ),
      rowBaseline: obj(
        {
          base: displayValueSchema,
          frequency: displayValueSchema,
          price: displayValueSchema,
          annual_gross: number(0),
          tariff_per_sotka_month: number(0),
          breakdown: { $ref: '#/$defs/costBreakdown' }
        },
        ['annual_gross', 'tariff_per_sotka_month', 'breakdown']
      ),
      row: obj(
        {
          id: text(1),
          title: text(1),
          kind: { $ref: '#/$defs/rowKind' },
          description: text(1),
          baseline: { $ref: '#/$defs/rowBaseline' },
          source_refs: list(sourceRefSchema, { minItems: 1 }),
          children: list({ $ref: '#/$defs/row' })
        },
        ['id', 'title', 'kind', 'baseline', 'source_refs']
      ),
      section: obj(
        {
          id: text(1),
          title: text(1),
          official: { $ref: '#/$defs/officialTotals' },
          source_refs: list(sourceRefSchema, { minItems: 1 }),
          rows: list({ $ref: '#/$defs/row' }, { minItems: 1 })
        },
        ['id', 'title', 'official', 'source_refs', 'rows']
      )
    }
  };
}

export function openapi(root: string): Record<string, unknown> {
  const schemaRef = `#/components/schemas/${ESTIMATE_PAYLOAD_SCHEMA}`;
  const body = Object.fromEntries(
    Object.entries(schema(root)).filter(([key]) => key !== '$schema' && key !== '$id')
  );
  const componentBody = rewriteSchemaRefs(body, schemaRef);

  return {
    openapi: '3.1.0',
    jsonSchemaDialect: 'https://json-schema.org/draft/2020-12/schema',
    info: {
      title: 'Шелково Reglament Estimate 2026 JSON',
      version: '2.0.0',
      description: estimateDescription
    },
    servers: [
      {
        url: server(root)
      }
    ],
    paths: {
      [reglamentEstimate2026DataPath()]: {
        get: {
          operationId: 'getReglamentEstimate2026',
          summary: 'Read reglament estimate 2026 JSON',
          description: estimateDescription,
          responses: {
            200: {
              description: 'Полный JSON сметы регламента 2026',
              content: {
                'application/json': {
                  schema: {
                    $ref: schemaRef
                  }
                }
              }
            }
          }
        }
      }
    },
    components: {
      schemas: {
        [ESTIMATE_PAYLOAD_SCHEMA]: componentBody
      }
    }
  };
}

export const detailSchema = (root: string): Record<string, unknown> =>
  buildPublicEstimateDetails2026JsonSchema(
    abs(root, reglamentEstimateDetails2026SchemaPath()),
    ESTIMATE_DETAILS_2026_SOURCE_IDS
  );

export function detailOpenapi(root: string): Record<string, unknown> {
  const schemaRef = `#/components/schemas/${ESTIMATE_DETAILS_2026_PUBLIC_SCHEMA_NAME}`;
  const body = Object.fromEntries(
    Object.entries(detailSchema(root)).filter(([key]) => key !== '$schema' && key !== '$id')
  );

  return {
    openapi: '3.1.0',
    jsonSchemaDialect: 'https://json-schema.org/draft/2020-12/schema',
    info: {
      title: 'Шелково Reglament Estimate Details 2026 JSON',
      version: '2.0.0',
      description:
        'OpenAPI-описание детальной сметы регламента 2026: работ, ресурсов, контрольных итогов и ссылок на фрагменты исходных PDF.'
    },
    servers: [
      {
        url: server(root)
      }
    ],
    paths: {
      [reglamentEstimateDetails2026DataPath()]: {
        get: {
          operationId: 'getReglamentEstimateDetails2026',
          summary: 'Read reglament estimate details 2026 JSON',
          description:
            'Возвращает детальные работы, ресурсы, контрольные итоги и реестр `sources` с фрагментами исходных PDF. Идентификаторы в `source_refs`, в том числе внутри `needs_check`, разрешаются через `sources` того же ответа. ID действует только внутри этого документа: при обновлении набора тот же ID может обозначать другой источник, даже если `schema_version` не изменилась.',
          responses: {
            200: {
              description: 'Детальный JSON сметы регламента 2026',
              content: {
                'application/json': {
                  schema: {
                    $ref: schemaRef
                  }
                }
              }
            }
          }
        }
      }
    },
    components: {
      schemas: {
        [ESTIMATE_DETAILS_2026_PUBLIC_SCHEMA_NAME]: rewriteSchemaRefs(body, schemaRef)
      }
    }
  };
}

export function catalog(root: string): Record<string, unknown> {
  return {
    linkset: [
      {
        anchor: abs(root, reglamentPath()),
        item: [
          {
            href: abs(root, reglamentMarkdownPath()),
            type: 'text/markdown',
            'title*': star('Смета регламента на 2026 год в Markdown')
          },
          {
            href: abs(root, reglamentFullMarkdownPath()),
            type: 'text/markdown',
            'title*': star('Индекс Markdown-версий полного регламента содержания Шелково')
          },
          {
            href: abs(root, reglamentFullAssetsMarkdownPath()),
            type: 'text/markdown',
            'title*': star('Markdown полного регламента: общее имущество')
          },
          {
            href: abs(root, reglamentFullServicesMarkdownPath()),
            type: 'text/markdown',
            'title*': star('Markdown полного регламента: услуги')
          },
          {
            href: abs(root, reglamentFullServiceMapMarkdownPath()),
            type: 'text/markdown',
            'title*': star('Markdown полного регламента: сопоставление услуг со сметой')
          },
          {
            href: abs(root, reglamentFullChecksMarkdownPath()),
            type: 'text/markdown',
            'title*': star('Markdown полного регламента: проверки и допущения')
          },
          {
            href: abs(root, reglamentEstimateDetailsMarkdownPath()),
            type: 'text/markdown',
            'title*': star('Markdown детальной сметы: индекс')
          },
          {
            href: abs(root, reglamentEstimateDetailsMaterialsMarkdownPath()),
            type: 'text/markdown',
            'title*': star('Markdown детальной сметы: материалы')
          },
          {
            href: abs(root, reglamentEstimateDetailsMachinesMarkdownPath()),
            type: 'text/markdown',
            'title*': star('Markdown детальной сметы: машины')
          },
          {
            href: abs(root, reglamentEstimateDetailsLaborMarkdownPath()),
            type: 'text/markdown',
            'title*': star('Markdown детальной сметы: труд')
          },
          {
            href: abs(root, reglamentEstimateDetailsChecksMarkdownPath()),
            type: 'text/markdown',
            'title*': star('Markdown детальной сметы: проверки')
          },
          {
            href: abs(root, reglamentEstimate2026DataPath()),
            type: 'application/json',
            'title*': star('Основной машиночитаемый JSON сметы регламента 2026')
          },
          {
            href: abs(root, reglamentEstimateDetails2026DataPath()),
            type: 'application/json',
            'title*': star('Детальный машиночитаемый JSON сметы регламента 2026')
          },
          {
            href: abs(root, reglamentFull2026DataPath()),
            type: 'application/json',
            'title*': star(
              'Набор данных полного регламента: имущество, услуги, сопоставления и заметки аудита'
            )
          },
          {
            href: abs(root, reglamentAssetsPath()),
            type: 'text/html',
            'title*': star('Страница общего имущества из полного регламента')
          },
          {
            href: abs(root, reglamentAssetsMarkdownPath()),
            type: 'text/markdown',
            'title*': star('Markdown-версия общего имущества из полного регламента')
          },
          {
            href: abs(root, reglamentScenariosPath()),
            type: 'text/html',
            'title*': star('Аномалии сметы')
          },
          {
            href: abs(root, reglamentScenariosMarkdownPath()),
            type: 'text/markdown',
            'title*': star('Аномалии сметы в Markdown')
          },
          {
            href: abs(root, reglamentServicesMarkdownPath()),
            type: 'text/markdown',
            'title*': star('Перечень услуг регламента в Markdown')
          },
          {
            href: reglamentFullSourcePdfUrl(),
            type: 'application/pdf',
            'title*': star('Исходный PDF полного регламента')
          },
          {
            href: abs(root, reglamentLlmsPath()),
            type: 'text/plain',
            'title*': star('Короткий обзор llms.txt')
          },
          ...ESTIMATE_SOURCE_PDFS.map((pdf) => ({
            href: reglamentSourcePdfUrl(pdf),
            type: 'application/pdf',
            'title*': star(`Исходный PDF сметы регламента: ${pdf}.pdf`)
          }))
        ],
        'service-desc': [
          {
            href: abs(root, reglamentEstimate2026SchemaPath()),
            type: 'application/schema+json',
            'title*': star('JSON Schema для данных сметы регламента 2026')
          },
          {
            href: abs(root, reglamentEstimate2026OpenApiPath()),
            type: OAS,
            'title*': star('OpenAPI для данных сметы регламента 2026')
          },
          {
            href: abs(root, reglamentEstimateDetails2026SchemaPath()),
            type: 'application/schema+json',
            'title*': star('JSON Schema детальной сметы регламента 2026')
          },
          {
            href: abs(root, reglamentEstimateDetails2026OpenApiPath()),
            type: OAS,
            'title*': star('OpenAPI детальной сметы регламента 2026')
          }
        ]
      }
    ]
  };
}

const discoveryLinks = (root: string, schemaPath: string, openApiPath: string): string =>
  [
    `<${abs(root, schemaPath)}>; rel="service-desc"; type="application/schema+json"`,
    `<${abs(root, openApiPath)}>; rel="service-desc"; type="${OAS}"`,
    formatApiCatalogLink(abs(root, reglamentApiCatalogPath()))
  ].join(', ');

export const links = (root: string): string =>
  discoveryLinks(root, reglamentEstimate2026SchemaPath(), reglamentEstimate2026OpenApiPath());

export const detailLinks = (root: string): string =>
  discoveryLinks(
    root,
    reglamentEstimateDetails2026SchemaPath(),
    reglamentEstimateDetails2026OpenApiPath()
  );

export const self = (root: string): string =>
  formatApiCatalogLink(abs(root, reglamentApiCatalogPath()));
