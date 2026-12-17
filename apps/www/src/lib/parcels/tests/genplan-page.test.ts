import { describe, expect, it } from 'vitest';

import { mapGenplanSnapshot } from '../genplan-mapper';
import { parseGenplanPage } from '../genplan-page';
import { GenplanSnapshotSchema } from '../source-schemas';

const plot = {
  id: 'D31',
  status: 'Свободен',
  cadastral_number: null,
  location: 'луговой',
  objectprice: 5000000,
  secondary_sale: 'Да',
  sales_type: 'Продажа девелопера'
};
const marker = '<img src="/img-maps/house-48.png">';
const house = `${marker}<div>Дом 225 м<sup>2</sup>&nbsp;Готов к проживанию</div>`;
const card = (id: string, body: string) =>
  `<li data-id="${id}"><div class="mark-cont"><div class="about-object">
    <p class="title">Участок ${id}</p>${body}</div></div></li>`;

const capture = (rows: readonly unknown[], cards = '') => {
  const html = `<ul>${cards}</ul><script>window['houses_data'] = ${JSON.stringify(rows)}</script>`;
  const snapshot = parseGenplanPage(html, 'shv', 'https://example.org/', '2026-12-16T00:00:00Z');
  return JSON.stringify(snapshot);
};

const replay = (rows: readonly unknown[], cards = '') =>
  mapGenplanSnapshot(GenplanSnapshotSchema.parse(JSON.parse(capture(rows, cards)))).plots;

describe('genplan offer snapshots', () => {
  it('ignores advertising fields when saving the snapshot', () => {
    expect(capture([{ ...plot, action: 'Y', price_old: '5200000' }])).toBe(capture([plot]));
  });

  it('replays the house and secondary flag together regardless of sales_type', () => {
    expect(replay([plot], card(plot.id, house))[0]).toMatchInlineSnapshot(`
      {
        "cadastralReference": undefined,
        "code": "SHV-D31",
        "features": [
          "meadow",
        ],
        "house": {
          "areaM2": 225,
        },
        "priceRub": 5000000,
        "secondarySale": true,
        "sourceId": "D31",
        "status": "available",
      }
    `);
  });

  it('matches by id, ignoring comments, scripts and unmarked area text', () => {
    const cards =
      card('F41', `<!--${house}--><script>${house}</script>Дом 106 м²`) +
      card('F40', `${marker}Дом 339,5 м²`);
    const plots = replay(
      [
        { ...plot, id: 'F41' },
        { ...plot, id: 'F40', status: 'Продан' }
      ],
      cards
    );
    expect(plots[0]).toMatchObject({ code: 'SHV-F40', status: 'sold', house: { areaM2: 339.5 } });
    expect(plots[1]?.house).toBeUndefined();
  });

  it('keeps a marked house without inventing a missing area', () => {
    const [result] = replay([plot], card(plot.id, `${marker}Дом`));
    expect(result?.house).toStrictEqual({ areaM2: undefined });
  });

  it.each([
    [card('D32', house), 'unknown plot D32'],
    [card('D31', house).replace('Участок D31', 'Участок D32'), 'names plot D32'],
    [card('D31', house) + card('D31', house), 'duplicate house card D31'],
    [card('D31', `${house} Дом 300 м²`), 'ambiguous house area for D31']
  ])('rejects conflicting cards: %s', (cards, message) => {
    expect(() => replay([plot], cards)).toThrow(message);
  });
});
