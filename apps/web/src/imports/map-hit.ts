export type MapHit = { x: number; y: number; radius: number };

export function closestMapHit(click: { x: number; y: number }, hits: MapHit[]): number | null {
  let closest: number | null = null;
  let closestDistance = Infinity;
  for (let index = 0; index < hits.length; index++) {
    const hit = hits[index];
    if (!hit) continue;
    const distance = (click.x - hit.x) ** 2 + (click.y - hit.y) ** 2;
    if (distance <= hit.radius ** 2 && distance < closestDistance) {
      closest = index;
      closestDistance = distance;
    }
  }
  return closest;
}
