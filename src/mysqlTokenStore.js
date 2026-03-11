import crypto from "node:crypto";
import mysql from "mysql2/promise";

const CREATE_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS steam_tokens (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  token VARCHAR(64) NOT NULL UNIQUE,
  steam_id VARCHAR(64) NOT NULL,
  display_name VARCHAR(64) NOT NULL,
  ip VARCHAR(64) NULL,
  cid VARCHAR(64) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMP NOT NULL,
  used_at DATETIME NULL,
  INDEX idx_token (token),
  INDEX idx_expires_at (expires_at),
  INDEX idx_steam_id (steam_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
`;

export class MySqlTokenStore {
  constructor(pool, ttlHours) {
    this.pool = pool;
    this.ttlHours = ttlHours;
  }

  static async create(mysqlUrl, ttlHours) {
    const pool = mysql.createPool({
      uri: mysqlUrl,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
    });

    await pool.query(CREATE_TABLE_SQL);
    return new MySqlTokenStore(pool, ttlHours);
  }

  async createToken({ steamId, displayName, ip, cid }) {
    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + this.ttlHours * 60 * 60 * 1000);

    await this.pool.execute(
      `
      INSERT INTO steam_tokens (token, steam_id, display_name, ip, cid, expires_at)
      VALUES (?, ?, ?, ?, ?, ?)
      `,
      [token, steamId, displayName, ip ?? null, cid ?? null, expiresAt],
    );

    return token;
  }

  async close() {
    await this.pool.end();
  }
}
