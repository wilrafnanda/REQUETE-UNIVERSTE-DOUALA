import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    const connectionString =
      process.env['DATABASE_URL_POOLED'] || process.env['DATABASE_URL'];

    if (connectionString) {
      const explicitDisableSsl = process.env['SQL_SSL'] === 'false';
      const requiresSsl =
        !explicitDisableSsl &&
        (process.env['SQL_SSL'] === 'true' ||
          connectionString.includes('sslmode=require') ||
          connectionString.includes('sslmode=verify-full') ||
          connectionString.includes('neon.tech'));

      // Strip sslmode query param when passing explicit ssl config to avoid pg v8 sslmode warnings
      const normalizedUrl = new URL(connectionString);
      if (requiresSsl) {
        normalizedUrl.searchParams.delete('sslmode');
      }

      global._postgresPool = new Pool({
        connectionString: normalizedUrl.toString(),
        ssl: requiresSsl ? { rejectUnauthorized: false } : undefined,
        max: 10,
        connectionTimeoutMillis: 15000,
      });
    } else {
      const useSsl = process.env['SQL_SSL'] === 'true';
      const port = process.env['SQL_PORT']
        ? Number(process.env['SQL_PORT'])
        : undefined;

      global._postgresPool = new Pool({
        host: process.env['SQL_HOST'],
        port,
        user: process.env['SQL_USER'],
        password: process.env['SQL_PASSWORD'],
        database: process.env['SQL_DB_NAME'],
        ssl: useSsl ? { rejectUnauthorized: false } : undefined,
        max: 10,
        connectionTimeoutMillis: 15000,
      });
    }

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });
export { pool };
