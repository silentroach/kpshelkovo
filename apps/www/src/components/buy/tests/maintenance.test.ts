import { describe, expect, it } from 'vitest';

import { maintenance } from '@/components/buy/parcel/maintenance';

describe('maintenance', () => {
  it('rounds each period independently for 10.01 sotkas', () => {
    expect(maintenance(1001)).toEqual({ month: 8158, year: 97898 });
  });

  it('omits estimates for unknown area', () => {
    expect(maintenance()).toBeUndefined();
  });
});
