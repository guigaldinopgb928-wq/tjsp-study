import "./load-env.mjs";
import { databaseConfig } from "../lib/database-config.mjs";
import { join } from "node:path";
import mysql from "mysql2/promise";
import { readMigrations, runMigrations } from "./internal-migrations.mjs";

const connection = await mysql.createConnection(databaseConfig());
try {
  await runMigrations(connection, await readMigrations(join(process.cwd(), "database/migrations")));
  console.log("internal database migrations complete");
} finally {
  await connection.end();
}
