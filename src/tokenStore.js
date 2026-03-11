import crypto from "node:crypto";

export class InMemoryTokenStore {
  constructor(ttlHours, cleanupIntervalMinutes) {
    this.ttlMs = ttlHours * 60 * 60 * 1000;
    this.tokens = new Map();

    const cleanupMs = cleanupIntervalMinutes * 60 * 1000;
    this.cleanupTimer = setInterval(() => this.cleanupExpired(), cleanupMs);
    this.cleanupTimer.unref();
  }

  async createToken({ steamId, displayName, ip, cid }) {
    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = Date.now() + this.ttlMs;

    this.tokens.set(token, {
      steamId,
      displayName,
      ip: ip ?? null,
      cid: cid ?? null,
      expiresAt,
      createdAt: Date.now(),
    });

    return token;
  }

  cleanupExpired() {
    const now = Date.now();
    for (const [token, value] of this.tokens.entries()) {
      if (value.expiresAt <= now) {
        this.tokens.delete(token);
      }
    }
  }

  async close() {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
    }
  }
}
