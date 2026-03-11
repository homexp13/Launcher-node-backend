import fs from "node:fs";
import path from "node:path";

const CONFIG_FILE = process.env.CM_API_CONFIG_PATH || "config.json";

function loadConfigFile() {
  const absolutePath = path.resolve(process.cwd(), CONFIG_FILE);
  if (!fs.existsSync(absolutePath)) {
    throw new Error(`Config file not found: ${absolutePath}`);
  }

  const raw = fs.readFileSync(absolutePath, "utf-8");
  const sanitized = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
  const parsed = JSON.parse(sanitized);

  if (!parsed?.host?.base_url) {
    throw new Error("config.host.base_url is required");
  }
  if (!parsed?.steam?.web_api_key) {
    throw new Error("config.steam.web_api_key is required");
  }

  return parsed;
}

export const config = loadConfigFile();
