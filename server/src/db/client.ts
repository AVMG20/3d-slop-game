import 'dotenv/config';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema.js';

const url = process.env.DATABASE_URL ?? 'postgres://voidborn:voidborn@localhost:5433/voidborn';

const client = postgres(url, { max: 5, connect_timeout: 10 });

export const db = drizzle(client, { schema });
export { schema };
