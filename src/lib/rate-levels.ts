export interface RateLevel {
  percent: number;
  orders: number;
  current: boolean;
}

/**
 * What each whole percentage means in orders, and the level nearest to the actual rate:
 * 4.28% is nearest to 4%, 11.79% is nearest to 12%.
 */
export function rateLevels(delivered: number, rate: number, from: number, to: number) {
  const levels: RateLevel[] = [];
  for (let percent = from; percent <= to; percent++) {
    levels.push({
      percent,
      orders: Math.round((delivered * percent) / 100),
      current: delivered > 0 && Math.round(rate) === percent,
    });
  }
  const position: "none" | "below" | "inside" | "above" =
    delivered <= 0 ? "none" : Math.round(rate) < from ? "below" : Math.round(rate) > to ? "above" : "inside";
  return { levels, position };
}
