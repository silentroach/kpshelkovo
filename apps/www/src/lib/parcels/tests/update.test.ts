import { spawnSync } from 'node:child_process';
import { copyFile, mkdtemp, readFile, readdir, rm, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { readSavedParcels } from '@shelkovo/parcels/read';
import { describe, expect, it } from 'vitest';

import { mapGenplanSnapshot } from '../genplan-mapper';
import { parseGenplanPage } from '../genplan-page';
import { resolveParcelListings } from '../listings';
import { mapRawParcel } from '../mapper';
import { resolveParcelOffer } from '../offers';
import { transferGenplanHistory } from '../publication-genplan';
import { readPublications, writePublications } from '../publication-mapper';
import { reconcilePublications } from '../publication-registry';
import { reconcileParcels } from '../reconcile';
import { resolveParcels } from '../resolve';
import { GenplanSnapshotSchema, RawNspdFeatureSchema } from '../source-schemas';
import type { ConfirmedMatches, MappedGenplanSnapshot, NspdSnapshot } from '../source-types';
import { writeAtomic, writeParcelUpdate } from '../update-files';
import { formatParcelUpdate } from '../update-report';
import type { SavedParcel } from '../update-types';

const a = '50:33:0010101:2998';
const b = '50:33:0010101:2999';
const c = '50:33:0010101:3000';
const square = [
  [4_200_000, 7_370_000],
  [4_200_100, 7_370_000],
  [4_200_100, 7_370_100],
  [4_200_000, 7_370_000]
];
const nspd = (numbers: readonly string[], width = 100): NspdSnapshot => ({
  metadata: {
    source: 'https://nspd.gov.ru/map',
    endpoint: 'https://nspd.gov.ru/api/',
    method: 'POST',
    capturedOn: '2026-09-22',
    savedAt: '2026-09-22T00:00:00Z',
    geometryCrs: 'EPSG:3857',
    queryCrs: 'EPSG:4326',
    queryRing4326: [
      [37, 55],
      [38, 55],
      [38, 56],
      [37, 55]
    ],
    viewportBounds3857: [1, 2, 3, 4],
    response: { featureCount: numbers.length, coverageVerified: true }
  },
  features: numbers.map((number, id) =>
    RawNspdFeatureSchema.parse({
      type: 'Feature',
      id: id + 1,
      geometry: {
        type: 'Polygon',
        coordinates: [[...square.slice(0, -1), [4_200_000, 7_370_000 + width], square[0]]],
        crs: { type: 'name', properties: { name: 'EPSG:3857' } }
      },
      properties: { cadastralNumber: number, area: 2150, status: 'Учтенный' }
    })
  )
});

const plans = (
  plots: readonly Record<string, unknown>[],
  capturedAt = '2026-09-22T12:00:00+03:00'
): readonly MappedGenplanSnapshot[] => [
  mapGenplanSnapshot(
    GenplanSnapshotSchema.parse({
      part: 'shr',
      page: 'https://dgtime.ru/shr/shr-genplan/',
      capturedAt,
      plots: plots.map((plot) => ({ status: 'Свободен', location: 'луговой', ...plot }))
    })
  )
];

const match = (
  codes: readonly string[],
  number: string,
  references: Record<string, string | { absent: true }>,
  primary?: string
): ConfirmedMatches => [
  {
    codes: [...codes],
    cadastral_number: number,
    source_cadastral_references: references,
    primary_code: primary,
    evidence: 'Подтверждение редактора'
  }
];

const saved = (
  update: ReturnType<typeof reconcileParcels>,
  body = 'Заметка **дословно**.\n\nВторой абзац.\n'
): readonly SavedParcel[] =>
  update.records.map((record) => ({ path: record.path, data: record.data, body }));

describe('parcel matching and updating', () => {
  it('starts a new series when the house disappears at the same price and persists the boundary', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'parcel-offer-'));
    const confirmed: ConfirmedMatches = [
      {
        codes: ['SHR-L43', 'SHR-L44'],
        primary_code: 'SHR-L43',
        cadastral_numbers: [a, b],
        source_cadastral_references: { 'SHR-L43': a, 'SHR-L44': b },
        price_source_code: 'SHR-L44',
        price_evidence: 'Цена целого',
        evidence: 'Проверены межи'
      }
    ];
    const primary = { id: 'L43', cadastralReference: a, objectprice: 50, house: { areaM2: 90 } };
    const alias = { id: 'L44', cadastralReference: b, objectprice: 200 };
    const active = plans([primary, { ...alias, secondary_sale: 'Да', house: { areaM2: 225 } }]);
    const cadastre = nspd([a, b]);
    try {
      const first = reconcileParcels(active, cadastre, confirmed, []);
      const records = saved(first);
      await writeParcelUpdate(directory, { ...first, records });
      const stored = await readSavedParcels(directory);
      const record = stored[0]!;
      const parcel = mapRawParcel({ ...record, id: record.path.slice(0, -3) });
      expect({
        code: parcel.code,
        aliases: parcel.aliases,
        parts: parcel.cadastralParts.map((part) => part.cadastralNumber),
        secondarySale: parcel.secondarySale,
        house: parcel.house,
        history: parcel.priceHistory
      }).toMatchInlineSnapshot(`
        {
          "aliases": [
            "SHR-L44",
          ],
          "code": "SHR-L43",
          "history": [
            {
              "house": true,
              "on": "2026-09-22",
              "price": 200,
            },
          ],
          "house": {
            "areaM2": 225,
          },
          "parts": [
            "50:33:0010101:2998",
            "50:33:0010101:2999",
          ],
          "secondarySale": true,
        }
      `);
      expect(reconcileParcels(active, cadastre, confirmed, stored).detailsChanged).toEqual([]);

      const ended = plans([primary, alias], '2026-09-23T12:00:00+03:00');
      const cleared = reconcileParcels(ended, cadastre, confirmed, stored);
      expect(cleared.detailsChanged).toEqual([record.path]);
      await writeParcelUpdate(directory, cleared);
      const current = await readSavedParcels(directory);
      const { secondary_sale, house, price_history } = current[0]!.data;
      expect([secondary_sale, house]).toEqual([undefined, undefined]);
      expect(price_history).toEqual([
        { on: '2026-09-22', price: 200, house: true },
        { on: '2026-09-23', price: 200, house: false }
      ]);
      const offer = resolveParcelOffer(
        mapRawParcel({ ...current[0]!, id: record.path.slice(0, -3) })
      );
      expect(offer).toMatchObject({ history: [price_history[1]], lastChange: undefined });
      expect(current[0]?.body).toBe(records[0]?.body);
      const repeated = reconcileParcels(ended, cadastre, confirmed, current);
      expect(repeated.detailsChanged).toEqual([]);
      expect(repeated.records).toEqual(current);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('preserves the percentage when only the price of legacy land changes', () => {
    const plot = { id: 'L43', cadastralReference: a, objectprice: 250 };
    const cadastre = nspd([a]);
    const record = saved(reconcileParcels(plans([plot]), cadastre, [], []))[0]!;
    const legacy = { on: '2026-09-21', price: 200 };
    const previous = [{ ...record, data: { ...record.data, price_history: [legacy] } }];
    const latest = reconcileParcels(plans([plot]), cadastre, [], previous).records[0]!;
    expect(latest.data.price_history).toStrictEqual([legacy, { on: '2026-09-22', price: 250 }]);
    const offer = resolveParcelOffer(mapRawParcel({ ...latest, id: latest.path.slice(0, -3) }));
    expect(offer).toMatchObject({
      history: [legacy, { price: 250 }],
      lastChange: { previousOn: legacy.on, amount: 50, percent: 25 }
    });
  });

  it.each([false, true])(
    'keeps the last priced composition through withdrawal (house=%s)',
    (house) => {
      const cadastre = nspd([a]);
      const plot = { id: 'L43', cadastralReference: a, house: house ? {} : undefined };
      const changed = { ...plot, house: house ? undefined : {} };
      const initial = saved(reconcileParcels(plans([plot]), cadastre, [], []))[0]!;
      const legacy = [
        { on: '2026-09-20', price: 2_500_000 },
        { on: '2026-09-21', price: 3_000_000 }
      ];
      const previous = [{ ...initial, data: { ...initial.data, price_history: legacy } }];
      const removed = saved(
        reconcileParcels(plans([{ ...changed, status: 'Снят с продажи' }]), cadastre, [], previous)
      );
      expect(removed[0]?.data.price_history).toStrictEqual(legacy);
      const unpriced = saved(reconcileParcels(plans([changed]), cadastre, [], removed));
      const offer = (record: SavedParcel) =>
        resolveParcelOffer(mapRawParcel({ ...record, id: record.path.slice(0, -3) }));
      expect(() => offer(unpriced[0]!)).toThrow(/Missing full price for SHR-L43/);
      const returned = saved(
        reconcileParcels(plans([{ ...changed, objectprice: 10_000_000 }]), cadastre, [], unpriced)
      );
      expect(offer(returned[0]!)).toMatchObject({
        history: [{ house: !house, price: 10_000_000 }],
        lastChange: undefined
      });
      const reverted = saved(
        reconcileParcels(plans([{ ...plot, objectprice: 3_000_000 }]), cadastre, [], unpriced)
      );
      expect(offer(reverted[0]!)).toMatchObject({ history: legacy, lastChange: { percent: 20 } });
    }
  );

  it.each([false, true])('rejects a zero price after a composition change (house=%s)', (house) => {
    const cadastre = nspd([a]);
    const plot = {
      id: 'L43',
      cadastralReference: a,
      objectprice: 3_000_000,
      house: house ? {} : undefined
    };
    const previous = saved(reconcileParcels(plans([plot]), cadastre, [], []));
    const next = plans([{ ...plot, objectprice: 0, house: house ? undefined : {} }]);
    const record = saved(reconcileParcels(next, cadastre, [], previous))[0]!;
    const parcel = mapRawParcel({ ...record, id: record.path.slice(0, -3) });
    expect(() => resolveParcelOffer(parcel)).toThrow(/Missing full price for SHR-L43/);
    const listing = { url: 'https://example.org/ad', price: 7_000_000, publishedOn: '2026-09-22' };
    expect(resolveParcelOffer(parcel, listing)).toMatchObject({
      source: 'private',
      price: listing.price
    });
  });

  it('keeps legacy prices unlabelled and compares only consecutive observations with a house', () => {
    const plot = { id: 'L43', cadastralReference: a, objectprice: 200 };
    const cadastre = nspd([a]);
    const [record] = saved(reconcileParcels(plans([plot]), cadastre, [], []));
    const legacy = { on: '2026-09-21', price: 200 };
    const previous = [{ ...record!, data: { ...record!.data, price_history: [legacy] } }];
    const withHouse = { ...plot, house: {} };
    const first = reconcileParcels(plans([withHouse]), cadastre, [], previous);
    expect(first.records[0]?.data.price_history).toEqual([
      legacy,
      { on: '2026-09-22', price: 200, house: true }
    ]);
    const changed = reconcileParcels(
      plans([{ ...withHouse, objectprice: 250 }]),
      cadastre,
      [],
      saved(first)
    );
    const latest = changed.records[0]!;
    const offer = resolveParcelOffer(mapRawParcel({ ...latest, id: latest.path.slice(0, -3) }));
    expect(offer).toMatchObject({
      history: [{ price: 200 }, { price: 250 }],
      lastChange: { amount: 50, percent: 25 }
    });
  });

  it('keeps the whole offer when its confirmed alias disappears', () => {
    const confirmed = match(['SHR-L43', 'SHR-L44'], a, { 'SHR-L43': a, 'SHR-L44': b }, 'SHR-L43');
    const primary = { id: 'L43', cadastralReference: a, objectprice: 50, house: { areaM2: 90 } };
    const alias = { id: 'L44', cadastralReference: b, objectprice: 200, house: { areaM2: 225 } };
    const selected = [
      { ...confirmed[0]!, price_source_code: 'SHR-L44', price_evidence: 'Цена целого' }
    ];
    const active = plans([primary, alias]);
    const previous = saved(reconcileParcels(active, nspd([a]), selected, []));
    const missing = reconcileParcels(plans([primary]), nspd([a]), selected, previous);
    expect(missing.conflicts[0]).toContain('missing whole-parcel offer source SHR-L44');
    expect(missing.records[0]?.data).toMatchObject({
      house: { area_m2: 225 },
      price_history: [{ on: '2026-09-22', price: 200 }]
    });
  });

  it('retains disputed fields without suppressing agreed changes across aliases', () => {
    const primary = { id: 'L43', cadastralReference: a, house: { areaM2: 100 } };
    const alias = { id: 'L44', cadastralReference: b, house: { areaM2: 150 } };
    const confirmed = match(['SHR-L43', 'SHR-L44'], a, { 'SHR-L43': a, 'SHR-L44': b }, 'SHR-L43');
    const previous = saved(
      reconcileParcels(plans([{ ...primary, secondary_sale: 'Да', house: {} }]), nspd([a]), [], [])
    );
    const update = reconcileParcels(plans([primary, alias]), nspd([a]), confirmed, previous);
    const { secondary_sale, house } = update.records[0]!.data;
    expect({ secondary_sale, house, conflicts: update.conflicts }).toMatchInlineSnapshot(`
      {
        "conflicts": [
          "SHR-L43, SHR-L44: conflicting house",
        ],
        "house": {
          "area_m2": undefined,
        },
        "secondary_sale": undefined,
      }
    `);
  });

  it('matches exact references and confirmed aliases, but never guesses from a nearby contour', () => {
    const sources = plans([
      { id: 'L43', cadastralReference: b },
      { id: 'L44', cadastralReference: c },
      { id: 'L45', cadastralReference: a },
      { id: 'L46' }
    ]);
    const confirmed = match(['SHR-L43', 'SHR-L44'], b, { 'SHR-L43': b, 'SHR-L44': c }, 'SHR-L43');
    const resolution = resolveParcels(sources, nspd([a, b]), confirmed);
    expect({
      groups: resolution.candidates.map((item) => item.plots.map((plot) => plot.code)),
      unresolved: resolution.unresolved,
      conflicts: resolution.conflicts
    }).toMatchInlineSnapshot(`
      {
        "conflicts": [],
        "groups": [
          [
            "SHR-L45",
          ],
          [
            "SHR-L43",
            "SHR-L44",
          ],
        ],
        "unresolved": [
          "SHR-L46: unmatched reference undefined",
        ],
      }
    `);
    const changed = plans([
      { id: 'L43', cadastralReference: b },
      { id: 'L44', cadastralReference: a }
    ]);
    expect(resolveParcels(changed, nspd([a, b]), confirmed).conflicts).toContain(
      'SHR-L43: confirmed reference changed for SHR-L44: 50:33:0010101:2998 (was 50:33:0010101:3000)'
    );
  });

  it('reuses a confirmed absent reference, but flags any new reference even to its target', () => {
    const confirmed = match(['SHR-L43'], a, { 'SHR-L43': { absent: true } });
    const original = plans([{ id: 'L43' }]);
    const first = reconcileParcels(original, nspd([a]), confirmed, []);
    expect(first.records[0]?.data.code).toBe('SHR-L43');
    const repeated = reconcileParcels(original, nspd([a]), confirmed, saved(first));
    expect([repeated.added, repeated.deleted, repeated.conflicts]).toEqual([[], [], []]);
    for (const number of [a, b]) {
      const changed = resolveParcels(
        plans([{ id: 'L43', cadastralReference: number }]),
        nspd([a, b]),
        confirmed
      );
      expect(changed.candidates).toEqual([]);
      expect(changed.conflicts).toContain(
        `SHR-L43: confirmed reference changed for SHR-L43: ${number} (was absent)`
      );
    }
  });

  it('imports a compound group once, preserves its history on repeat, and never publishes a partial group', () => {
    const source = plans([{ id: 'E35', cadastralReference: c, objectprice: 200 }]);
    const confirmed: ConfirmedMatches = [
      {
        codes: ['SHR-E35'],
        cadastral_numbers: [a, b],
        source_cadastral_references: { 'SHR-E35': c },
        evidence: 'Проверены межи'
      }
    ];
    const first = reconcileParcels(source, nspd([a, b]), confirmed, []);
    expect(
      first.records[0]?.data.cadastral_parts?.map(({ cadastral_number, area_m2 }) => ({
        cadastral_number,
        area_m2
      }))
    ).toMatchInlineSnapshot(`
      [
        {
          "area_m2": 2150,
          "cadastral_number": "50:33:0010101:2998",
        },
        {
          "area_m2": 2150,
          "cadastral_number": "50:33:0010101:2999",
        },
      ]
    `);
    expect(first.records[0]?.data.cadastral_number).toBeUndefined();
    const repeated = reconcileParcels(source, nspd([a, b]), confirmed, saved(first));
    expect([
      repeated.added,
      repeated.deleted,
      repeated.geometryChanged,
      repeated.detailsChanged,
      repeated.records[0]?.data.price_history
    ]).toMatchInlineSnapshot(`
      [
        [],
        [],
        [],
        [],
        [
          {
            "house": false,
            "on": "2026-09-22",
            "price": 200,
          },
        ],
      ]
    `);
    expect(repeated.records[0]?.body).toBe(saved(first)[0]?.body);
    const incomplete = reconcileParcels(source, nspd([a]), confirmed, saved(first));
    expect(incomplete.records).toEqual([]);
    expect(incomplete.unresolved).toContain(
      `SHR-E35: incomplete confirmed group, no cadastral contour ${b}`
    );
    expect(
      resolveParcels(plans([{ id: 'E35', cadastralReference: a }]), nspd([a, b]), confirmed)
        .conflicts[0]
    ).toContain('confirmed reference changed');
    const colliding = resolveParcels(
      plans([
        { id: 'E35', cadastralReference: c },
        { id: 'E36', cadastralReference: b }
      ]),
      nspd([a, b]),
      confirmed
    );
    expect(colliding.candidates).toHaveLength(1);
    expect(colliding.conflicts).toContain(
      `SHR-E36: direct reference collides with confirmed group ${b}`
    );
    expect(() =>
      reconcileParcels(
        plans([{ id: 'E36', cadastralReference: c }]),
        nspd([a, b]),
        [{ ...confirmed[0]!, codes: ['SHR-E36'], source_cadastral_references: { 'SHR-E36': c } }],
        saved(first)
      )
    ).toThrow(/cadastral group identity changed/);
  });

  it('checks the entire mixed-reference group and tolerates a vanished alias', () => {
    const confirmed = match(
      ['SHR-L43', 'SHR-L44'],
      a,
      { 'SHR-L43': b, 'SHR-L44': { absent: true } },
      'SHR-L43'
    );
    const original = plans([{ id: 'L43', cadastralReference: b }, { id: 'L44' }]);
    expect(
      resolveParcels(original, nspd([a]), confirmed).candidates[0]?.plots.map(({ code }) => code)
    ).toEqual(['SHR-L43', 'SHR-L44']);
    const changed = resolveParcels(plans([{ id: 'L43' }, { id: 'L44' }]), nspd([a]), confirmed);
    expect(changed.candidates).toEqual([]);
    expect(changed.conflicts).toContain(
      `SHR-L43: confirmed reference changed for SHR-L43: absent (was ${b})`
    );
    expect(
      resolveParcels(
        plans([{ id: 'L43', cadastralReference: b }]),
        nspd([a]),
        confirmed
      ).candidates[0]?.plots.map(({ code }) => code)
    ).toEqual(['SHR-L43']);
  });

  it('keeps confirmed parcels when a direct collision arrives before or after them', () => {
    const confirmed = match(['SHR-L43'], a, { 'SHR-L43': a });
    const original = saved(
      reconcileParcels(plans([{ id: 'L43', cadastralReference: a }]), nspd([a]), confirmed, [])
    );
    for (const plots of [
      [
        { id: 'L45', cadastralReference: a },
        { id: 'L43', cadastralReference: a }
      ],
      [
        { id: 'L43', cadastralReference: a },
        { id: 'L45', cadastralReference: a }
      ]
    ]) {
      const sources = plans(plots);
      const resolution = resolveParcels(sources, nspd([a]), confirmed);
      expect({
        candidates: resolution.candidates.map(({ plots }) => plots.map(({ code }) => code)),
        conflicts: resolution.conflicts
      }).toMatchInlineSnapshot(`
        {
          "candidates": [
            [
              "SHR-L43",
            ],
          ],
          "conflicts": [
            "SHR-L45: direct reference collides with confirmed group 50:33:0010101:2998",
          ],
        }
      `);
      const update = reconcileParcels(sources, nspd([a]), confirmed, original);
      expect(update.deleted).toEqual([]);
      expect(update.records[0]?.data.code).toBe('SHR-L43');
    }
  });

  it('keeps the cadastral record through boundary change and merge; requires selection for a new number', () => {
    const first = reconcileParcels(
      plans([
        { id: 'L43', cadastralReference: a, objectprice: 100 },
        { id: 'L44', cadastralReference: b, objectprice: 200 }
      ]),
      nspd([a, b]),
      [],
      []
    );
    const old = first.records.map((record, index) => ({
      path: record.path,
      data: record.data,
      body: index ? 'Отдельная заметка L44.\n' : 'Заметка **дословно**.\n\nВторой абзац.\n'
    }));
    const second = reconcileParcels(
      plans([
        { id: 'L43', cadastralReference: a, objectprice: 300 },
        { id: 'L44', cadastralReference: b, objectprice: 400 }
      ]),
      nspd([a, b], 120),
      [],
      old
    );
    expect(second.geometryChanged).toEqual(['shr/l/l43.md', 'shr/l/l44.md']);
    const linked = match(['SHR-L43', 'SHR-L44'], a, { 'SHR-L43': a, 'SHR-L44': b }, 'SHR-L43');
    const merge = reconcileParcels(
      plans([
        { id: 'L43', cadastralReference: a, objectprice: 300 },
        { id: 'L44', cadastralReference: b, objectprice: 400 }
      ]),
      nspd([a]),
      linked,
      old
    );
    expect({
      kept: merge.records.map((record) => [
        record.path,
        record.data.aliases,
        record.body,
        record.data.price_history
      ]),
      removed: merge.deleted,
      priceConflict: merge.conflicts
    }).toMatchInlineSnapshot(`
      {
        "kept": [
          [
            "shr/l/l43.md",
            [
              "SHR-L44",
            ],
            "Заметка **дословно**.

      Второй абзац.
      ",
            [
              {
                "house": false,
                "on": "2026-09-22",
                "price": 100,
              },
            ],
          ],
        ],
        "priceConflict": [
          "SHR-L43: part prices SHR-L43=300, SHR-L44=400; kept 100 (whole-parcel price unconfirmed)",
        ],
        "removed": [
          "shr/l/l44.md",
        ],
      }
    `);
    const unchosen = reconcileParcels(
      plans([
        { id: 'L43', cadastralReference: a },
        { id: 'L44', cadastralReference: b }
      ]),
      nspd([c]),
      match(['SHR-L43', 'SHR-L44'], c, { 'SHR-L43': a, 'SHR-L44': b }),
      old
    );
    expect(unchosen.records).toEqual([]);
    expect(unchosen.unresolved[0]).toContain('choose primary_code');
    const chosen = reconcileParcels(
      plans([
        { id: 'L43', cadastralReference: a },
        { id: 'L44', cadastralReference: b }
      ]),
      nspd([c]),
      match(['SHR-L43', 'SHR-L44'], c, { 'SHR-L43': a, 'SHR-L44': b }, 'SHR-L44'),
      old
    );
    expect(chosen.records[0]?.body).toBe(old[1]?.body);
    expect(chosen.records[0]?.body).not.toBe(old[0]?.body);
    expect(chosen.records[0]?.data.code).toBe('SHR-L44');
    expect(chosen.records[0]?.data.price_history).toEqual(old[1]?.data.price_history);
    expect(chosen.bindings).toEqual([{ code: 'SHR-L44', retained: b, absorbed: [a] }]);
    expect(merge.bindings).toEqual([{ code: 'SHR-L43', retained: a, absorbed: [b] }]);
  });

  it.each([
    { retained: a, absorbed: b, first: 'merge' },
    { retained: b, absorbed: a, first: 'rename' }
  ])(
    'rejects reuse of an absorbed record when the $first comes first',
    ({ retained, absorbed }) => {
      const original = [
        { id: 'L43', cadastralReference: retained, objectprice: 100 },
        { id: 'L44', cadastralReference: absorbed, objectprice: 200 }
      ];
      const cadastre = nspd([a, b]);
      const previous = saved(reconcileParcels(plans(original), cadastre, [], []));
      const linked = match(
        ['SHR-L43', 'SHR-L44'],
        retained,
        { 'SHR-L43': retained, 'SHR-L44': absorbed },
        'SHR-L43'
      );
      const next = plans([...original, { id: 'L45', cadastralReference: absorbed }]);
      expect(() => reconcileParcels(next, cadastre, linked, previous)).toThrow(
        /l44\.md.*reused twice/
      );
    }
  );

  it('rejects swapped cadastral numbers on every import without deleting the saved records', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'parcel-swap-'));
    const source = (first: string, second: string) =>
      plans([
        { id: 'L43', cadastralReference: first, objectprice: 100 },
        { id: 'L44', cadastralReference: second, objectprice: 200 }
      ]);
    const cadastre = nspd([a, b]);
    try {
      const initial = reconcileParcels(source(a, b), cadastre, [], []);
      await writeParcelUpdate(directory, { ...initial, records: saved(initial) });
      const original = await readSavedParcels(directory);
      const update = async () => {
        const previous = await readSavedParcels(directory);
        const changes = reconcileParcels(source(b, a), cadastre, [], previous);
        await writeParcelUpdate(directory, changes);
      };
      await expect(update()).rejects.toThrow(/SHR-L4[34].*identity changed/);
      await expect(update()).rejects.toThrow(/identity changed/);
      expect(await readSavedParcels(directory)).toEqual(original);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it.each(['genplan', 'private'])(
    'rejects a new key holding another parcel’s %s history',
    (source) => {
      const first = {
        id: 'L43',
        cadastralReference: a,
        objectprice: source === 'genplan' ? 100 : 0
      };
      const second = { id: 'L44', cadastralReference: b, objectprice: 200 };
      const cadastre = nspd([a, b]);
      const initial = saved(reconcileParcels(plans([first, second]), cadastre, [], []));
      const absent = reconcileParcels(plans([second]), cadastre, [], initial);
      const series = [
        {
          publishedOn: '2026-09-21',
          closed: true,
          house: false,
          observations: [{ on: '2026-09-21', price: 500 }]
        }
      ];
      const removed = transferGenplanHistory(
        source === 'private' ? [{ numbers: [a], series }] : [],
        initial,
        absent
      );
      const history = readPublications(writePublications(removed.publications));
      const next = reconcileParcels(
        plans([{ ...second, cadastralReference: a }]),
        cadastre,
        [],
        removed.records
      );
      expect(() => transferGenplanHistory(history, removed.records, next)).toThrow(
        /SHR-L44.*saved history.*2998/
      );
    }
  );

  it.each([
    { before: [a], after: [c, b] },
    { before: [b, a], after: [c, a] },
    { before: [b, a], after: [c] },
    { before: [a], after: [b] }
  ])('keeps one history for unchanged designations from $before to $after', ({ before, after }) => {
    const code = 'SHR-L43';
    const source = plans([{ id: 'L43', cadastralReference: a, objectprice: 100 }]);
    const confirmed = (numbers: string[]): ConfirmedMatches => [
      {
        codes: [code],
        cadastral_number: numbers.length === 1 ? numbers[0] : undefined,
        cadastral_numbers: numbers.length > 1 ? numbers : undefined,
        source_cadastral_references: { [code]: a },
        evidence: 'Проверены межи'
      }
    ];
    const previous = saved(reconcileParcels(source, nspd(before), confirmed(before), []));
    const series = [
      {
        publishedOn: '2026-09-22',
        closed: false,
        house: false,
        observations: [{ on: '2026-09-22', price: 500 }]
      }
    ];
    const next = reconcileParcels(
      plans([{ id: 'L43', cadastralReference: a, objectprice: 150 }], '2026-09-23T12:00:00+03:00'),
      nspd(after),
      confirmed(after),
      previous
    );
    const returned = transferGenplanHistory(
      [{ numbers: before.toSorted(), series }],
      previous,
      next
    );
    const listings = resolveParcelListings(
      JSON.stringify([
        {
          parcel: code,
          cadastral_numbers: after,
          price: 500,
          url: 'https://example.org/ad',
          published_on: '2026-09-22'
        }
      ]),
      returned.records
    );
    const parcels = returned.records.map((record) =>
      mapRawParcel({ ...record, id: record.path.slice(0, -3) })
    );
    const result = reconcilePublications(
      returned.publications,
      { parcels, listings },
      { changes: next }
    );
    expect(returned.records[0]?.body).toBe(previous[0]?.body);
    expect(parcels.map(({ priceHistory }) => priceHistory.map(({ price }) => price))).toEqual([
      [100, 150]
    ]);
    const stored = readPublications(writePublications(result.records));
    expect(stored).toEqual([{ numbers: after.toSorted(), series }]);
    expect(reconcilePublications(stored, { parcels, listings }).history.get(code)).toHaveLength(1);
  });

  it('keeps the closed series and skips a repeated whole price for a position with an alias', () => {
    const source = plans([
      { id: 'L43', cadastralReference: a, objectprice: 100 },
      { id: 'L44', cadastralReference: b, objectprice: 200 }
    ]);
    const group = {
      codes: ['SHR-L43', 'SHR-L44'],
      primary_code: 'SHR-L44',
      source_cadastral_references: { 'SHR-L43': a, 'SHR-L44': b },
      evidence: 'Проверены межи',
      price_source_code: 'SHR-L43',
      price_evidence: 'Цена целого'
    };
    const previous = saved(
      reconcileParcels(source, nspd([a]), [{ ...group, cadastral_number: a }], [])
    );
    const next = reconcileParcels(
      source,
      nspd([b, c]),
      [{ ...group, cadastral_numbers: [c, b] }],
      previous
    );
    const series = [
      {
        publishedOn: '2026-09-21',
        closed: true,
        house: false,
        observations: [{ on: '2026-09-21', price: 500 }]
      }
    ];
    const returned = transferGenplanHistory([{ numbers: [a], series }], previous, next);
    const parcels = returned.records.map((record) =>
      mapRawParcel({ ...record, id: record.path.slice(0, -3) })
    );
    expect(parcels).toMatchObject([
      { code: 'SHR-L44', aliases: ['SHR-L43'], priceHistory: [{ price: 100 }] }
    ]);
    expect(
      reconcilePublications(returned.publications, { parcels }, { changes: next }).records
    ).toEqual([{ numbers: [b, c], series }]);
  });

  it('drops vanished aliases, codes, or contours', () => {
    const source = plans([
      { id: 'L43', cadastralReference: a, objectprice: 100 },
      { id: 'L44', cadastralReference: b, objectprice: 200 }
    ]);
    const linked = match(['SHR-L43', 'SHR-L44'], a, { 'SHR-L43': a, 'SHR-L44': b }, 'SHR-L43');
    const first = saved(reconcileParcels(source, nspd([a]), linked, []));
    expect(first[0]?.data.price_history).toEqual([]);
    const aliasGone = reconcileParcels(
      plans([{ id: 'L43', cadastralReference: a }]),
      nspd([a]),
      linked,
      first
    );
    expect(aliasGone.records[0]?.data.aliases).toEqual([]);
    const primaryGone = reconcileParcels(
      plans([{ id: 'L44', cadastralReference: b }]),
      nspd([a]),
      linked,
      first
    );
    expect([
      primaryGone.renamed,
      primaryGone.records[0]?.body,
      primaryGone.records[0]?.data.price_history
    ]).toMatchInlineSnapshot(`
        [
          [
            "shr/l/l43.md -> shr/l/l44.md",
          ],
          "Заметка **дословно**.

        Второй абзац.
        ",
          [],
        ]
      `);
    expect(
      reconcileParcels(plans([{ id: 'L43', cadastralReference: a }]), nspd([b]), [], first).deleted
    ).toEqual(['shr/l/l43.md']);
    const removed = reconcileParcels(
      plans([{ id: 'L45', cadastralReference: b }]),
      nspd([a, b]),
      [],
      first
    );
    expect(removed.deleted).toEqual(['shr/l/l43.md']);
    expect(formatParcelUpdate(removed, nspd([a, b]))).toContain('Удалены: 1');
  });

  it('keeps ambiguous status, unions features, and only observes a confirmed whole-parcel price', () => {
    const sources = plans([
      {
        id: 'L43',
        cadastralReference: a,
        location: 'с видом на лес',
        status: 'Свободен',
        objectprice: 100
      },
      { id: 'L44', cadastralReference: b, location: 'с прудом', status: 'Продан', objectprice: 200 }
    ]);
    const confirmed = match(['SHR-L43', 'SHR-L44'], a, { 'SHR-L43': a, 'SHR-L44': b }, 'SHR-L43');
    const initial = reconcileParcels(sources, nspd([a]), confirmed, []);
    expect(initial.records[0]?.data.status).toBeUndefined();
    expect(initial.records[0]?.data.features).toEqual(['forest_view', 'pond']);
    expect(initial.conflicts[0]).toContain('statuses');
    expect(formatParcelUpdate(initial, nspd([a]))).toContain('Конфликты: 1');
    const withPrice: ConfirmedMatches = [
      {
        ...confirmed[0]!,
        price_source_code: 'SHR-L43',
        price_evidence: 'Цена целого подтверждена'
      }
    ];
    const sameStatus = plans([
      { id: 'L43', cadastralReference: a, objectprice: 100 },
      { id: 'L44', cadastralReference: b, objectprice: 200 }
    ]);
    const observed = reconcileParcels(sameStatus, nspd([a]), withPrice, saved(initial));
    expect(observed.records[0]?.data.price_history).toEqual([
      { on: '2026-09-22', price: 100, house: false }
    ]);
    expect(
      reconcileParcels(sameStatus, nspd([a]), withPrice, saved(observed)).records[0]?.data
        .price_history
    ).toEqual(observed.records[0]?.data.price_history);
    const changed = reconcileParcels(
      plans(
        [
          { id: 'L43', cadastralReference: a, objectprice: 200 },
          { id: 'L44', cadastralReference: b, objectprice: 200 }
        ],
        '2026-09-23T12:00:00+03:00'
      ),
      nspd([a]),
      withPrice,
      saved(observed)
    );
    const returned = reconcileParcels(
      plans(
        [
          { id: 'L43', cadastralReference: a, objectprice: 100 },
          { id: 'L44', cadastralReference: b, objectprice: 200 }
        ],
        '2026-09-24T12:00:00+03:00'
      ),
      nspd([a]),
      withPrice,
      saved(changed)
    );
    expect(returned.records[0]?.data.price_history).toMatchInlineSnapshot(`
      [
        {
          "house": false,
          "on": "2026-09-22",
          "price": 100,
        },
        {
          "house": false,
          "on": "2026-09-23",
          "price": 200,
        },
        {
          "house": false,
          "on": "2026-09-24",
          "price": 100,
        },
      ]
    `);
    // An older accepted genplan cannot add a stale price during a cadastral-only update.
    const oldPlan = reconcileParcels(sameStatus, nspd([a]), withPrice, saved(changed));
    expect(oldPlan.records[0]?.data.price_history).toEqual(changed.records[0]?.data.price_history);
    const sold = reconcileParcels(
      plans([
        { id: 'L43', cadastralReference: a, objectprice: 999, status: 'Продан' },
        { id: 'L44', cadastralReference: b, objectprice: 999, status: 'Продан' }
      ]),
      nspd([a]),
      withPrice,
      saved(observed)
    );
    expect(sold.records[0]?.data.price_history).toEqual(observed.records[0]?.data.price_history);
    const unavailable = reconcileParcels(
      plans([
        { id: 'L43', cadastralReference: a, objectprice: 999, status: 'Снят с продажи' },
        { id: 'L44', cadastralReference: b, objectprice: 999, status: 'Снят с продажи' }
      ]),
      nspd([a]),
      withPrice,
      saved(observed)
    );
    expect(unavailable.records[0]?.data.price_history).toEqual(
      observed.records[0]?.data.price_history
    );
    const backOnSale = reconcileParcels(
      plans(
        [
          { id: 'L43', cadastralReference: a, objectprice: 300, status: 'Забронирован' },
          { id: 'L44', cadastralReference: b, objectprice: 999, status: 'Забронирован' }
        ],
        '2026-09-23T12:00:00+03:00'
      ),
      nspd([a]),
      withPrice,
      saved(unavailable)
    );
    expect(backOnSale.records[0]?.data.price_history.at(-1)).toEqual({
      house: false,
      on: '2026-09-23',
      price: 300
    });
    const zero = reconcileParcels(
      plans([
        { id: 'L43', cadastralReference: a, objectprice: 0 },
        { id: 'L44', cadastralReference: b, objectprice: 0 }
      ]),
      nspd([a]),
      withPrice,
      saved(observed)
    );
    expect(zero.records[0]?.data.price_history).toEqual(observed.records[0]?.data.price_history);
    const missing = reconcileParcels(
      plans([
        { id: 'L43', cadastralReference: a },
        { id: 'L44', cadastralReference: b }
      ]),
      nspd([a]),
      withPrice,
      saved(observed)
    );
    expect(missing.records[0]?.data.price_history).toEqual(observed.records[0]?.data.price_history);
  });

  it('parses exactly one JSON assignment without executing surrounding JavaScript', () => {
    const json = JSON.stringify([
      { id: 'L43', cadastral_number: a, status: 'Свободен', location: 'луговой', objectprice: 100 }
    ]);
    const html = `<script>window['houses_data'] = ${json}</script>`;
    expect(
      parseGenplanPage(html, 'shr', 'https://example.org/', '2026-09-22T12:00:00Z').plots[0]?.id
    ).toBe('L43');
    expect(
      parseGenplanPage(
        html.replace('Свободен', '  Свободен  '),
        'shr',
        'https://example.org/',
        '2026-09-22T12:00:00Z'
      ).plots[0]?.status
    ).toBe('Свободен');
    expect(
      parseGenplanPage(
        `<!-- ${html} --><script data-description="a > b">window['houses_data'] = ${json}</script>`,
        'shr',
        'https://example.org/',
        '2026-09-22T12:00:00Z'
      ).plots[0]?.id
    ).toBe('L43');
    expect(() =>
      parseGenplanPage(
        `<!-- ${html} --><div data-example="<script>window['houses_data'] = []</script>"></div>`,
        'shr',
        'https://example.org/',
        '2026-09-22T12:00:00Z'
      )
    ).toThrow('exactly one');
    expect(() =>
      parseGenplanPage(`${html}${html}`, 'shr', 'https://example.org/', '2026-09-22T12:00:00Z')
    ).toThrow('exactly one');
    expect(() =>
      parseGenplanPage('<h1>Error</h1>', 'shr', 'https://example.org/', '2026-09-22T12:00:00Z')
    ).toThrow('exactly one');
    expect(() =>
      parseGenplanPage(
        `<script>window['houses_data'] = ${json}; globalThis.x = true</script>`,
        'shr',
        'https://example.org/',
        '2026-09-22T12:00:00Z'
      )
    ).toThrow('unsupported');
    expect(() =>
      parseGenplanPage(
        '<script>window["houses_data"] = []</script>',
        'shr',
        'https://example.org/',
        '2026-09-22T12:00:00Z'
      )
    ).toThrow('exactly one');
    expect(() =>
      parseGenplanPage(
        "<script>window['houses_data'] = [broken]</script>",
        'shr',
        'https://example.org/',
        '2026-09-22T12:00:00Z'
      )
    ).toThrow();
    expect(() =>
      parseGenplanPage(
        "<script>window['houses_data'] = []</script>",
        'shr',
        'https://example.org/',
        '2026-09-22T12:00:00Z'
      )
    ).toThrow();
  });

  it('keeps genplan plots in natural ID order regardless of source order', () => {
    const snapshot = {
      part: 'shr',
      page: 'https://example.org/',
      capturedAt: '2026-09-22T12:00:00Z',
      plots: ['L10', 'L2', 'L1', 'L01'].map((id) => ({
        id,
        status: 'Свободен',
        location: 'луговой'
      }))
    };
    expect(GenplanSnapshotSchema.parse(snapshot).plots.map(({ id }) => id)).toEqual([
      'L01',
      'L1',
      'L2',
      'L10'
    ]);
    expect(
      GenplanSnapshotSchema.parse({ ...snapshot, plots: snapshot.plots.toReversed() }).plots
    ).toEqual(GenplanSnapshotSchema.parse(snapshot).plots);
  });

  it('does not treat a missing records directory as an empty price history', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'parcel-missing-'));
    try {
      await expect(readSavedParcels(join(directory, 'missing'))).rejects.toMatchObject({
        code: 'ENOENT'
      });
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('writes files atomically, preserves Markdown text, and repeats without file changes', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'parcel-update-'));
    try {
      const first = reconcileParcels(
        plans([{ id: 'L43', cadastralReference: a, objectprice: 100 }]),
        nspd([a]),
        [],
        []
      );
      const body = 'Заметка **дословно**.\n\nВторой абзац.\n';
      await writeParcelUpdate(directory, {
        ...first,
        records: first.records.map((record) => ({ ...record, body }))
      });
      const stored = await readSavedParcels(directory);
      const content = await readFile(join(directory, 'shr/l/l43.md'), 'utf8');
      expect(content).not.toContain('aliases: []');
      expect(stored[0]?.data.aliases).toEqual([]);
      const repeated = reconcileParcels(
        plans([{ id: 'L43', cadastralReference: a, objectprice: 100 }]),
        nspd([a]),
        [],
        stored
      );
      await writeParcelUpdate(directory, repeated);
      expect(await readFile(join(directory, 'shr/l/l43.md'), 'utf8')).toBe(content);
      expect(repeated.added).toEqual([]);
      const renamed = reconcileParcels(
        plans([{ id: 'M44', cadastralReference: a, objectprice: 100 }]),
        nspd([a]),
        [],
        stored
      );
      await writeParcelUpdate(directory, renamed);
      expect((await readSavedParcels(directory)).map((record) => record.path)).toEqual([
        'shr/m/m44.md'
      ]);
      expect((await readSavedParcels(directory))[0]?.body).toBe(body);
      expect((await readSavedParcels(directory))[0]?.data.price_history).toEqual(
        stored[0]?.data.price_history
      );
      expect(renamed.renamed).toEqual(['shr/l/l43.md -> shr/m/m44.md']);
      expect(formatParcelUpdate(renamed, nspd([a]))).toContain('Переименованы: 1');
      expect(formatParcelUpdate(first, nspd([a]))).toContain('Добавлены: 1');
      expect(formatParcelUpdate(renamed, nspd([a]))).toContain('Удалены: 0');
      expect(
        formatParcelUpdate(reconcileParcels(plans([{ id: 'L43' }]), nspd([a]), [], []), nspd([a]))
      ).toContain('Не сопоставлены: 1');
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('replaces one file through a temporary sibling and leaves no temporary file', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'parcel-atomic-'));
    try {
      const path = join(directory, 'genplans/shr.json');
      await writeAtomic(path, '{"part":"shr"}\n');
      await writeAtomic(path, '{"part":"shf"}\n');
      expect(await readFile(path, 'utf8')).toBe('{"part":"shf"}\n');
      expect(await readdir(join(directory, 'genplans'))).toEqual(['shr.json']);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('exits before touching accepted files when one of four saved pages is malformed', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'parcel-invalid-'));
    const sources = new URL('../../../data/parcel-sources/', import.meta.url);
    const original = await readFile(new URL('genplans/shr.json', sources), 'utf8');
    try {
      await mkdir(join(directory, 'genplans'));
      for (const part of ['shr', 'shf', 'shp']) {
        await writeFile(
          join(directory, 'genplans', `${part}.json`),
          JSON.stringify({
            part,
            page: `https://example.org/${part}`,
            capturedAt: '2026-09-24T12:00:00Z',
            plots: [{ id: 'L43', status: 'Свободен', location: 'луговой' }]
          })
        );
      }
      await writeFile(join(directory, 'genplans/shv.json'), '<h1>service failure</h1>');
      const script = new URL('../../../../scripts/parcels/update.ts', import.meta.url);
      const result = spawnSync(
        process.execPath,
        [script.pathname, 'genplans', '--snapshot', directory],
        {
          encoding: 'utf8',
          cwd: new URL('../../../../../', import.meta.url).pathname
        }
      );
      expect(result.status).not.toBe(0);
      expect(await readFile(new URL('genplans/shr.json', sources), 'utf8')).toBe(original);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('rejects an unverified cadastral replacement without changing accepted data', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'parcel-nspd-'));
    const sources = new URL('../../../data/parcel-sources/', import.meta.url);
    const accepted = await readFile(new URL('nspd.json', sources), 'utf8');
    try {
      await copyFile(new URL('nspd.ndjson', sources), join(directory, 'nspd.ndjson'));
      const metadata = JSON.parse(accepted);
      metadata.response.coverageVerified = false;
      await writeFile(join(directory, 'nspd.json'), JSON.stringify(metadata));
      const script = new URL('../../../../scripts/parcels/update.ts', import.meta.url);
      const result = spawnSync(
        process.execPath,
        [script.pathname, 'nspd', '--snapshot', directory],
        { encoding: 'utf8', cwd: new URL('../../../../../', import.meta.url).pathname }
      );
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain('verify the new cadastral response coverage');
      expect(await readFile(new URL('nspd.json', sources), 'utf8')).toBe(accepted);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
