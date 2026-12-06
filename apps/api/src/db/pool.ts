import { Pool } from 'pg';

export function createPool(
  connectionString: string,
  options: { max?: number; query_timeout?: number; statement_timeout?: number } = {},
): Pool {
  const pool = new Pool({
    connectionString,
    connectionTimeoutMillis: 2000,
    query_timeout: 2000,
    max: 5,
    ...options,
  });
  pool.on('error', () => {
    process.stderr.write('GEOPS database connection interrupted\n');
  });
  return pool;
}

export function createApiPool(connectionString: string, max = 5): Pool {
  // PostgreSQL cancels active work before the driver's fallback read timeout.
  // The checkout deadline and connection budget are independent of this setting.
  return createPool(connectionString, { max, statement_timeout: 2000, query_timeout: 5000 });
}
