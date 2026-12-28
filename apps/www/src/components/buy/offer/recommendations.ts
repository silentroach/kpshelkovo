import type { BuySummary } from '@/components/buy/data/types';

const surface = ({ access }: BuySummary) => {
  if (!access?.roadM || access.asphaltM === undefined) {
    return;
  }
  if (!access.asphaltM) {
    return 'gravel';
  }
  return access.asphaltM < access.roadM ? 'mixed' : 'asphalt';
};

export const recommendations = (row: BuySummary, rows: readonly BuySummary[]) => {
  const codes = new Set(row.comparison?.codes ?? row.similarCodes);
  const gap = (other: BuySummary) => Math.abs(other.offer.price - row.offer.price);
  const byPrice = (a: BuySummary, b: BuySummary) =>
    gap(a) - gap(b) ||
    Number(b.parcel.part === row.parcel.part) - Number(a.parcel.part === row.parcel.part) ||
    a.parcel.code.localeCompare(b.parcel.code);
  if (!codes.size) {
    const picks = rows
      .filter(
        (other) =>
          other.parcel.code !== row.parcel.code &&
          Boolean(other.offer.house) === Boolean(row.offer.house) &&
          gap(other) * 100 <= row.offer.price * 15
      )
      .sort(byPrice)
      .slice(0, 3);
    return { picks, total: 0, moreExpensive: 0 };
  }

  const peers = rows.filter((other) => codes.has(other.parcel.code));
  const ranked = peers.map((other) => ({ other, score: 0 }));
  // У одинаковых значений одно место. Без полных данных критерий пропускаем для всей группы.
  const rank = (metric: (item: BuySummary) => number | undefined) => {
    const target = metric(row);
    if (target === undefined || peers.some((peer) => metric(peer) === undefined)) {
      return;
    }
    const distances = ranked
      .map((item) => ({ item, diff: Math.abs(metric(item.other)! - target) }))
      .sort((a, b) => a.diff - b.diff);
    let place = 0;
    distances.forEach(({ item, diff }, index) => {
      if (diff !== distances[index - 1]?.diff) {
        place = index;
      }
      item.score += place;
    });
  };
  rank((item) => item.parcel.areaM2);
  rank((item) => item.scheme.neighborCount);
  rank((item) => item.checkpoints.open?.meters);
  rank((item) =>
    surface(item) === undefined || surface(row) === undefined
      ? undefined
      : Number(surface(item) !== surface(row))
  );
  const picks = ranked
    .sort((a, b) => a.score - b.score || byPrice(a.other, b.other))
    .slice(0, 3)
    .map(({ other }) => other);
  const moreExpensive = peers.filter(
    (peer) => peer.offer.price * row.parcel.areaM2! > row.offer.price * peer.parcel.areaM2!
  ).length;
  return { picks, total: peers.length, moreExpensive };
};
