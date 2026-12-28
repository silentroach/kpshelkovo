import { expect, it } from 'vitest';

import { parcelCaption } from '../parcel-caption';

it('shows only current offer terms and known areas in the parcel caption', () => {
  const reserved = { status: 'reserved', area: 945.25, price: 3_359_040 } as const;
  const listing = { price: 4_500_000, url: 'https://example.org/ad' };
  expect(
    [
      parcelCaption(reserved),
      parcelCaption({ ...reserved, listing, house: { areaM2: 125 } }),
      parcelCaption({ listing, house: {} }),
      parcelCaption({ status: 'sold', area: 1200, house: {} }),
      parcelCaption({})
    ].map((caption) => caption.replaceAll('\u00a0', '·'))
  ).toMatchInlineSnapshot(`
    [
      "В продаже · 9,45·сот. · 3·359·040·₽ · забронирован",
      "В продаже · 9,45·сот. · дом 125·м² · 4·500·000·₽",
      "В продаже · с домом · 4·500·000·₽",
      "12·сот.",
      "",
    ]
  `);
});
