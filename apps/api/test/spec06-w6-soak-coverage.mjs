// The harness polls the worker every five seconds. A gap this large exceeds
// an entire 65-second GPS cycle and prevents verifying continuous load.
const MAX_UNOBSERVED_SECONDS = 90;

export function assessSoakCoverage(targetSeconds, wallSeconds, samples) {
  let previousStart = 0;
  let continuousThrough = 0;
  let largestGap = 0;
  let interrupted = false;
  for (const { elapsed_s: current } of samples) {
    if (!Number.isFinite(current) || current < previousStart || current > wallSeconds) {
      interrupted = true;
      break;
    }
    const gap = current - previousStart;
    largestGap = Math.max(largestGap, gap);
    if (gap > MAX_UNOBSERVED_SECONDS) interrupted = true;
    if (!interrupted) continuousThrough = current;
    previousStart = current;
  }
  largestGap = Math.max(largestGap, wallSeconds - previousStart);
  interrupted ||= largestGap > MAX_UNOBSERVED_SECONDS;
  return {
    target_s: targetSeconds,
    wall_s: wallSeconds,
    last_observed_s: previousStart,
    continuously_observed_through_s: continuousThrough,
    largest_telemetry_gap_s: largestGap,
    allowed_gap_s: MAX_UNOBSERVED_SECONDS,
    interrupted,
    complete:
      targetSeconds > 0 &&
      !interrupted &&
      wallSeconds >= targetSeconds &&
      continuousThrough >= targetSeconds - MAX_UNOBSERVED_SECONDS,
  };
}
