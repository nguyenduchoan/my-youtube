import "server-only";

import { Pool, type PoolClient } from "pg";

import { getServerConfig } from "@/server/config";
import { logger } from "@/server/logger";

let pool: Pool | undefined;

function getPool(): Pool {
  if (pool) {
    return pool;
  }

  const config = getServerConfig();

  pool = new Pool({
    connectionString: config.DATABASE_URL,
    max: config.DATABASE_POOL_MAX,
    connectionTimeoutMillis: config.DATABASE_CONNECTION_TIMEOUT_MS,
    idleTimeoutMillis: config.DATABASE_IDLE_TIMEOUT_MS,
    query_timeout: config.DATABASE_QUERY_TIMEOUT_MS,
    statement_timeout: config.DATABASE_QUERY_TIMEOUT_MS,
  });

  return pool;
}

export async function withDatabaseExecutor<T>(
  work: (executor: Pick<Pool, "query">) => Promise<T>,
): Promise<T> {
  return work(getPool());
}

export async function withDatabaseTransaction<T>(
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await getPool().connect();

  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      logger.error("database.transaction.rollback_failed", {
        error: rollbackError,
      });
    }

    throw error;
  } finally {
    client.release();
  }
}

export async function checkDatabaseReadiness(): Promise<void> {
  await getPool().query("SELECT 1");
}

export async function closeDatabasePool(): Promise<void> {
  if (!pool) {
    return;
  }

  const currentPool = pool;
  pool = undefined;
  await currentPool.end();
}
