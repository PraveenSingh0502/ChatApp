import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';

export function createPostgresPool(databaseUrl: string): Pool {
  return new Pool({
    connectionString: databaseUrl,
  });
}

export async function initializePostgresSchema(pool: Pool): Promise<void> {
  const schemaPath = path.resolve(__dirname, 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');
  await pool.query(schemaSql);
}
