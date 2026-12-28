import type { Point, Rings } from '@/components/buy/parcel/scheme-types';

export const roundHundredths = (value: number) => +value.toFixed(2);

export const roundPoint = ([x, y]: Point): Point => [roundHundredths(x), roundHundredths(y)];

export const roundRings = (rings: Rings): Rings => rings.map((ring) => ring.map(roundPoint));
