import { createHash } from 'node:crypto';

const samples = 10_000;
const installation = '77777777-7777-4777-8777-777777777777';
const ids = Array.from({ length: samples }, (_, i) => {
  const hex = createHash('sha256').update(`device-${i}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
});
const scores = [30, 60, 120].map((windowS) => {
  const buckets = Array(windowS + 1).fill(0);
  for (const device of ids) {
    const digest = createHash('sha256').update(`geops-sync-v1:${device}:${installation}`).digest();
    const offset = Number((digest.readBigUInt64BE(0) >> 1n) % BigInt(windowS * 1000 + 1));
    buckets[Math.floor(offset / 1000)]++;
  }
  const peak = Math.max(...buckets);
  const p95 = [...buckets].sort((a, b) => a - b)[Math.ceil(buckets.length * 0.95) - 1];
  return {
    window_s: windowS,
    samples,
    peak_per_second: peak,
    p95_per_second: p95,
    max_extra_delay_s: windowS,
  };
});
console.log(
  JSON.stringify({ synchronized_peak_per_second: samples, scores, selected_window_s: 60 }, null, 2),
);
