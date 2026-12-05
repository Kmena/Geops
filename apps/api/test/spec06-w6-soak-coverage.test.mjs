import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { assessSoakCoverage } from './spec06-w6-soak-coverage.mjs';

test('a full observed two-hour run satisfies the duration', () => {
  const samples = Array.from({ length: 1440 }, (_, index) => ({ elapsed_s: 5 * (index + 1) }));
  assert.equal(assessSoakCoverage(7200, 7201, samples).complete, true);
});

test('a monitoring gap inside a run breaks continuity', () => {
  const samples = [{ elapsed_s: 5 }, { elapsed_s: 10 }, { elapsed_s: 600 }, { elapsed_s: 605 }];
  const result = assessSoakCoverage(600, 610, samples);
  assert.equal(result.complete, false);
  assert.equal(result.largest_telemetry_gap_s, 590);
});

test('the recorded host interruption does not count toward active soak time', async () => {
  const archive = new URL('../../../output/spec06-w6/soak-interrupted.json', import.meta.url);
  const trace = JSON.parse(await readFile(archive, 'utf8'));
  assert.equal(trace.soak_finished, true, 'the original runner erroneously marked completion');
  const coverage = assessSoakCoverage(
    trace.soak_target_s,
    trace.soak_elapsed_s,
    trace.soak_telemetry,
  );
  assert.equal(coverage.complete, false);
  assert.equal(coverage.interrupted, true);
  assert.ok(coverage.last_observed_s > 3600);
  assert.ok(coverage.last_observed_s < 7200);
});
