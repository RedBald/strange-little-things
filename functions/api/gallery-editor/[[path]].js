const previewOrigin = "https://gallery-v1.strange-little-things.pages.dev";
const sessionCookie = "__Host-slt-editor";
const sessionLifetime = 90 * 24 * 60 * 60;
const photoLimit = 1_400_000;
const tokenPattern = /^[a-f0-9]{64}$/;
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

function hex(bytes) {
  return Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
}

async function digest(token) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))));
}

async function hasSession(request, db, now) {
  const cookie = request.headers.get("Cookie")?.split(/;\s*/).find(part => part.startsWith(sessionCookie + "="));
  const token = cookie?.slice(sessionCookie.length + 1);
  if (!token || !tokenPattern.test(token)) return false;
  const row = await db.prepare("SELECT 1 AS valid FROM editor_invites WHERE session_hash = ? AND session_expires > ?")
    .bind(await digest(token), now).first();
  return row?.valid === 1;
}

async function activate(request, db, now) {
  const length = Number(request.headers.get("Content-Length"));
  if (length > 512) return reply(400);
  const body = await readLimited(request, 512);
  if (!body) return reply(400);
  let token;
  try {
    token = JSON.parse(new TextDecoder().decode(body)).token;
  } catch {
    return reply(400);
  }
  if (typeof token !== "string" || !tokenPattern.test(token)) return reply(401);

  const session = hex(crypto.getRandomValues(new Uint8Array(32)));
  const row = await db.prepare(
    "UPDATE editor_invites SET session_hash = ?, session_expires = ? WHERE token_hash = ? AND session_hash IS NULL AND expires > ? RETURNING token_hash"
  ).bind(await digest(session), now + sessionLifetime, await digest(token), now).first();
  if (!row) return reply(401);
  return reply(204, undefined, {
    "Set-Cookie": sessionCookie + "=" + session + "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=" + sessionLifetime,
  });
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

async function markSold(env, db, id, request) {
  if (photoPattern.test(id)) {
    const result = await db.prepare("UPDATE editor_photos SET sold = 1 WHERE id = ?").bind(id).run();
    return reply(result.meta.changes ? 204 : 404);
  }
  const exists = await originalExists(env, id, request);
  if (!exists) return reply(404);
  await db.prepare("INSERT INTO editor_sold (id) VALUES (?) ON CONFLICT(id) DO NOTHING").bind(id).run();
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

export async function onRequest({ request, env, params }) {
  const url = new URL(request.url);
  const db = env.LISA_GALLERY;
  if (url.origin !== previewOrigin || !db) return reply(404);

  const path = params.path ?? [];
  const [route, id] = path;
  if (request.method === "GET" && route === "manifest" && path.length === 1) {
    const [photos, sold, hidden] = await db.batch([
      db.prepare("SELECT id, sold FROM editor_photos WHERE id NOT IN (SELECT id FROM editor_hidden) ORDER BY created_at DESC, id DESC"),
      db.prepare("SELECT id FROM editor_sold"),
      db.prepare("SELECT id FROM editor_hidden WHERE id NOT IN (SELECT id FROM editor_photos)"),
    ]);
    return reply(200, {
      photos: photos.results,
      sold: sold.results.map(row => row.id),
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
  if (request.method === "POST" && request.headers.get("Origin") !== previewOrigin) return reply(403);
  if (request.method === "POST" && route === "activate" && path.length === 1) return activate(request, db, now);
  if (!await hasSession(request, db, now)) return reply(401);
  if (request.method === "GET" && route === "session" && path.length === 1) return reply(204);
  if (request.method === "POST" && route === "publish" && path.length === 2) return publish(request, db, now, id);
  if (request.method === "POST" && route === "sold" && path.length === 2) return markSold(env, db, id, request);
  if (request.method === "POST" && route === "remove" && path.length === 2) return removePhoto(env, db, id, request, now);
  return reply(404);
}
