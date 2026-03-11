export async function validateSteamTicket({ webApiKey, appId, ticket, expectedSteamId }) {
  const url = new URL("https://api.steampowered.com/ISteamUserAuth/AuthenticateUserTicket/v1/");
  url.searchParams.set("key", webApiKey);
  url.searchParams.set("appid", String(appId));
  url.searchParams.set("ticket", ticket);

  const response = await fetch(url, { method: "GET" });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Steam API returned error ${response.status}: ${body}`);
  }

  const payload = await response.json();
  const inner = payload?.response;

  if (inner?.error) {
    const code = inner.error.errorcode;
    const description = inner.error.errordesc;
    throw new Error(`Steam ticket validation failed (${code}): ${description}`);
  }

  const params = inner?.params;
  if (!params) {
    throw new Error("Steam API returned no params");
  }

  if (params.result !== "OK") {
    throw new Error(`Steam ticket validation failed: ${params.result}`);
  }

  if (params.steamid !== expectedSteamId) {
    throw new Error(`Steam ID mismatch: expected ${expectedSteamId}, got ${params.steamid}`);
  }

  if (params.vacbanned) {
    throw new Error("User is VAC banned");
  }

  if (params.publisherbanned) {
    throw new Error("User is publisher banned");
  }
}
