import { z } from 'zod';

const longitude = z.number().min(-180).max(180);
const latitude = z.number().min(-90).max(90);

export const RawLocalRoadsSchema = z.array(
  z.strictObject({
    id: z.string().trim().min(1),
    points: z
      .array(
        z.union([
          z.strictObject({ osm_node: z.int().positive() }),
          z.strictObject({
            osm_edge: z.tuple([z.int().positive(), z.int().positive()]),
            position: z.tuple([longitude, latitude])
          }),
          z.tuple([z.string().trim().min(1), longitude, latitude]),
          z.tuple([longitude, latitude])
        ])
      )
      .min(2)
  })
);

export type RawLocalRoads = z.output<typeof RawLocalRoadsSchema>;
