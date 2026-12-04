// Explicit laboratory worker. Never started by the operational API process.
import { createPool } from './db/pool.js';
import { checkReadiness } from './db/migration-manager.js';
import { CommercialExtraWorker } from './commercial-extra-worker.js';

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
  const pool = createPool(url);
  try {
    if (!(await checkReadiness(pool))) throw new Error('Commercial worker schema not ready');
    const debounce = Number(process.env.GEOPS_COMMERCIAL_DEBOUNCE_S ?? '60');
    const worker = new CommercialExtraWorker(pool, undefined, debounce);
    let stopping = false;
    process.once('SIGINT', () => {
      stopping = true;
    });
    process.once('SIGTERM', () => {
      stopping = true;
    });
    do {
      const result = await worker.tick();
      process.stdout.write(`GEOPS commercial lab worker ${JSON.stringify(result)}\n`);
      if (process.argv.includes('--once')) break;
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
