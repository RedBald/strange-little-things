const previewOrigin = "https://gallery-v1.strange-little-things.pages.dev";
const productionOrigin = "https://strangelittlethings.com";
const photoLimit = 1_400_000;
const photoPattern = /^lisa-[a-f0-9-]{36}$/;
const originalPattern = /^[a-z0-9][a-z0-9-]{0,119}$/;

function reply(status, body, extraHeaders) {
  const headers = {
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow, noarchive",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    ...extraHeaders,
  };
  if (body !== undefined) headers["Content-Type"] = "application/json; charset=utf-8";
  return new Response(body === undefined ? null : JSON.stringify(body), { status, headers });
}

let cachedKeys;
let cacheExpires = 0;

function decodeSegment(segment) {
  return Uint8Array.from(atob(segment.replaceAll("-", "+").replaceAll("_", "/")), char => char.charCodeAt(0));
}

async function accessKeys(issuer, kid) {
  if (!cachedKeys || Date.now() >= cacheExpires) {
    const response = await fetch(issuer + "/cdn-cgi/access/certs");
    if (!response.ok) return undefined;
    const payload = await response.json();
    if (!Array.isArray(payload.keys)) return undefined;
    cachedKeys = payload.keys;
    const maxAge = /(?:^|,\s*)max-age=(\d+)/i.exec(response.headers.get("Cache-Control") ?? "");
    cacheExpires = Date.now() + Math.min(Number(maxAge?.[1] ?? "300"), 3600) * 1000;
  }
  return cachedKeys.find(key => key.kid === kid && key.kty === "RSA");
}

async function verifiedEditorEmail(request, env, now) {
  const assertion = request.headers.get("Cf-Access-Jwt-Assertion");
  const { EDITOR_ACCESS_ISSUER: issuer, EDITOR_ACCESS_AUD: audience } = env;
  const emails = (env.EDITOR_ACCESS_EMAILS ?? env.EDITOR_ACCESS_EMAIL ?? "").split(",")
    .map(email => email.trim().toLowerCase()).filter(Boolean);
  if (!assertion || assertion.length > 8192 || !issuer || !audience || !emails.length) return null;
  const match = /^([\w-]+)\.([\w-]+)\.([\w-]+)$/.exec(assertion);
  if (!match) return null;
  try {
    const decoder = new TextDecoder();
    const header = JSON.parse(decoder.decode(decodeSegment(match[1])));
    const claims = JSON.parse(decoder.decode(decodeSegment(match[2])));
    if (header.alg !== "RS256" || typeof header.kid !== "string") return null;
    if (claims.iss !== issuer || !Array.isArray(claims.aud) || !claims.aud.includes(audience)) return null;
    if (typeof claims.email !== "string") return null;
    const email = claims.email.toLowerCase();
    if (!emails.includes(email)) return null;
    if (typeof claims.exp !== "number" || claims.exp <= now || (claims.nbf !== undefined && (typeof claims.nbf !== "number" || claims.nbf > now))) return null;
    const jwk = await accessKeys(issuer, header.kid);
    if (!jwk) return null;
    const algorithm = {name: "RSASSA-PKCS1-v1_5", hash: "SHA-256"};
    const key = await crypto.subtle.importKey("jwk", jwk, algorithm, false, ["verify"]);
    const verified = await crypto.subtle.verify(
      algorithm, key, decodeSegment(match[3]), new TextEncoder().encode(match[1] + "." + match[2])
    );
    return verified ? email : null;
  } catch {
    return null;
  }
}

