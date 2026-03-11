import { InMemoryTokenStore } from "./tokenStore.js";
import { MySqlTokenStore } from "./mysqlTokenStore.js";

export async function createTokenStore(config) {
  const ttlHours = config.tokens?.ttl_hours ?? 3;
  const cleanupMinutes = config.tokens?.cleanup_interval_minutes ?? 10;
  const mysqlUrl = config.database?.mysql_url?.trim();
  const requireMysql = Boolean(config.database?.require_mysql);

  if (mysqlUrl) {
    try {
      const store = await MySqlTokenStore.create(mysqlUrl, ttlHours);
      return { store, storageType: "mysql" };
    } catch (err) {
      if (requireMysql) {
        throw err;
      }
      const message = err instanceof Error ? err.message : String(err);
      console.warn(
        `[cm-api-node] MySQL unavailable, fallback to memory token store: ${message}`,
      );
    }
  }

  return {
    store: new InMemoryTokenStore(ttlHours, cleanupMinutes),
    storageType: "memory",
  };
}
