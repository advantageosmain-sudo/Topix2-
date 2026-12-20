const DEFAULT_TOWN_ID = "dewitt-ar";
const SESSION_COOKIE = "topix2_admin";
const SESSION_MS = 12 * 60 * 60 * 1e3;
const CATEGORIES = /* @__PURE__ */ new Set(["Community", "Question", "Events", "Lost & found", "Local business"]);
const REASONS = /* @__PURE__ */ new Set(["Spam", "Harassment", "Private information", "Other"]);
const STATUSES = { approve: "published", hide: "hidden", remove: "removed", restore: "published" };
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
function securityHeaders(headers = {}) {
  const result = new Headers(headers);
  result.set("X-Content-Type-Options", "nosniff");
  result.set("Referrer-Policy", "no-referrer");
  result.set("X-Frame-Options", "DENY");
  result.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  result.set(
    "Content-Security-Policy",
    "default-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:"
  );
  result.set("Cache-Control", "no-store");
  return result;
}
function json(data, status = 200, headers = {}) {
  const responseHeaders = securityHeaders(headers);
  responseHeaders.set("Content-Type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(data), { status, headers: responseHeaders });
}
function withSecurityHeaders(response) {
  const headers = securityHeaders(response.headers);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}
function fail(status, message) {
  throw new HttpError(status, message);
}
async function resolveTown(env, requestedId) {
  const id = requestedId || DEFAULT_TOWN_ID;
  const town = await env.DB.prepare(
    "SELECT id, name, region, boardType FROM towns WHERE id = ?"
  ).bind(id).first();
  if (!town) fail(404, "This town board was not found.");
  return town;
}
function decodeSegment(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    fail(400, "The request could not be read.");
  }
}
async function readJson(request, maxBytes = 2e4) {
  const contentType = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") fail(415, "Please send a valid form submission.");
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (declaredLength > maxBytes) fail(413, "That submission is too large.");
  if (!request.body) fail(400, "Please send a valid form submission.");
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const item = await reader.read();
      if (item.done) break;
      total += item.value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        fail(413, "That submission is too large.");
      }
      chunks.push(item.value);
    }
  } catch (error) {
    if (error instanceof HttpError) throw error;
    fail(400, "Please send a valid form submission.");
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
    return value;
  } catch {
    fail(400, "Please send a valid form submission.");
  }
}
function cleanText(value, min, max, label) {
  if (typeof value !== "string") fail(400, label + " is required.");
  const text = value.trim();
  if (text.length < min) fail(400, label + " is too short.");
  if (text.length > max) fail(400, label + " must be " + max + " characters or fewer.");
  return text;
}
function checkOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) {
    fail(403, "This request was not accepted.");
  }
}
function cookieToken(request) {
  const cookie = request.headers.get("cookie") || "";
  for (const part of cookie.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() === SESSION_COOKIE) {
      const value = part.slice(separator + 1).trim();
      return /^[a-f0-9]{64}$/.test(value) ? value : "";
    }
  }
  return "";
}
function hex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
function randomHex(byteLength = 32) {
  return hex(crypto.getRandomValues(new Uint8Array(byteLength)));
}
async function sha256(value) {
  const bytes = new TextEncoder().encode(value);
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
}
function constantTimeEqual(left, right) {
  let difference = left.length ^ right.length;
  const length = Math.max(left.length, right.length);
  for (let index2 = 0; index2 < length; index2 += 1) {
    difference |= (left.charCodeAt(index2) || 0) ^ (right.charCodeAt(index2) || 0);
  }
  return difference === 0;
}
function activityStatement(env, type, actor, targetType, targetId, summary, townId = null) {
  return env.DB.prepare(
    "INSERT INTO activity (id, occurredAt, type, actor, targetType, targetId, summary, townId) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
  ).bind(
    crypto.randomUUID(),
    (/* @__PURE__ */ new Date()).toISOString(),
    type,
    actor,
    targetType || null,
    targetId || null,
    summary,
    townId || null
  );
}
async function logOnly(env, type, actor, targetType, targetId, summary) {
  await env.DB.batch([
    activityStatement(env, type, actor, targetType, targetId, summary)
  ]);
}
async function getSession(request, env) {
  const token = cookieToken(request);
  if (!token) return null;
  const tokenHash = await sha256(token);
  const row = await env.DB.prepare(
    "SELECT csrfHash, expiresAt FROM admin_sessions WHERE tokenHash = ?"
  ).bind(tokenHash).first();
  if (!row) return null;
  if (Number(row.expiresAt) <= Date.now()) {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM admin_sessions WHERE tokenHash = ?").bind(tokenHash),
      activityStatement(
        env,
        "admin.session_expired",
        "admin",
        null,
        null,
        "An administrator session expired."
      )
    ]);
    return null;
  }
  return { tokenHash, csrfHash: row.csrfHash };
}
async function requireSession(request, env) {
  const session = await getSession(request, env);
  if (!session) fail(401, "Please sign in to the admin page.");
  return session;
}
async function requireCsrf(request, session) {
  const supplied = request.headers.get("x-csrf-token") || "";
  const suppliedHash = await sha256(supplied);
  if (!constantTimeEqual(suppliedHash, String(session.csrfHash))) {
    fail(403, "This admin request expired. Refresh the page and try again.");
  }
}
function cookieHeader(token, request, maxAgeSeconds = Math.floor(SESSION_MS / 1e3)) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return SESSION_COOKIE + "=" + token + "; HttpOnly; SameSite=Strict; Path=/; Max-Age=" + maxAgeSeconds + secure;
}
async function getPosts(env, publicOnly, townId) {
  const where = publicOnly ? " AND status = 'published'" : "";
  const postResult = await env.DB.prepare(
    "SELECT id, townId, category, title, body, createdAt, status FROM posts WHERE townId = ?" + where + " ORDER BY createdAt " + (publicOnly ? "DESC" : "ASC")
  ).bind(townId).all();
  const posts = postResult.results || [];
  if (!posts.length) return [];
  const placeholders = posts.map(() => "?").join(", ");
  const replyResult = await env.DB.prepare(
    "SELECT id, postId, body, createdAt, status FROM replies WHERE postId IN (" + placeholders + ")" + (publicOnly ? " AND status = 'published'" : "") + " ORDER BY createdAt ASC"
  ).bind(...posts.map((post) => post.id)).all();
  const repliesByPost = new Map(posts.map((post) => [post.id, []]));
  for (const reply of replyResult.results || []) {
    const list = repliesByPost.get(reply.postId);
    if (list) list.push({
      id: reply.id,
      body: reply.body,
      createdAt: reply.createdAt,
      status: reply.status
    });
  }
  return posts.map((post) => ({
    id: post.id,
    townId: post.townId,
    category: post.category,
    title: post.title,
    body: post.body,
    createdAt: post.createdAt,
    status: post.status,
    replies: repliesByPost.get(post.id) || []
  }));
}
async function adminData(env, town) {
  const [posts, reportResult, activityResult] = await Promise.all([
    getPosts(env, false, town.id),
    env.DB.prepare(
      "SELECT id, townId, threadId, targetType, targetId, reason, status, createdAt, resolvedAt FROM reports WHERE townId = ? ORDER BY createdAt ASC"
    ).bind(town.id).all(),
    env.DB.prepare(
      "SELECT id, occurredAt, type, actor, targetType, targetId, summary, townId FROM activity WHERE townId = ? OR townId IS NULL ORDER BY occurredAt DESC"
    ).bind(town.id).all()
  ]);
  return {
    town,
    posts,
    reports: reportResult.results || [],
    activity: activityResult.results || []
  };
}
async function fetchPublicPosts(env, townId) {
  return (await getPosts(env, true, townId)).map((post) => ({
    id: post.id,
    category: post.category,
    title: post.title,
    body: post.body,
    createdAt: post.createdAt,
    replies: post.replies.map((reply) => ({
      id: reply.id,
      body: reply.body,
      createdAt: reply.createdAt
    }))
  }));
}
async function handleApi(request, env) {
  const url = new URL(request.url);
  const pathname = url.pathname;
  const method = request.method;
  if (method === "GET" && pathname === "/api/towns") {
    const result = await env.DB.prepare(
      "SELECT towns.id, towns.name, towns.region, towns.boardType, counties.id AS countyId, counties.name AS countyName FROM towns LEFT JOIN board_counties ON board_counties.townId = towns.id LEFT JOIN counties ON counties.id = board_counties.countyId ORDER BY CASE WHEN towns.boardType = 'county' THEN 0 ELSE 1 END, towns.name ASC, counties.name ASC"
    ).all();
    const boards = /* @__PURE__ */ new Map();
    const countyMap = /* @__PURE__ */ new Map();
    for (const row of result.results || []) {
      if (!boards.has(row.id)) boards.set(row.id, {
        id: row.id,
        name: row.name,
        region: row.region,
        boardType: row.boardType || "community",
        counties: []
      });
      if (row.countyId) {
        const county = { id: row.countyId, name: row.countyName };
        boards.get(row.id).counties.push(county);
        countyMap.set(row.countyId, county);
      }
    }
    return json({ towns: [...boards.values()], counties: [...countyMap.values()] });
  }
  if (method === "GET" && pathname === "/api/posts") {
    const town = await resolveTown(env, url.searchParams.get("town"));
    return json({ town, posts: await fetchPublicPosts(env, town.id) });
  }
  if (method === "POST" && pathname === "/api/posts") {
    const town = await resolveTown(env, url.searchParams.get("town"));
    checkOrigin(request);
    const input = await readJson(request);
    const category = typeof input.category === "string" ? input.category : "";
    if (!CATEGORIES.has(category)) fail(400, "Choose one of the listed categories.");
    const id = crypto.randomUUID();
    const createdAt = (/* @__PURE__ */ new Date()).toISOString();
    const title = cleanText(input.title, 5, 90, "Title");
    const body = cleanText(input.body, 10, 1800, "Post");
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO posts (id, townId, category, title, body, createdAt, status) VALUES (?, ?, ?, ?, ?, ?, 'pending')"
      ).bind(id, town.id, category, title, body, createdAt),
      activityStatement(
        env,
        "post.submitted",
        "anonymous",
        "post",
        id,
        "An anonymous post was submitted for moderator review.",
        town.id
      )
    ]);
    return json({ message: "Your post is in the review queue." }, 201);
  }
  const replyMatch = pathname.match(/^\/api\/posts\/([^/]+)\/replies$/);
  if (method === "POST" && replyMatch) {
    const town = await resolveTown(env, url.searchParams.get("town"));
    checkOrigin(request);
    const post = await env.DB.prepare(
      "SELECT id, status FROM posts WHERE id = ? AND townId = ?"
    ).bind(decodeSegment(replyMatch[1]), town.id).first();
    if (!post || post.status !== "published") {
      fail(404, "That discussion is not available.");
    }
    const input = await readJson(request);
    const id = crypto.randomUUID();
    const createdAt = (/* @__PURE__ */ new Date()).toISOString();
    const body = cleanText(input.body, 2, 700, "Reply");
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO replies (id, postId, body, createdAt, status) VALUES (?, ?, ?, ?, 'pending')"
      ).bind(id, post.id, body, createdAt),
      activityStatement(
        env,
        "reply.submitted",
        "anonymous",
        "reply",
        id,
        "An anonymous reply was submitted for moderator review.",
        town.id
      )
    ]);
    return json({ message: "Your reply is in the review queue." }, 201);
  }
  const postReport = pathname.match(/^\/api\/posts\/([^/]+)\/report$/);
  const replyReport = pathname.match(/^\/api\/posts\/([^/]+)\/replies\/([^/]+)\/report$/);
  if (method === "POST" && (postReport || replyReport)) {
    const town = await resolveTown(env, url.searchParams.get("town"));
    checkOrigin(request);
    const input = await readJson(request, 4e3);
    const reason = typeof input.reason === "string" ? input.reason : "";
    if (!REASONS.has(reason)) fail(400, "Choose a reason for the report.");
    const threadId = decodeSegment((postReport || replyReport)[1]);
    const post = await env.DB.prepare(
      "SELECT id, status FROM posts WHERE id = ? AND townId = ?"
    ).bind(threadId, town.id).first();
    if (!post || post.status !== "published") {
      fail(404, "That discussion is not available.");
    }
    let targetType = "post";
    let targetId = post.id;
    if (replyReport) {
      const reply = await env.DB.prepare(
        "SELECT id, status FROM replies WHERE id = ? AND postId = ?"
      ).bind(decodeSegment(replyReport[2]), post.id).first();
      if (!reply || reply.status !== "published") {
        fail(404, "That reply is not available.");
      }
      targetType = "reply";
      targetId = reply.id;
    }
    const id = crypto.randomUUID();
    const createdAt = (/* @__PURE__ */ new Date()).toISOString();
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO reports (id, townId, threadId, targetType, targetId, reason, status, createdAt) VALUES (?, ?, ?, ?, ?, ?, 'open', ?)"
      ).bind(id, town.id, threadId, targetType, targetId, reason, createdAt),
      activityStatement(
        env,
        "report.created",
        "anonymous",
        targetType,
        targetId,
        "An anonymous community report was filed.",
        town.id
      )
    ]);
    return json({ message: "Thanks. The report was sent to the moderators." }, 201);
  }
  if (method === "GET" && pathname === "/api/admin/session") {
    const session = await getSession(request, env);
    if (!session) return json({ authenticated: false });
    const csrfToken = randomHex();
    const csrfHash = await sha256(csrfToken);
    await env.DB.prepare(
      "UPDATE admin_sessions SET csrfHash = ? WHERE tokenHash = ?"
    ).bind(csrfHash, session.tokenHash).run();
    return json({ authenticated: true, csrfToken });
  }
  if (method === "POST" && pathname === "/api/admin/login") {
    checkOrigin(request);
    const input = await readJson(request, 4e3);
    const candidate = typeof input.password === "string" ? input.password : "";
    const configuredPassword = typeof env.ADMIN_PASSWORD === "string" ? env.ADMIN_PASSWORD : "";
    const passwordIsConfigured = configuredPassword.length >= 12 && configuredPassword.length <= 256;
    let accepted = false;
    if (passwordIsConfigured) {
      const [candidateHash, configuredHash] = await Promise.all([
        sha256(candidate),
        sha256(configuredPassword)
      ]);
      accepted = constantTimeEqual(candidateHash, configuredHash);
    }
    if (!accepted) {
      await logOnly(
        env,
        "admin.login_failed",
        "admin",
        null,
        null,
        "An admin sign-in attempt was rejected."
      );
      return json(
        {
          error: passwordIsConfigured ? "That password was not accepted." : "Admin login is not configured yet."
        },
        passwordIsConfigured ? 401 : 503
      );
    }
    const token = randomHex();
    const csrfToken = randomHex();
    const tokenHash = await sha256(token);
    const csrfHash = await sha256(csrfToken);
    const expiresAt = Date.now() + SESSION_MS;
    await env.DB.batch([
      env.DB.prepare("DELETE FROM admin_sessions WHERE expiresAt <= ?").bind(Date.now()),
      env.DB.prepare(
        "INSERT INTO admin_sessions (tokenHash, csrfHash, createdAt, expiresAt) VALUES (?, ?, ?, ?)"
      ).bind(tokenHash, csrfHash, (/* @__PURE__ */ new Date()).toISOString(), expiresAt),
      activityStatement(
        env,
        "admin.login",
        "admin",
        null,
        null,
        "An administrator signed in."
      )
    ]);
    return json(
      { authenticated: true, csrfToken },
      200,
      { "Set-Cookie": cookieHeader(token, request) }
    );
  }
  if (pathname.startsWith("/api/admin/")) {
    const session = await requireSession(request, env);
    if (method === "GET" && pathname === "/api/admin/data") {
      const town = await resolveTown(env, url.searchParams.get("town"));
      return json(await adminData(env, town));
    }
    if (method === "POST" && pathname === "/api/admin/logout") {
      checkOrigin(request);
      await requireCsrf(request, session);
      await env.DB.batch([
        env.DB.prepare("DELETE FROM admin_sessions WHERE tokenHash = ?").bind(session.tokenHash),
        activityStatement(
          env,
          "admin.logout",
          "admin",
          null,
          null,
          "An administrator signed out."
        )
      ]);
      return json(
        { authenticated: false },
        200,
        { "Set-Cookie": cookieHeader("", request, 0) }
      );
    }
    if (method === "PATCH") {
      const town = await resolveTown(env, url.searchParams.get("town"));
      checkOrigin(request);
      await requireCsrf(request, session);
      const input = await readJson(request, 4e3);
      const action = typeof input.action === "string" ? input.action : "";
      const postMatch = pathname.match(/^\/api\/admin\/posts\/([^/]+)$/);
      const replyMatch2 = pathname.match(/^\/api\/admin\/posts\/([^/]+)\/replies\/([^/]+)$/);
      const reportMatch = pathname.match(/^\/api\/admin\/reports\/([^/]+)$/);
      if (postMatch) {
        const postId = decodeSegment(postMatch[1]);
        const post = await env.DB.prepare(
          "SELECT id FROM posts WHERE id = ? AND townId = ?"
        ).bind(postId, town.id).first();
        if (!post) fail(404, "Post not found.");
        const status = STATUSES[action];
        if (!status) fail(400, "Choose a valid moderation action.");
        await env.DB.batch([
          env.DB.prepare("UPDATE posts SET status = ? WHERE id = ? AND townId = ?").bind(status, postId, town.id),
          activityStatement(
            env,
            "post." + action,
            "admin",
            "post",
            postId,
            "An administrator changed a post with the " + action + " action.",
            town.id
          )
        ]);
      } else if (replyMatch2) {
        const postId = decodeSegment(replyMatch2[1]);
        const replyId = decodeSegment(replyMatch2[2]);
        const reply = await env.DB.prepare(
          "SELECT replies.id FROM replies JOIN posts ON posts.id = replies.postId WHERE replies.id = ? AND posts.id = ? AND posts.townId = ?"
        ).bind(replyId, postId, town.id).first();
        if (!reply) fail(404, "Reply not found.");
        const status = STATUSES[action];
        if (!status) fail(400, "Choose a valid moderation action.");
        await env.DB.batch([
          env.DB.prepare("UPDATE replies SET status = ? WHERE id = ? AND postId = ?").bind(status, replyId, postId),
          activityStatement(
            env,
            "reply." + action,
            "admin",
            "reply",
            replyId,
            "An administrator changed a reply with the " + action + " action.",
            town.id
          )
        ]);
      } else if (reportMatch && action === "resolve") {
        const reportId = decodeSegment(reportMatch[1]);
        const report = await env.DB.prepare(
          "SELECT id FROM reports WHERE id = ? AND townId = ?"
        ).bind(reportId, town.id).first();
        if (!report) fail(404, "Report not found.");
        await env.DB.batch([
          env.DB.prepare("UPDATE reports SET status = 'resolved', resolvedAt = ? WHERE id = ? AND townId = ?").bind((/* @__PURE__ */ new Date()).toISOString(), reportId, town.id),
          activityStatement(
            env,
            "report.resolved",
            "admin",
            "report",
            reportId,
            "An administrator resolved a community report.",
            town.id
          )
        ]);
      } else {
        fail(404, "Admin action not found.");
      }
      return json(await adminData(env, town));
    }
  }
  return json({ error: "Page not found." }, 404);
}
async function handle(request, env) {
  const url = new URL(request.url);
  if (request.method === "GET" && (url.pathname === "/admin" || url.pathname === "/admin/")) {
    const asset = new URL("/admin.html", request.url);
    return withSecurityHeaders(await env.ASSETS.fetch(asset));
  }
  if (url.pathname.startsWith("/api/")) {
    return handleApi(request, env);
  }
  if (request.method === "GET") {
    return withSecurityHeaders(await env.ASSETS.fetch(request));
  }
  return json({ error: "Page not found." }, 404);
}
const index = {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch (error) {
      if (error instanceof HttpError) {
        return json({ error: error.message }, error.status);
      }
      const localDebug = ["localhost", "127.0.0.1"].includes(new URL(request.url).hostname);
      const errorName = error instanceof Error ? error.name : "NonError";
      if (localDebug && error instanceof Error) {
        const stack = typeof error.stack === "string" ? error.stack.split("\n").slice(1, 6).join(" <- ").slice(0, 600) : "No stack";
        console.error("Topix2 request failed:", errorName, error.message.slice(0, 240), stack);
      } else {
        console.error("Topix2 request failed:", errorName);
      }
      return json({ error: "Something went wrong. Please try again." }, 500);
    }
  }
};
const workerEntry = index ?? {};
export {
  workerEntry as default
};
//# sourceMappingURL=index.js.map