async function readLimited(request, limit) {
  if (!request.body || Number(request.headers.get("Content-Length")) > limit) return null;
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

async function publish(request, db, now, id) {
  if (!photoPattern.test(id) || request.headers.get("Content-Type") !== "image/jpeg") return reply(415);
  const bytes = await readLimited(request, photoLimit);
  if (!bytes) return reply(413);
  if (bytes.length < 16 || bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255
      || bytes.at(-2) !== 255 || bytes.at(-1) !== 217) return reply(415);
  await db.prepare("INSERT INTO editor_photos (id, created_at, image) VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING")
    .bind(id, now, bytes.buffer).run();
  return reply(201, {id});
}

async function setSold(env, db, id, request) {
  let sold = 1;
  if (request.headers.get("Content-Type") === "application/json") {
    const bytes = await readLimited(request, 64);
    if (!bytes) return reply(400);
    try {
      const update = JSON.parse(new TextDecoder().decode(bytes));
      if (typeof update?.sold !== "boolean") return reply(400);
      sold = Number(update.sold);
    } catch {
      return reply(400);
    }
  }
  if (photoPattern.test(id)) {
    const result = await db.prepare("UPDATE editor_photos SET sold = ? WHERE id = ?").bind(sold, id).run();
    return reply(result.meta.changes ? 204 : 404);
  }
  const exists = await originalExists(env, id, request);
  if (!exists) return reply(404);
  await db.prepare("INSERT INTO editor_sold (id, sold) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET sold = excluded.sold").bind(id, sold).run();
  return reply(204);
}

async function originalExists(env, id, request) {
  if (!originalPattern.test(id)) return false;
  const response = await env.ASSETS.fetch(new Request(new URL("/collection.json", request.url)));
  if (!response.ok) throw new Error("The original collection could not be read.");
  const { creations } = await response.json();
  return creations.some(item => item.id === id && item.photos.length);
}

async function removePhoto(env, db, id, request, now) {
  if (photoPattern.test(id)) {
    const result = await db.prepare(
      "INSERT INTO editor_hidden (id, removed_at) SELECT id, ? FROM editor_photos WHERE id = ? ON CONFLICT(id) DO NOTHING"
    ).bind(now, id).run();
    if (result.meta.changes) return reply(204);
    const alreadyRemoved = await db.prepare("SELECT 1 AS removed FROM editor_hidden WHERE id = ?").bind(id).first();
    return reply(alreadyRemoved ? 204 : 404);
  }
  if (!await originalExists(env, id, request)) return reply(404);
  await db.prepare("INSERT INTO editor_hidden (id, removed_at) VALUES (?, ?) ON CONFLICT(id) DO NOTHING").bind(id, now).run();
  return reply(204);
}

async function notifyEditorAccess(env) {
  try {
    const result = await env.LISA_ALERTS.fetch("https://gallery-alerts.internal/dispatch", {method: "POST"});
    if (!result.ok) console.error("Gallery access alert was queued for retry.");
  } catch {
    console.error("Gallery access alert was queued for retry.");
  }
}

export async function onRequest(context) {
  const { request, env, params } = context;
  const url = new URL(request.url);
  const db = env.LISA_GALLERY;
  if ((url.origin !== previewOrigin && url.origin !== productionOrigin) || !db) return reply(404);

  const path = params.path ?? [];
  const [route, id] = path;
  if (request.method === "GET" && route === "manifest" && path.length === 1) {
    const [photos, sold, hidden] = await db.batch([
      db.prepare("SELECT id, sold FROM editor_photos WHERE id NOT IN (SELECT id FROM editor_hidden) ORDER BY created_at DESC, id DESC"),
      db.prepare("SELECT id, sold FROM editor_sold"),
      db.prepare("SELECT id FROM editor_hidden WHERE id NOT IN (SELECT id FROM editor_photos)"),
    ]);
    return reply(200, {
      photos: photos.results,
      sold: sold.results.filter(row => row.sold).map(row => row.id),
      unsold: sold.results.filter(row => !row.sold).map(row => row.id),
      hidden: hidden.results.map(row => row.id),
    });
  }
  if (request.method === "GET" && route === "photo" && path.length === 2 && photoPattern.test(id)) {
    const row = await db.prepare(
      "SELECT image FROM editor_photos WHERE id = ? AND id NOT IN (SELECT id FROM editor_hidden)"
    ).bind(id).first();
    if (!row) return reply(404);
    return new Response(new Uint8Array(row.image), {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "no-store",
        "X-Robots-Tag": "noindex, nofollow, noarchive",
        "X-Content-Type-Options": "nosniff",
      }
    });
  }

  const now = Math.floor(Date.now() / 1000);
  if (request.method === "POST" && request.headers.get("Origin") !== url.origin) return reply(403);
  const editorEmail = await verifiedEditorEmail(request, env, now);
  if (!editorEmail) return reply(401);
  if (request.method === "POST" && route === "session" && path.length === 1) {
    await db.prepare("INSERT INTO editor_access_events (accessed_at, actor_email) VALUES (?, ?)")
      .bind(now, editorEmail).run();
    if (env.LISA_ALERTS) context.waitUntil(notifyEditorAccess(env));
    return reply(204);
  }
  if (request.method === "POST" && route === "publish" && path.length === 2) return publish(request, db, now, id);
  if (request.method === "POST" && route === "sold" && path.length === 2) return setSold(env, db, id, request);
  if (request.method === "POST" && route === "remove" && path.length === 2) return removePhoto(env, db, id, request, now);
  return reply(404);
}
