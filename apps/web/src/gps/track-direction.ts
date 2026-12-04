export interface ScreenPoint {
  x: number;
  y: number;
}

export interface DirectionArrow extends ScreenPoint {
  angle: number;
}

export function directionArrowPoints(
  segments: ScreenPoint[][],
  spacing = 110,
  limit = 400,
): DirectionArrow[] {
  const arrows: DirectionArrow[] = [];
  if (spacing <= 0 || limit <= 0) return arrows;
  for (const segment of segments) {
    let remaining = spacing / 2;
    for (let index = 1; index < segment.length; index += 1) {
      const start = segment[index - 1];
      const end = segment[index];
      if (!start || !end) continue;
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const length = Math.hypot(dx, dy);
      if (length < 1) continue;
      while (remaining <= length && arrows.length < limit) {
        const fraction = remaining / length;
        arrows.push({
          x: start.x + dx * fraction,
          y: start.y + dy * fraction,
          angle: (Math.atan2(dy, dx) * 180) / Math.PI,
        });
        remaining += spacing;
      }
      remaining -= length;
    }
    if (arrows.length >= limit) break;
  }
  return arrows;
}
