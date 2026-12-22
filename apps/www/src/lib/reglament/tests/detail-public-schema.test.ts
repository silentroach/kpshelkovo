import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { estimateDetails2026 } from '@/data/reglament/estimate-details-2026';

import { buildPublicEstimateDetails2026Json } from '../detail-json';
import type { PublicEstimateDetailDataset } from '../detail-public';
import {
  buildPublicEstimateDetails2026JsonSchema,
  publicEstimateDetailDatasetSchema
} from '../detail-public-schema';
import { detailOpenapi, detailSchema } from '../discovery';
import {
  reglamentApiCatalogPath,
  reglamentEstimateDetails2026DataPath,
  reglamentEstimateDetails2026OpenApiPath,
  reglamentEstimateDetails2026SchemaPath
} from '../routes';
import type { DetailOpenApi } from './detail-public-schema.types';

const productionPayload = (): PublicEstimateDetailDataset =>
  publicEstimateDetailDatasetSchema.parse(
    JSON.parse(buildPublicEstimateDetails2026Json(estimateDetails2026))
  );

const compileValidators = (
  standalone: Record<string, unknown>,
  api: DetailOpenApi
): readonly z.ZodType[] => {
  const responseSchema =
    api.paths?.[reglamentEstimateDetails2026DataPath()]?.get?.responses?.['200']?.content?.[
      'application/json'
    ]?.schema;

  const schemaRef = responseSchema?.$ref;
  if (
    !api.jsonSchemaDialect ||
    typeof schemaRef !== 'string' ||
    !schemaRef.startsWith('#/components/schemas/')
  ) {
    throw new Error('Detail OpenAPI response schema is incomplete');
  }

  const component = api.components?.schemas[schemaRef.slice('#/components/schemas/'.length)];
  if (!component) {
    throw new Error(`Missing OpenAPI component: ${schemaRef}`);
  }

  // Zod resolves local $defs, so restore the component's standalone reference scope.
  const standaloneComponent = JSON.parse(
    JSON.stringify(component, (key, value) =>
      key === '$ref' && typeof value === 'string' ? value.replace(`${schemaRef}/`, '#/') : value
    )
  );

  return [z.fromJSONSchema(standalone), z.fromJSONSchema(standaloneComponent)];
};

const invalidPayloads = (payload: PublicEstimateDetailDataset): readonly unknown[] => {
  const workItem = payload.work_items[0];
  const resource = payload.resources[0];
  const sourceEntry = Object.entries(payload.sources)[0];

  if (!workItem || !resource || !sourceEntry) {
    throw new Error('Production detail payload must contain facts and sources');
  }

  const [sourceId, source] = sourceEntry;

  return [
    { ...payload, schema_version: '3' },
    {
      ...payload,
      work_items: [{ ...workItem, unexpected: true }, ...payload.work_items.slice(1)]
    },
    {
      ...payload,
      resources: [{ ...resource, kind: 'unsupported' }, ...payload.resources.slice(1)]
    },
    {
      ...payload,
      sources: {
        ...payload.sources,
        [sourceId]: { ...source, page: 0 }
      }
    },
    { ...payload, sources: { ...payload.sources, invalid: source } },
    {
      ...payload,
      work_items: [{ ...workItem, source_refs: [] }, ...payload.work_items.slice(1)]
    }
  ];
};

const contractResults = (validators: readonly z.ZodType[], inputs: readonly unknown[]) => ({
  zod: inputs.map((input) => publicEstimateDetailDatasetSchema.safeParse(input).success),
  generated: validators.map((schema) => inputs.map((input) => schema.safeParse(input).success))
});

