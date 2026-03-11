import net from "node:net";

const RESPONSE_HEADER = 0x0083;
const TYPE_STRING = 0x06;
const TYPE_NUMBER = 0x2a;

function splitHostPort(host) {
  const [hostname, portString] = host.split(":");
  const port = Number.parseInt(portString, 10);

  if (!hostname || Number.isNaN(port)) {
    throw new Error(`Invalid server host format: ${host}`);
  }

  return { hostname, port };
}

function buildTopicPacket(topic) {
  const topicBuffer = Buffer.from(topic, "utf8");

  // Matches rust http2byond framing: 00 83 + size + 00 00 00 00 00 + topic + 00
  const packet = Buffer.alloc(2 + 2 + 4 + 1 + topicBuffer.length + 1);
  let offset = 0;
  packet.writeUInt16BE(0x0083, offset);
  offset += 2;
  packet.writeUInt16BE(topicBuffer.length + 6, offset);
  offset += 2;
  packet.writeUInt32BE(0, offset);
  offset += 4;
  packet.writeUInt8(0, offset);
  offset += 1;
  topicBuffer.copy(packet, offset);
  offset += topicBuffer.length;
  packet.writeUInt8(0, offset);

  return packet;
}

function parseTopicResponse(buffer) {
  if (buffer.length < 5) {
    return null;
  }

  const header = buffer.readUInt16BE(0);
  if (header !== RESPONSE_HEADER) {
    return null;
  }

  let size = buffer.readUInt16BE(2) - 1;
  const dataType = buffer.readUInt8(4);

  if (dataType === TYPE_NUMBER) {
    if (buffer.length < 9) {
      return null;
    }
    return buffer.readFloatLE(5);
  }

  if (dataType === TYPE_STRING) {
    const start = 5;
    const end = Math.min(buffer.length, start + size);
    return buffer.subarray(start, end).toString("utf8").replace(/\0+$/g, "");
  }

  return null;
}

function normalizeServerData(candidate) {
  if (!candidate || typeof candidate !== "object") {
    return null;
  }

  const toNumber = (v, fallback = 0) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  };

  return {
    round_id: toNumber(candidate.round_id),
    mode: String(candidate.mode ?? ""),
    map_name: String(candidate.map_name ?? ""),
    round_duration: toNumber(candidate.round_duration),
    gamestate: toNumber(candidate.gamestate),
    players: toNumber(candidate.players),
  };
}

function readByondStatus(rawResponse) {
  if (typeof rawResponse !== "string" || !rawResponse.trim()) {
    return null;
  }

  let parsed;
  try {
    parsed = JSON.parse(rawResponse);
  } catch {
    return null;
  }

  if (parsed && typeof parsed === "object" && parsed.data && typeof parsed.data === "object") {
    return normalizeServerData(parsed.data);
  }

  return normalizeServerData(parsed);
}

export async function queryServer(server, timeoutMs) {
  const { hostname, port } = splitHostPort(server.host);
  const topic = `?status&format=json&key=${server.auth}`;
  const packet = buildTopicPacket(topic);

  const responsePayload = await new Promise((resolve, reject) => {
    const socket = new net.Socket();
    const chunks = [];
    let settled = false;

    const finish = (err, value) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (err) {
        reject(err);
      } else {
        resolve(value);
      }
    };

    socket.setTimeout(timeoutMs);

    socket.on("error", (err) => finish(err));
    socket.on("timeout", () => finish(new Error("BYOND query timeout")));

    socket.on("data", (chunk) => chunks.push(chunk));

    socket.on("close", () => {
      if (!settled) {
        const buffer = chunks.length > 0 ? Buffer.concat(chunks) : Buffer.alloc(0);
        finish(null, parseTopicResponse(buffer));
      }
    });

    socket.connect(port, hostname, () => {
      socket.write(packet);
    });
  });

  const data = readByondStatus(responsePayload);
  if (!data) {
    return {
      status: "unavailable",
      data: null,
    };
  }

  return {
    status: "available",
    data,
  };
}
