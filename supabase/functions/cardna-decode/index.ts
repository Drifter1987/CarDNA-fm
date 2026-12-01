/* CarDNA — the decode cache's only writer (decision D-17, Turn 57).
 *
 * Why this exists: `public.decode_cache` is read by everyone (the report page is public) and, before
 * this function, it was written by the browser. The only rule on that write was "the VIN is 17
 * characters", so any signed-in account could put an arbitrary payload behind any valid VIN and have
 * it shown to visitors. Here the answer comes from NHTSA itself and is written with the service key,
 * which never reaches a page — so what lands in the cache is a real filed record or nothing.
 *
 * What it does, in order:
 *   1. OPTIONS — answers the browser's pre-flight.
 *   2. Checks the caller is a real signed-in account: the access token is resolved against
 *      `/auth/v1/user`, so an anon key alone is refused.
 *   3. Reads the VIN's filed record from NHTSA vPIC, with an 8 s timeout.
 *   4. Writes it to `public.decode_cache` (upsert on `vin`) with the service key — but only when the
 *      answer actually carries a filed field, so a VIN NHTSA fixes later is never frozen as empty.
 *   5. Returns the vPIC payload unchanged, so the page renders it exactly as it would a direct read.
 *
 * It needs no secret in the repository: `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are set by
 * the platform for every edge function.
 *
 * Deploy it once (Dashboard -> Edge Functions -> Deploy a new function -> paste this file, name
 * `cardna-decode`, verify JWT on), or with the CLI: `supabase functions deploy cardna-decode`.
 * Then run `docs/supabase-cache-lock.sql`, which takes the write permission away from the browser.
 * Until both are done nothing breaks: the decoder reads the cache as before, and a cache miss goes
 * straight to NHTSA from the page and files nothing.
 */

const VIN_RE = /^[A-HJ-NPR-Z0-9]{17}$/;
const VPIC = "https://vpic.nhtsa.dot.gov/api/vehicles/decodevin/";
const TIMEOUT_MS = 8000;

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
};

function reply(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function need(name: string): string {
  const value = Deno.env.get(name);
  if (!value) {
    throw new Error("Missing " + name);
  }
  return value;
}

/* A real account, or nothing. `verify_jwt` already refuses an unsigned call, but the anon key is
   itself a JWT — so the token is resolved against the auth server, and only a user id counts. */
async function callerId(token: string, base: string, serviceKey: string): Promise<string> {
  let response: Response;
  try {
    response = await fetch(base + "/auth/v1/user", {
      headers: { Authorization: "Bearer " + token, apikey: serviceKey },
    });
  } catch (error) {
    return "";
  }
  if (!response.ok) {
    return "";
  }
  let user: { id?: string } | null = null;
  try {
    user = await response.json();
  } catch (error) {
    return "";
  }
  return user && typeof user.id === "string" ? user.id : "";
}

/* Does this answer carry anything worth keeping? vPIC files one row per variable; a row with an
   empty value, a "0" or "Not Applicable" is not a filed field. An answer with none of them is not
   cached — an empty record would hide a VIN that NHTSA later fills in. */
function hasFiledField(payload: unknown): boolean {
  const results = (payload as { Results?: unknown })?.Results;
  if (!Array.isArray(results)) {
    return false;
  }
  return results.some((item) => {
    const value = (item as { Value?: unknown })?.Value;
    if (value === null || value === undefined) {
      return false;
    }
    const text = String(value).trim();
    return Boolean(text) && text !== "0" && !/^not applicable$/i.test(text);
  });
}

async function fetchVpic(vin: string): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(VPIC + encodeURIComponent(vin) + "?format=json", {
      signal: controller.signal,
    });
    if (!response.ok) {
      return null;
    }
    return await response.json();
  } catch (error) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS });
  }
  if (request.method !== "POST") {
    return reply({ ok: false, error: "Use POST." }, 405);
  }

  let body: { vin?: unknown } | null = null;
  try {
    body = await request.json();
  } catch (error) {
    return reply({ ok: false, error: "Send JSON: {\"vin\":\"…\"}." }, 400);
  }

  const vin = String((body && body.vin) || "").replace(/\s+/g, "").toUpperCase();
  if (!VIN_RE.test(vin)) {
    return reply({ ok: false, error: "A VIN is 17 characters and never contains I, O or Q." }, 400);
  }

  let base = "";
  let serviceKey = "";
  try {
    base = need("SUPABASE_URL").replace(/\/+$/, "");
    serviceKey = need("SUPABASE_SERVICE_ROLE_KEY");
  } catch (error) {
    console.error("[cardna-decode] the environment is missing a value", error);
    return reply({ ok: false, error: "The function is not configured." }, 500);
  }

  const header = request.headers.get("Authorization") || "";
  const token = header.replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    return reply({ ok: false, error: "Sign in to file a report." }, 401);
  }
  const uid = await callerId(token, base, serviceKey);
  if (!uid) {
    return reply({ ok: false, error: "Sign in to file a report." }, 401);
  }

  const payload = await fetchVpic(vin);
  if (!payload) {
    return reply({ ok: false, error: "NHTSA did not answer for this VIN." }, 502);
  }

  const filed = hasFiledField(payload);
  if (!filed) {
    return reply({ ok: true, vin: vin, payload: payload, filed: false, cached: false }, 200);
  }

  let written = false;
  try {
    const write = await fetch(base + "/rest/v1/decode_cache?on_conflict=vin", {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: "Bearer " + serviceKey,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify([{ vin: vin, payload: payload, source: "vpic" }]),
    });
    written = write.ok;
    if (!write.ok) {
      console.error("[cardna-decode] the cache refused the write", write.status, await write.text());
    }
  } catch (error) {
    console.error("[cardna-decode] the cache write failed", error);
  }

  /* The payload is returned either way, so the page renders the same fields whether or not the
     write landed. The write is an optimisation for the next visitor, never the answer itself. */
  return reply({ ok: true, vin: vin, payload: payload, filed: true, cached: written }, 200);
});
