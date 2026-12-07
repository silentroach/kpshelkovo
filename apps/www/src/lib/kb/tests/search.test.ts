import { describe, expect, it } from 'vitest';

import { isKbPageSearchable } from '../search';

describe('isKbPageSearchable', () => {
  it('uses only explicit visibility flags', () => {
    const cases = [
      {
        label: 'visible',
        flags: [] as const
      },
      {
        label: 'noindex',
        flags: ['noindex'] as const
      },
      {
        label: 'excluded',
        flags: ['exclude-from-site-search'] as const
      },
      {
        label: 'both-flags',
        flags: ['noindex', 'exclude-from-site-search'] as const
      }
    ].map((page) => ({
      label: page.label,
      searchable: isKbPageSearchable(page)
    }));

    expect(cases).toMatchInlineSnapshot(`
      [
        {
          "label": "visible",
          "searchable": true,
        },
        {
          "label": "noindex",
          "searchable": false,
        },
        {
          "label": "excluded",
          "searchable": false,
        },
        {
          "label": "both-flags",
          "searchable": false,
        },
      ]
    `);
  });
});
