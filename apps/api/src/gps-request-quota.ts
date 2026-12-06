import { ApiError } from './errors.js';

export const gpsQuotaConflict = `ON CONFLICT (device_id,kind,minute_bucket)
  DO UPDATE SET request_count=gps_event_request_quota.request_count+1
  WHERE gps_event_request_quota.request_count<6 RETURNING request_count`;

export function gpsQuotaWindow(at: Date): { bucket: Date; retryAfter: number } {
  const start = Math.floor(at.getTime() / 60_000) * 60_000;
  return {
    bucket: new Date(start),
    retryAfter: Math.max(1, Math.ceil((start + 60_000 - at.getTime()) / 1000)),
  };
}

export class GpsRateLimited extends ApiError {
  constructor(readonly retryAfter: number) {
    super(429, 'rate_limited', 'Try again later', true);
  }
}
