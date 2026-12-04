// Explicit laboratory worker. Never started by the operational API process.
import { createPool } from './db/pool.js';
import { checkReadiness } from './db/migration-manager.js';
import { CommercialExtraWorker } from './commercial-extra-worker.js';

function temporaryDatabaseError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = 'code' in error ? error.code : undefined;
  return (
    (typeof code === 'string' &&
      /^(08[0-9A-Z]{3}|57P0[123]|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EPIPE)$/.test(code)) ||
    /^(Connection terminated|Query read timeout|timeout exceeded when trying to connect|Client has encountered a connection error)/i.test(
      error.message,
    )
  );
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (
    !url ||
    process.env.GEOPS_DATA_MODE !== 'synthetic' ||
    process.env.GEOPS_COMMERCIAL_AUTO_EVALUATION !== 'lab' ||
    !/^geops_verify_[0-9]+$/.test(new URL(url).pathname.slice(1)) ||
    !['localhost', '127.0.0.1'].includes(new URL(url).hostname)
  )
    throw new Error('Commercial worker requires an explicit disposable laboratory');
  const pool = createPool(url, { max: 2, query_timeout: 15_000 });
  try {
    if (!(await checkReadiness(pool))) throw new Error('Commercial worker schema not ready');
    const debounce = Number(process.env.GEOPS_COMMERCIAL_DEBOUNCE_S ?? '60');
    const scanLimit = Number(process.env.GEOPS_COMMERCIAL_SCAN_LIMIT ?? '100');
    const jobLimit = Number(process.env.GEOPS_COMMERCIAL_JOB_LIMIT ?? '1');
    const worker = new CommercialExtraWorker(pool, undefined, debounce);
    let stopping = false;
    process.once('SIGINT', () => {
      stopping = true;
    });
    process.once('SIGTERM', () => {
      stopping = true;
    });
    do {
      try {
        const result = await worker.tick({ scanLimit, jobLimit });
        process.stdout.write(`GEOPS commercial lab worker ${JSON.stringify(result)}\n`);
        if (process.argv.includes('--once')) break;
      } catch (error) {
        if (process.argv.includes('--once') || !temporaryDatabaseError(error)) throw error;
        process.stderr.write('GEOPS commercial lab worker waiting for PostgreSQL\n');
      }
      await new Promise((resolve) => setTimeout(resolve, 5000));
    } while (!stopping);
  } finally {
    await pool.end();
  }
}

main().catch(() => {
  process.stderr.write('GEOPS commercial lab worker failed; details withheld\n');
  process.exitCode = 1;
});