describe('estimate details public schema', () => {
  it('validates the serialized production response and generated contracts', async () => {
    Object.assign(import.meta.env, {
      SITE: 'https://example.com',
      BASE_URL: '/'
    });
    const root = 'https://example.com';
    const route = await import('../../../pages/815/regulation/data/estimate-details-2026.json');
    const response = await route.GET({} as never);
    const body = await response.text();
    const payload = publicEstimateDetailDatasetSchema.parse(JSON.parse(body));
    const standalone = detailSchema(root);
    const api = detailOpenapi(root) as DetailOpenApi;
    const validators = compileValidators(standalone, api);
    const link = response.headers.get('Link') ?? '';

    expect({
      zod: publicEstimateDetailDatasetSchema.safeParse(payload).success,
      jsonSchema: validators.map((schema) => schema.safeParse(payload).success),
      metadata: {
        schema: standalone.$schema,
        id: standalone.$id,
        title: standalone.title
      },
      links: {
        schema: link.includes(reglamentEstimateDetails2026SchemaPath()),
        openapi: link.includes(reglamentEstimateDetails2026OpenApiPath()),
        catalog: link.includes(reglamentApiCatalogPath())
      },
      unchangedBody: body === buildPublicEstimateDetails2026Json(estimateDetails2026)
    }).toMatchInlineSnapshot(`
      {
        "jsonSchema": [
          true,
          true,
        ],
        "links": {
          "catalog": true,
          "openapi": true,
          "schema": true,
        },
        "metadata": {
          "id": "https://example.com/815/regulation/schemas/estimate-details-2026.schema.json",
          "schema": "https://json-schema.org/draft/2020-12/schema",
          "title": "EstimateDetails2026Payload",
        },
        "unchangedBody": true,
        "zod": true,
      }
    `);
  });

  it('rejects shape, enum, range, source-id and array violations', () => {
    const payload = productionPayload();
    const invalid = invalidPayloads(payload);
    const validators = compileValidators(
      detailSchema('https://example.com'),
      detailOpenapi('https://example.com') as DetailOpenApi
    );

    expect(
      validators.map((schema) => invalid.map((input) => schema.safeParse(input).success))
    ).toEqual(validators.map(() => invalid.map(() => false)));
  });

  it('rejects unresolved source refs before publication', () => {
    const payload = productionPayload();
    const workItem = payload.work_items[0];

    if (!workItem) {
      throw new Error('Production detail payload must contain a work item');
    }

    const unresolved = {
      ...payload,
      work_items: [{ ...workItem, source_refs: ['s999999'] }, ...payload.work_items.slice(1)]
    };
    const validators = compileValidators(
      detailSchema('https://example.com'),
      detailOpenapi('https://example.com') as DetailOpenApi
    );

    expect(contractResults(validators, [unresolved])).toMatchInlineSnapshot(`
      {
        "generated": [
          [
            false,
          ],
          [
            false,
          ],
        ],
        "zod": [
          false,
        ],
      }
    `);
  });

  it('rejects resource references to unknown work items', () => {
    const payload = productionPayload();
    const resource = payload.resources[0];

    if (!resource) {
      throw new Error('Production detail payload must contain a resource');
    }

    const invalid = {
      ...payload,
      resources: [
        { ...resource, id: 'resource-example', work_item_id: 'missing-work' },
        ...payload.resources.slice(1)
      ]
    };
    const result = publicEstimateDetailDatasetSchema.safeParse(invalid);

    expect(result.error?.issues.map(({ path, message }) => ({ path, message })))
      .toMatchInlineSnapshot(`
        [
          {
            "message": "Resource resource-example references unknown work_item_id: missing-work",
            "path": [
              "resources",
              0,
              "work_item_id",
            ],
          },
        ]
      `);
  });

  it('rejects simultaneous plain and structured source quotes', () => {
    const payload = productionPayload();
    const sourceEntry = Object.entries(payload.sources).find(([, source]) => source.quote_items);

    if (!sourceEntry) {
      throw new Error('Production detail payload must contain a structured source quote');
    }

    const [sourceId, source] = sourceEntry;
    const invalid = {
      ...payload,
      sources: {
        ...payload.sources,
        [sourceId]: { ...source, quote: 'Неоднозначная plain quote' }
      }
    };
    const validators = compileValidators(
      detailSchema('https://example.com'),
      detailOpenapi('https://example.com') as DetailOpenApi
    );

    expect(contractResults(validators, [invalid])).toMatchInlineSnapshot(`
      {
        "generated": [
          [
            false,
          ],
          [
            false,
          ],
        ],
        "zod": [
          false,
        ],
      }
    `);
  });

  it('derives generated constraints from the explicit source ID set', () => {
    const payload = productionPayload();
    const workItem = payload.work_items[0];
    const source = Object.values(payload.sources)[0];

    if (!workItem || !source) {
      throw new Error('Production detail payload must contain facts and sources');
    }

    const addedSourceId = 's999999';
    const expanded = {
      ...payload,
      sources: { ...payload.sources, [addedSourceId]: source },
      work_items: [{ ...workItem, source_refs: [addedSourceId] }, ...payload.work_items.slice(1)]
    };
    const currentValidators = compileValidators(
      detailSchema('https://example.com'),
      detailOpenapi('https://example.com') as DetailOpenApi
    );
    const expandedValidator = z.fromJSONSchema(
      buildPublicEstimateDetails2026JsonSchema(
        'https://example.com/estimate-details.schema.json',
        Object.keys(expanded.sources)
      )
    );

    expect({
      current: contractResults(currentValidators, [expanded]),
      expanded: {
        zod: publicEstimateDetailDatasetSchema.safeParse(expanded).success,
        generated: expandedValidator.safeParse(expanded).success
      }
    }).toMatchInlineSnapshot(`
      {
        "current": {
          "generated": [
            [
              false,
            ],
            [
              false,
            ],
          ],
          "zod": [
            true,
          ],
        },
        "expanded": {
          "generated": true,
          "zod": true,
        },
      }
    `);
  });

  it('rejects impossible public status combinations', () => {
    const payload = productionPayload();
    const verifiedWorkItem = payload.work_items.find((workItem) => workItem.status === undefined);

    if (!verifiedWorkItem) {
      throw new Error('Production detail payload must contain a verified item');
    }

    const invalidStatusInfo = [
      { status: 'derived' },
      {
        status: 'needs_check',
        status_label_ru: 'требует проверки'
      },
      {
        status: 'needs_check',
        needs_check: { reason: 'Не указана подпись статуса' }
      },
      { status_label_ru: 'проверено' },
      {
        needs_check: { reason: 'Неожиданные review details' }
      },
      {
        status: 'derived',
        status_label_ru: 'рассчитано',
        needs_check: { reason: 'Review details у рассчитанного значения' }
      },
      {
        status: 'verified',
        status_label_ru: 'проверено'
      }
    ];
    const invalid = invalidStatusInfo.map((statusInfo) => ({
      ...payload,
      work_items: payload.work_items.map((workItem) =>
        workItem.id === verifiedWorkItem.id ? { ...verifiedWorkItem, ...statusInfo } : workItem
      )
    }));
    const validators = compileValidators(
      detailSchema('https://example.com'),
      detailOpenapi('https://example.com') as DetailOpenApi
    );

    expect(contractResults(validators, invalid)).toMatchInlineSnapshot(`
      {
        "generated": [
          [
            false,
            false,
            false,
            false,
            false,
            false,
            false,
          ],
          [
            false,
            false,
            false,
            false,
            false,
            false,
            false,
          ],
        ],
        "zod": [
          false,
          false,
          false,
          false,
          false,
          false,
          false,
        ],
      }
    `);
  });

  it('rejects a known quantity without a unit', () => {
    const payload = productionPayload();
    const resource = payload.resources.find((item) => item.quantity);

    if (!resource) {
      throw new Error('Production detail payload must contain a resource quantity');
    }

    const invalid = {
      ...payload,
      resources: payload.resources.map((item) =>
        item.id === resource.id ? { ...resource, quantity: { value: 10, unit: null } } : item
      )
    };
    const validators = compileValidators(
      detailSchema('https://example.com'),
      detailOpenapi('https://example.com') as DetailOpenApi
    );

    expect(contractResults(validators, [invalid])).toMatchInlineSnapshot(`
      {
        "generated": [
          [
            false,
          ],
          [
            false,
          ],
        ],
        "zod": [
          false,
        ],
      }
    `);
  });
});
