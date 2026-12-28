const batchSize = 10;
const claimSeconds = 120;

async function sendPending(env) {
  const now = Math.floor(Date.now() / 1000);
  const db = env.LISA_GALLERY;
  const claim = now + claimSeconds;
  const queue = await db.prepare(
    "UPDATE editor_access_events SET claimed_until = ? WHERE id IN (SELECT id FROM editor_access_events WHERE sent_at IS NULL AND claimed_until <= ? ORDER BY id LIMIT ?) RETURNING id, accessed_at, is_test, actor_email"
  ).bind(claim, now, batchSize).all();

  for (const event of queue.results) {
    const accessed = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Chicago", dateStyle: "medium", timeStyle: "long",
    }).format(new Date(event.accessed_at * 1000));
    const subject = event.is_test ? "Test: Strange Little Things editor alert" : "Strange Little Things gallery editor opened";
    const text = event.is_test
      ? "This is a test of your gallery-v1 editor access alerts. It does not indicate that anyone opened the editor."
      : (event.actor_email || "An authorized editor") + " opened the Strange Little Things gallery-v1 editor on " + accessed + ".";
    try {
      await env.ALERT_MAIL.send({from: env.ALERT_FROM, to: env.ALERT_TO, subject, text});
    } catch (error) {
      console.error("Gallery editor alert could not be sent for event " + event.id, error);
      continue;
    }
    await db.prepare(
      "UPDATE editor_access_events SET sent_at = ? WHERE id = ? AND claimed_until = ?"
    ).bind(Math.floor(Date.now() / 1000), event.id, claim).run();
  }
}

export default {
  async fetch(request, env) {
    if (request.method !== "POST" || request.url !== "https://gallery-alerts.internal/dispatch") {
      return new Response(null, {status: 404});
    }
    await sendPending(env);
    return new Response(null, {status: 204});
  },
  scheduled(_event, env) {
    return sendPending(env);
  },
};
