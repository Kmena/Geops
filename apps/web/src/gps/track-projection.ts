import type { RemotePosition } from './remote.js';
import { GAP_MS, LOW_ACCURACY_M } from './tracking-model.js';

// Visual guards only. SPEC-03 uses 50 m/s in its LAB_ONLY dwell algorithm;
// this does not classify a commercial visit or change stored GPS evidence.
export const MAX_VISUAL_SPEED_M_S = 50;
export const VISUAL_GAP_MS = GAP_MS;
export const VISUAL_LOW_ACCURACY_M = LOW_ACCURACY_M;

export interface TrackProjection {
  ordered: RemotePosition[];
  segments: RemotePosition[][];
  temporalGaps: Array<[RemotePosition, RemotePosition]>;
  start: RemotePosition | null;
  end: RemotePosition | null;
  rejectedCount: number;
  spatialBreaks: number;
  qualityBreaks: number;
  sessionBreaks: number;
}

export function visualFreshness(
  capturedAt: string,
  now = Date.now(),
): 'recent' | 'stale' | 'known' {
  const ageSeconds = (now - Date.parse(capturedAt)) / 1000;
  if (!Number.isFinite(ageSeconds) || ageSeconds < 0) return 'known';
  if (ageSeconds <= 120) return 'recent';
  if (ageSeconds <= 300) return 'stale';
  return 'known';
}

function valid(point: RemotePosition): boolean {
  return (
    Boolean(point.event_id && point.session_id) &&
    Number.isFinite(Date.parse(point.captured_at)) &&
    Number.isFinite(Date.parse(point.received_at)) &&
    Number.isFinite(point.latitude) &&
    Math.abs(point.latitude) <= 90 &&
    Number.isFinite(point.longitude) &&
    Math.abs(point.longitude) <= 180 &&
    Number.isFinite(point.accuracy_m) &&
    point.accuracy_m >= 0
  );
}

function distanceMeters(a: RemotePosition, b: RemotePosition): number {
  const toRadians = Math.PI / 180;
  const latitude = (b.latitude - a.latitude) * toRadians;
  const longitude = (b.longitude - a.longitude) * toRadians;
  const arc =
    Math.sin(latitude / 2) ** 2 +
    Math.cos(a.latitude * toRadians) *
      Math.cos(b.latitude * toRadians) *
      Math.sin(longitude / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(arc)));
}

export function projectTrack(source: RemotePosition[]): TrackProjection {
  const byId = new Map<string, RemotePosition>();
  let rejectedCount = 0;
  for (const point of source) {
    if (!valid(point)) {
      rejectedCount += 1;
      continue;
    }
    byId.set(point.event_id, point);
  }
  const ordered = [...byId.values()].sort(
    (a, b) =>
      Date.parse(a.captured_at) - Date.parse(b.captured_at) || a.event_id.localeCompare(b.event_id),
  );
  const segments: RemotePosition[][] = [];
  const temporalGaps: Array<[RemotePosition, RemotePosition]> = [];
  let previous: RemotePosition | null = null;
  let spatialBreaks = 0;
  let qualityBreaks = 0;
  let sessionBreaks = 0;
  for (const point of ordered) {
    if (point.accuracy_m >= VISUAL_LOW_ACCURACY_M) {
      qualityBreaks += 1;
      previous = null;
      continue;
    }
    if (!previous) {
      segments.push([point]);
      previous = point;
      continue;
    }
    if (point.visual_break_before) {
      if (point.visual_break_reason === 'TEMPORAL') temporalGaps.push([previous, point]);
      if (point.visual_break_reason === 'SPATIAL') spatialBreaks += 1;
      if (point.visual_break_reason === 'SESSION') sessionBreaks += 1;
      segments.push([point]);
      previous = point;
      continue;
    }
    if (point.visual_simplified_continuity) {
      segments.at(-1)?.push(point);
      previous = point;
      continue;
    }
    const elapsedMs = Date.parse(point.captured_at) - Date.parse(previous.captured_at);
    if (point.session_id !== previous.session_id) {
      sessionBreaks += 1;
      segments.push([point]);
    } else if (
      elapsedMs <= 0 ||
      distanceMeters(previous, point) / (elapsedMs / 1000) > MAX_VISUAL_SPEED_M_S
    ) {
      spatialBreaks += 1;
      segments.push([point]);
    } else if (elapsedMs > VISUAL_GAP_MS) {
      temporalGaps.push([previous, point]);
      segments.push([point]);
    } else {
      segments.at(-1)?.push(point);
    }
    previous = point;
  }
  return {
    ordered,
    segments,
    temporalGaps,
    start: ordered[0] ?? null,
    end: ordered.at(-1) ?? null,
    rejectedCount,
    spatialBreaks,
    qualityBreaks,
    sessionBreaks,
  };
}
