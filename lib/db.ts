import mysql, { type Pool, type ResultSetHeader, type RowDataPacket } from "mysql2/promise";

import { databaseConfig } from "./database-config.mjs";

let pool: Pool | null = null;

function createPool() {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return null;

  return mysql.createPool({
    ...databaseConfig(url),
    waitForConnections: true,
    connectionLimit: 5,
    maxIdle: 5,
    idleTimeout: 60_000,
    enableKeepAlive: true,
    keepAliveInitialDelay: 0,
  });
}

export function getDb() {
  if (!pool) pool = createPool();
  return pool;
}

export function hasDatabaseConfig() {
  return Boolean(process.env.DATABASE_URL?.trim());
}

export async function dbQuery<T extends RowDataPacket[] | ResultSetHeader[]>(sql: string, values: unknown[] = []) {
  const client = getDb();
  if (!client) throw new Error("DATABASE_URL não configurada");
  const [rows] = await client.query<T>(sql, values);
  return rows;
}

export async function withTransaction<T>(work: (connection: mysql.PoolConnection) => Promise<T>) {
  const client = getDb();
  if (!client) throw new Error("DATABASE_URL não configurada");
  const connection = await client.getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
