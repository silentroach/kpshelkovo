import type { LngLatBounds } from '@yandex/ymaps3-types';
import { describe, expect, it } from 'vitest';

import { createMapCamera } from '../place-map-camera';
import { getInitialMapRequest } from '../place-map-url';

const bounds = (): LngLatBounds => [
  [37, 55],
  [38, 56]
];
const request = (query: string) => getInitialMapRequest(new URLSearchParams(query));

describe('place map camera', () => {
  it.each(['p=unknown', 'h=unknown'])('does not frame a fallback after %s fails', (target) => {
    const camera = createMapCamera(request(`l=shr&set=group&${target}`), () => false);
    expect(camera.fitWhenReady('shr', bounds)).toBeUndefined();
    expect(camera.fitWhenReady('set', bounds)).toBeUndefined();
  });

  it('lets a retry complete a set once, but respects a manual cancellation', () => {
    const camera = createMapCamera(request('set=group'), () => true);
    camera.toggleLayer('shr', true);
    expect(camera.fitWhenReady('set', bounds)).toEqual(bounds());
    expect(camera.fitWhenReady('set', bounds)).toBeUndefined();

    const cancelled = createMapCamera(request('set=group'), () => true);
    cancelled.toggleLayer('shr', false);
    cancelled.toggleLayer('shr', true);
    expect(cancelled.fitWhenReady('set', bounds)).toBeUndefined();
  });

  it('rechecks the selection when a manual layer finishes loading', () => {
    let selected = false;
    const camera = createMapCamera(request(''), () => selected);
    camera.toggleLayer('club', true);
    selected = true;
    expect(camera.fitWhenReady('club', bounds)).toBeUndefined();
    selected = false;
    expect(camera.fitWhenReady('club', bounds)).toBeUndefined();
  });

  it('preserves the initial parcel layer view on resize once its bounds are ready', () => {
    const camera = createMapCamera(request('l=shr'), () => false);
    expect(camera.shouldRefitOnResize(false)).toBe(true);
    camera.fitWhenReady('shr', bounds);
    expect(camera.shouldRefitOnResize(false)).toBe(false);
  });
});
