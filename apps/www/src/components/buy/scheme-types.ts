export type Point = readonly [x: number, y: number];
export type Rings = readonly (readonly Point[])[];

export interface LabelBox {
  readonly x: number;
  readonly y: number;
  readonly rx: number;
  readonly ry: number;
}

export interface SideLabel extends LabelBox {
  readonly text: string;
  readonly angle: number;
}
