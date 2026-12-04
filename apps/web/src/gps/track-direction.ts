export interface ScreenPoint {
  x: number;
  y: number;
}

export interface DirectionArrow extends ScreenPoint {
  angle: number;
}

export function directionArrowPoints(
  segments: Iterable<Iterable<ScreenPoint>>,
  spacing = 110,
  limit = 400,
): DirectionArrow[] {
  const arrows: DirectionArrow[] = [];
  if (spacing <= 0 || limit <= 0) return arrows;
  for (const segment of segments) {
    let remaining = spacing / 2;
    let start: ScreenPoint | undefined;
    for (const end of segment) {
      if (!start) {
        start = end;
        continue;
      }
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const length = Math.hypot(dx, dy);
      if (length < 1) {
        start = end;
        continue;
      }
      while (remaining <= length) {
        const fraction = remaining / length;
        arrows.push({
          x: start.x + dx * fraction,
          y: start.y + dy * fraction,
          angle: (Math.atan2(dy, dx) * 180) / Math.PI,
        });
        if (arrows.length >= limit) return arrows;
        remaining += spacing;
      }
      remaining -= length;
      start = end;
    }
  }
  return arrows;
}
