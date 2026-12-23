// Planning des modèles : rendez-vous (live TikTok, live Twizz, vidéo custom, sexcam), espace de chaque modèle sur téléphone
// Les comptes « modèle » sont à part des comptes de l'équipe : leur propre table, leur propre connexion, et ils n'ouvrent que /api/espace/*
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const bcrypt = require("bcryptjs");
let webpush = null; try { webpush = require("web-push"); } catch (e) {}

module.exports = function mount(app, db, auth, admin, ctx) {
  const { dataDir } = ctx || {}, log = (...a) => { try { ctx.gest && ctx.gest.log(...a); } catch (e) {} };
  const now = () => Date.now(), str = (v, n = 200) => String(v == null ? "" : v).trim().slice(0, n);
  const TYPES = { tiktok: "Live TikTok", twizz: "Live Twizz", custom: "Vidéo custom", cam: "Sexcam" };
  db.exec(`
    CREATE TABLE IF NOT EXISTS model_accounts (id INTEGER PRIMARY KEY, model_id INTEGER NOT NULL UNIQUE, username TEXT NOT NULL UNIQUE, pass_hash TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, last_at INTEGER);
    CREATE TABLE IF NOT EXISTS model_tokens (token TEXT PRIMARY KEY, account_id INTEGER NOT NULL, expires_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS model_push (id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS plan_events (id INTEGER PRIMARY KEY, model_id INTEGER NOT NULL, type TEXT NOT NULL, start_at INTEGER NOT NULL, dur_min INTEGER NOT NULL DEFAULT 60,
      title TEXT, note TEXT, price REAL, status TEXT NOT NULL DEFAULT 'todo', started_at INTEGER, done_at INTEGER, seen_at INTEGER, reminded_at INTEGER,
      created_by INTEGER, created_at INTEGER NOT NULL, source TEXT, source_id TEXT);
    CREATE INDEX IF NOT EXISTS plan_events_m ON plan_events (model_id, start_at);
  `);
  if (!db.prepare("PRAGMA table_info(plan_events)").all().some(x => x.name === "slot")) db.exec("ALTER TABLE plan_events ADD COLUMN slot TEXT");   // moment de la journée quand l'heure précise n'est pas connue
  // moment sans heure précise : [début, fin, mot affiché, heure du rappel, phrase du rappel]
  const SLOTS = { matin: [6, 12, "matin", 9, "Ce matin"], aprem: [12, 18, "après-midi", 13.5, "Cet après-midi"], soir: [18, 26, "soir", 17.5, "Ce soir"], jour: [6, 26, "journée", 10, "Aujourd'hui"] };
  const fail = (m, c = 400) => Object.assign(new Error(m), { code: c });
  const wrap = fn => async (req, res) => { try { res.json(await fn(req, res)); } catch (e) { if (!res.headersSent) res.status(e.code || 400).json({ error: e.message || "Erreur" }); } };
  const founder = (req, res, next) => ((req.realUser || req.user).rk === "founder" && !req.viewAs ? next() : res.status(403).json({ error: "Réservé au fondateur" }));

  /* ---------- heures de Paris ---------- */
  const PF = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
  const pDate = ms => PF.format(ms).slice(0, 10), pTime = ms => PF.format(ms).slice(11, 16);
  const parisMs = (date, time) => { const naive = Date.parse(`${date}T${time || "00:00"}:00Z`); if (!naive) return 0; let t = naive;
    for (let i = 0; i < 3; i++) { const shown = Date.parse(PF.format(t).replace(" ", "T") + ":00Z"); t += naive - shown; } return t; };
  const addD = (date, n) => { const d = new Date(date + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const monday = date => { const d = new Date(date + "T12:00:00Z"), k = (d.getUTCDay() + 6) % 7; return addD(date, -k); };

  /* ---------- lecture des rendez-vous (les vidéos custom viennent du Studio, sans copie) ---------- */
  const hasCustoms = () => { try { db.prepare("SELECT 1 FROM customs LIMIT 1").get(); return true; } catch (e) { return false; } };
  const LATE = 15 * 60e3;
  const stateOf = (e, t) => e.status === "done" ? "done" : e.slot ? (t >= e.start_at + e.dur_min * 60e3 ? "late" : "todo") : e.type === "custom" ? (t > e.start_at ? "late" : "todo")
    : t >= e.start_at && t < e.start_at + e.dur_min * 60e3 ? "now" : t >= e.start_at + e.dur_min * 60e3 + LATE ? "late" : "todo";
  function eventsOf(modelId, from, to) {
    const t = now(), q = modelId ? "model_id = ? AND " : "", a = modelId ? [modelId] : [];
    const L = db.prepare(`SELECT * FROM plan_events WHERE ${q}start_at >= ? AND start_at < ? AND status != 'cancelled' ORDER BY start_at`).all(...a, from, to)
      .map(e => ({ id: "e" + e.id, model_id: e.model_id, type: e.type, start_at: e.start_at, dur_min: e.dur_min, title: e.title || TYPES[e.type] || "Rendez-vous", note: e.note || "", price: e.price,
        slot: SLOTS[e.slot] ? e.slot : null, status: e.status, started_at: e.started_at, done_at: e.done_at, seen_at: e.seen_at, reminded_at: e.reminded_at, source: e.source || "manuel", created_at: e.created_at, created_by: e.created_by }));
    if (hasCustoms()) db.prepare(`SELECT * FROM customs WHERE ${q}due_at >= ? AND due_at < ? AND status != 'cancelled' ORDER BY due_at`).all(...a, from, to).forEach(c => L.push(customEv(c)));
    L.forEach(e => { e.state = stateOf(e, t); e.date = pDate(e.start_at); e.time = e.slot ? SLOTS[e.slot][2] : pTime(e.start_at); });
    return L.sort((x, y) => x.start_at - y.start_at);
  }
  const customEv = c => ({ id: "c" + c.id, model_id: c.model_id, type: "custom", start_at: c.due_at, dur_min: 30, title: c.kind === "video" || !c.kind ? "Vidéo pour un fan" : "Contenu pour un fan",
    note: [c.duration ? c.duration + " min" : "", c.qty > 1 ? c.qty + " fichiers" : ""].filter(Boolean).join(" · "), request: c.request || "", fan: c.fan || "", urgent: !!c.urgent,
    status: ["ready", "delivered"].includes(c.status) ? "done" : "todo", done_at: c.ready_at || c.delivered_at || null, source: "studio", created_at: c.created_at, hasFile: !!c.file, fname: c.fname || "" });
  const modelsList = () => { try { return db.prepare("SELECT id, name FROM models WHERE COALESCE(archived, 0) = 0 ORDER BY name").all(); } catch (e) { return db.prepare("SELECT id, name FROM models ORDER BY name").all(); } };
  // ponctualité : rendez-vous passés tenus sur rendez-vous passés ; série : jours d'affilée sans retard
  function statsOf(modelId, from, to) {
    const t = now(), L = eventsOf(modelId, from, Math.min(to, t)).filter(e => e.state === "done" || e.state === "late");
    const done = L.filter(e => e.state === "done").length; return { total: L.length, done, pct: L.length ? Math.round(done / L.length * 100) : null };
  }
  function streakOf(modelId) {
    const t = now(), L = eventsOf(modelId, t - 60 * 864e5, t), byDay = {}; L.forEach(e => { if (e.state === "done" || e.state === "late") (byDay[e.date] = byDay[e.date] || []).push(e.state); });
    let n = 0; for (const d of Object.keys(byDay).sort().reverse()) { if (byDay[d].includes("late")) break; n++; } return n;
  }

  /* ---------- chiffres du compte (net, après la part de Twizz) : aucun nom de fan, aucune part d'agence ni de chatter ---------- */
  const SRC = { chat: "Messages privés", abo: "Abonnements", live: "Lives", coll: "Collections", push: "Médias push", autre: "Autres" };
  const catOf = t => { t = String(t || "").toLowerCase(); return t.includes("private") ? "chat" : t.includes("collection") ? "coll" : t.includes("subscri") ? "abo" : t.includes("push") ? "push" : t.includes("stream") || t.includes("live") || t.includes("tip") ? "live" : "autre"; };
  const r2 = x => Math.round(x * 100) / 100;
  function gainsOf(modelId) {
    const t = now(), today = pDate(t), mon = monday(today), m0 = today.slice(0, 8) + "01", p0 = addD(m0, -1).slice(0, 8) + "01", from = parisMs(addD(today, -62), "00:00");
    let rows = []; try { rows = db.prepare("SELECT type, net, at FROM twizz_tx WHERE model_id = ? AND refund = 0 AND net > 0 AND at >= ?").all(modelId, Math.min(from, parisMs(p0, "00:00"))); } catch (e) { return null; }
    const day = {}, src = {}, o = { today: 0, week: 0, month: 0, prevSame: 0, prevTotal: 0, n: 0 }, dom = +today.slice(8), tDay = t - parisMs(today, "00:00");
    rows.forEach(r => { const d = pDate(r.at); day[d] = (day[d] || 0) + r.net;
      if (d === today) o.today += r.net; if (d >= mon) o.week += r.net;
      if (d >= m0) { o.month += r.net; o.n++; const c = catOf(r.type); src[c] = (src[c] || 0) + r.net; }
      else if (d >= p0) { o.prevTotal += r.net; if (+d.slice(8) < dom || (+d.slice(8) === dom && r.at - parisMs(d, "00:00") <= tDay)) o.prevSame += r.net; } });
    const series = []; for (let i = 29; i >= 0; i--) { const d = addD(today, -i); series.push({ d, v: r2(day[d] || 0) }); }
    const best = Object.entries(day).sort((a, b) => b[1] - a[1])[0];
    // ce que ses lives Twizz du planning ont rapporté : ventes « live » pendant le live et la demi-heure qui suit
    const lives = db.prepare("SELECT * FROM plan_events WHERE model_id = ? AND type = 'twizz' AND slot IS NULL AND status != 'cancelled' AND start_at >= ? AND start_at < ? ORDER BY start_at DESC LIMIT 6").all(modelId, from, t)
      .map(e => ({ date: pDate(e.start_at), time: pTime(e.start_at), v: r2(rows.filter(r => catOf(r.type) === "live" && r.at >= e.start_at && r.at <= e.start_at + (e.dur_min + 30) * 60e3).reduce((s, r) => s + r.net, 0)) }));
    return { today: r2(o.today), week: r2(o.week), month: r2(o.month), count: o.n, prevSame: r2(o.prevSame), prevTotal: r2(o.prevTotal), series, lives,
      best: best ? { d: best[0], v: r2(best[1]) } : null, sources: Object.keys(SRC).map(k => ({ k, label: SRC[k], v: r2(src[k] || 0) })).filter(s => s.v > 0).sort((a, b) => b.v - a.v) };
  }

  /* ---------- rappels sur le téléphone de la modèle, 30 min avant ---------- */
  async function pushTo(accountId, payload) {
    if (!webpush) return 0; let n = 0;
    for (const s of db.prepare("SELECT * FROM model_push WHERE account_id = ?").all(accountId)) {
      try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ kind: "espace", tag: payload.tag || "espace", url: "/espace", title: payload.title, body: payload.body || "", urgent: true }), { TTL: 1800, urgency: "high" }); n++; }
      catch (e) { if (e.statusCode === 404 || e.statusCode === 410) db.prepare("DELETE FROM model_push WHERE id = ?").run(s.id); }
    } return n;
  }
  const accOfModel = mid => db.prepare("SELECT * FROM model_accounts WHERE model_id = ? AND active = 1").get(mid);
  function remind() {
    const t = now();
    db.prepare("SELECT * FROM plan_events WHERE status = 'todo' AND slot IS NOT NULL AND reminded_at IS NULL AND start_at > ? AND start_at <= ?").all(t - 26 * 3600e3, t).forEach(e => {
      const S = SLOTS[e.slot]; if (!S) return; const at = e.start_at + (S[3] - S[0]) * 3600e3; if (t < at || t > e.start_at + e.dur_min * 60e3) return;   // le matin même (ou en début d'après-midi, de soirée)
      db.prepare("UPDATE plan_events SET reminded_at = ? WHERE id = ?").run(t, e.id); const a = accOfModel(e.model_id); if (!a) return;
      pushTo(a.id, { tag: "ev" + e.id, title: `${S[4]} : ${e.title || TYPES[e.type]}`, body: e.note || "Coche-le dans ton planning une fois fait." }).catch(() => {});
    });
    db.prepare("SELECT * FROM plan_events WHERE status = 'todo' AND slot IS NULL AND reminded_at IS NULL AND start_at > ? AND start_at <= ?").all(t, t + 30 * 60e3).forEach(e => {
      db.prepare("UPDATE plan_events SET reminded_at = ? WHERE id = ?").run(t, e.id); const a = accOfModel(e.model_id); if (!a) return;
      const m = Math.max(1, Math.round((e.start_at - t) / 60e3));
      pushTo(a.id, { tag: "ev" + e.id, title: `${e.title || TYPES[e.type]} dans ${m} min`, body: `${pTime(e.start_at)} · ${e.dur_min} minutes${e.note ? " · " + e.note : ""}` }).catch(() => {});
    });
  }
  if (!process.env.MPLAN_OFF) setInterval(() => { try { remind(); } catch (e) {} }, 60e3).unref();
  setInterval(() => { try { db.prepare("DELETE FROM model_tokens WHERE expires_at < ?").run(now()); } catch (e) {} }, 3600e3).unref();

  /* ===================== ESPACE DE LA MODÈLE ===================== */
  const TRY = new Map();   // essais de connexion : 8 par quart d'heure et par adresse
  const mauth = (req, res, next) => {
    const tok = req.cookies && req.cookies.st_m, r = tok && db.prepare("SELECT a.*, t.expires_at, m.name model FROM model_tokens t JOIN model_accounts a ON a.id = t.account_id JOIN models m ON m.id = a.model_id WHERE t.token = ?").get(tok);
    if (!r || r.expires_at < now() || !r.active) return res.status(401).json({ error: "Non connectée" }); req.acc = r; next();
  };
  app.post("/api/espace/login", wrap(async (req, res) => {
    const ip = str(req.headers["x-forwarded-for"] || req.ip, 60).split(",")[0], k = TRY.get(ip) || { n: 0, at: now() }; if (now() - k.at > 15 * 60e3) { k.n = 0; k.at = now(); }
    if (k.n >= 8) throw fail("Trop d'essais : réessaie dans un quart d'heure", 429); k.n++; TRY.set(ip, k);
    const u = str(req.body && req.body.username, 40).toLowerCase(), a = db.prepare("SELECT * FROM model_accounts WHERE lower(username) = ?").get(u);
    if (!a || !a.active || !bcrypt.compareSync(String((req.body && req.body.password) || ""), a.pass_hash)) throw fail("Identifiant ou mot de passe incorrect", 401);
    const tok = crypto.randomBytes(32).toString("hex"); db.prepare("INSERT INTO model_tokens (token, account_id, expires_at) VALUES (?,?,?)").run(tok, a.id, now() + 60 * 864e5);
    db.prepare("UPDATE model_accounts SET last_at = ? WHERE id = ?").run(now(), a.id); k.n = 0;
    res.cookie("st_m", tok, { httpOnly: true, sameSite: "lax", secure: !!process.env.RAILWAY_ENVIRONMENT || process.env.NODE_ENV === "production", maxAge: 60 * 864e5, path: "/" });
    return { ok: true };
  }));
  app.post("/api/espace/logout", (req, res) => { const tok = req.cookies && req.cookies.st_m; if (tok) db.prepare("DELETE FROM model_tokens WHERE token = ?").run(tok); res.clearCookie("st_m", { path: "/" }); res.json({ ok: true }); });
  app.get("/api/espace", mauth, wrap(async req => {
    const a = req.acc, t = now(), today = pDate(t), mon = monday(today), from = parisMs(mon, "00:00"), to = parisMs(addD(mon, 7), "00:00");
    const week = eventsOf(a.model_id, from, to);
    db.prepare("UPDATE plan_events SET seen_at = ? WHERE model_id = ? AND seen_at IS NULL AND start_at >= ? AND start_at < ?").run(t, a.model_id, from, to);
    if (t - (a.last_at || 0) > 10 * 60e3) db.prepare("UPDATE model_accounts SET last_at = ? WHERE id = ?").run(t, a.id);
    const m0 = today.slice(0, 8) + "01", mFrom = parisMs(m0, "00:00"), prevFrom = parisMs(addD(m0, -1).slice(0, 8) + "01", "00:00");
    const month = eventsOf(a.model_id, mFrom, t).filter(e => e.state === "done" || e.state === "late"), weeks = [];
    for (let d = monday(m0); d <= today; d = addD(d, 7)) { const f = Math.max(parisMs(d, "00:00"), mFrom), tt = parisMs(addD(d, 7), "00:00"), L = eventsOf(a.model_id, f, tt); weeks.push({ from: d, total: L.length, done: L.filter(e => e.state === "done").length, current: d === mon }); }
    const byType = {}; Object.keys(TYPES).forEach(k => byType[k] = month.filter(e => e.type === k && e.state === "done").length);
    let asks = []; if (hasCustoms()) asks = db.prepare("SELECT * FROM customs WHERE model_id = ? AND status IN ('todo','prod') ORDER BY COALESCE(due_at, 9e15), created_at").all(a.model_id).map(c => ({ ...customEv(c), start_at: c.due_at || null, date: c.due_at ? pDate(c.due_at) : null, time: c.due_at ? pTime(c.due_at) : null, state: c.due_at && c.due_at < t ? "late" : "todo" }));
    return { now: t, today, dayStart: parisMs(today, "00:00"), monday: mon, name: a.model, username: a.username, types: TYPES, week, asks,
      month: { label: new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", month: "long" }).format(t), ...statsOf(a.model_id, mFrom, t), prev: statsOf(a.model_id, prevFrom, mFrom).pct, weeks, byType },
      streak: streakOf(a.model_id), gains: gainsOf(a.model_id), push: { key: vapidKey(), on: !!db.prepare("SELECT 1 FROM model_push WHERE account_id = ?").get(a.id) } };
  }));
  const myEv = (req) => { const id = +String(req.params.id).replace(/^e/, ""), e = db.prepare("SELECT * FROM plan_events WHERE id = ? AND model_id = ?").get(id, req.acc.model_id); if (!e || e.status === "cancelled") throw fail("Rendez-vous introuvable", 404); return e; };
  app.post("/api/espace/ev/:id/done", mauth, wrap(async req => { const e = myEv(req), on = !(req.body && req.body.done === false);
    db.prepare("UPDATE plan_events SET status = ?, done_at = ? WHERE id = ?").run(on ? "done" : "todo", on ? now() : null, e.id); return { ok: true }; }));
  app.post("/api/espace/ev/:id/start", mauth, wrap(async req => { const e = myEv(req); db.prepare("UPDATE plan_events SET started_at = COALESCE(started_at, ?) WHERE id = ?").run(now(), e.id); return { ok: true }; }));
  // dépôt d'une vidéo custom : même dossier et même état « prêt » que quand un manager la dépose dans le Studio
  const MEDIA = { "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm", "image/jpeg": "jpg", "image/png": "png", "image/heic": "heic", "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/x-m4a": "m4a" }, MAX = 800 * 1024 * 1024;
  app.post("/api/espace/custom/:id/upload", mauth, (req, res) => {
    try {
      if (!hasCustoms() || !dataDir) return res.status(400).json({ error: "Dépôt indisponible" });
      const id = +String(req.params.id).replace(/^c/, ""), c = db.prepare("SELECT * FROM customs WHERE id = ? AND model_id = ?").get(id, req.acc.model_id);
      if (!c || !["todo", "prod"].includes(c.status)) return res.status(404).json({ error: "Demande introuvable ou déjà livrée" });
      const mime = (req.headers["content-type"] || "").split(";")[0], ext = MEDIA[mime]; if (!ext) return res.status(400).json({ error: "Format non pris en charge (vidéo, photo ou audio)" });
      if (Number(req.headers["content-length"] || 0) > MAX) return res.status(413).json({ error: "Fichier trop lourd (800 Mo au plus)" });
      const ST = path.join(dataDir, "studio"); fs.mkdirSync(ST, { recursive: true });
      const name = `custom-${c.id}-${now().toString(36)}.${ext}`, tmp = path.join(ST, name + ".part"), out = fs.createWriteStream(tmp); let size = 0, dead = false;
      const stop = (code, msg) => { if (dead) return; dead = true; req.unpipe(out); out.destroy(); fs.rm(tmp, { force: true }, () => {}); if (!res.headersSent) res.status(code).json({ error: msg }); };
      req.on("data", ch => { size += ch.length; if (size > MAX) stop(413, "Fichier trop lourd (800 Mo au plus)"); }); req.on("aborted", () => stop(400, "Envoi interrompu")); req.pipe(out);
      out.on("error", () => stop(500, "Échec de l'envoi"));
      out.on("finish", () => { if (dead) return; if (size < 100) return stop(400, "Fichier vide");
        fs.renameSync(tmp, path.join(ST, name)); if (c.file) fs.rm(path.join(ST, path.basename(c.file)), { force: true }, () => {});
        let fname = name; try { fname = str(decodeURIComponent(req.headers["x-filename"] || ""), 120) || name; } catch (e) {}
        db.prepare("UPDATE customs SET file = ?, mime = ?, size = ?, fname = ?, status = 'ready', ready_at = ?, seen = 0, started_at = COALESCE(started_at, ?) WHERE id = ?").run(name, mime, size, fname, now(), now(), c.id);
        log(c.user_id, "v", `Contenu perso déposé par **${req.acc.model}**`, `${c.fan} · prêt à être envoyé`); res.json({ ok: true }); });
    } catch (e) { if (!res.headersSent) res.status(400).json({ error: e.message }); }
  });
  const vapidKey = () => { if (process.env.VAPID_PUBLIC) return process.env.VAPID_PUBLIC; try { const r = db.prepare("SELECT value FROM settings WHERE key = 'vapid'").get(); return r ? JSON.parse(r.value).publicKey : null; } catch (e) { return null; } };
  app.post("/api/espace/push", mauth, wrap(async req => { const s = (req.body && req.body.sub) || {}, k = s.keys || {}; if (!/^https:\/\//.test(s.endpoint || "") || !k.p256dh || !k.auth) throw fail("Abonnement invalide");
    db.prepare("INSERT INTO model_push (account_id, endpoint, p256dh, auth, created_at) VALUES (?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET account_id = excluded.account_id, p256dh = excluded.p256dh, auth = excluded.auth").run(req.acc.id, str(s.endpoint, 800), str(k.p256dh, 300), str(k.auth, 300), now());
    return { ok: true }; }));

  /* ===================== PLANNING (équipe) ===================== */
  app.get("/api/mplan", auth, admin, wrap(async req => {
    const t = now(), today = pDate(t), day = /^\d{4}-\d{2}-\d{2}$/.test(req.query.day || "") ? req.query.day : today, mon = monday(day);
    const from = parisMs(mon, "00:00"), to = parisMs(addD(mon, 7), "00:00"), models = modelsList(), ev = eventsOf(null, from, to + 4 * 3600e3), ids = new Set(models.map(m => m.id));
    const acc = {}; db.prepare("SELECT id, model_id, username, active, last_at FROM model_accounts").all().forEach(a => acc[a.model_id] = a);
    const users = {}; db.prepare("SELECT id, username FROM users").all().forEach(u => users[u.id] = u.username);
    return { now: t, today, day, dayStart: parisMs(day, "00:00"), monday: mon, types: TYPES, slots: Object.fromEntries(Object.entries(SLOTS).map(([k, v]) => [k, v[2]])), founder: (req.realUser || req.user).rk === "founder",
      models: models.map(m => ({ ...m, account: acc[m.id] ? { username: acc[m.id].username, active: !!acc[m.id].active, last_at: acc[m.id].last_at } : null, ...statsOf(m.id, t - 30 * 864e5, t), streak: streakOf(m.id) })),
      events: ev.filter(e => ids.has(e.model_id)).map(e => ({ ...e, by: users[e.created_by] || null })), all30: statsOf(null, t - 30 * 864e5, t) };
  }));
  function readEv(b, old) {
    const type = b.type !== undefined ? str(b.type, 12) : old.type; if (!TYPES[type] || type === "custom") throw fail("Type de rendez-vous inconnu");
    const mid = b.model_id !== undefined ? +b.model_id : old.model_id; if (!db.prepare("SELECT 1 FROM models WHERE id = ?").get(mid)) throw fail("Modèle inconnue");
    const slot = b.slot !== undefined ? (SLOTS[b.slot] ? b.slot : null) : (old ? old.slot : null);
    let start = old ? old.start_at : 0;
    if (slot) { const d = b.date !== undefined ? b.date : pDate(old.start_at - SLOTS[old.slot || slot][0] * 3600e3 + 3600e3); if (!/^\d{4}-\d{2}-\d{2}$/.test(d || "")) throw fail("Choisis le jour");
      start = parisMs(d, "00:00") + SLOTS[slot][0] * 3600e3; }
    else if (b.date !== undefined || b.time !== undefined || (old && old.slot)) { if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date || "") || !/^\d{2}:\d{2}$/.test(b.time || "")) throw fail("Choisis le jour et l'heure"); start = parisMs(b.date, b.time); }
    if (!start) throw fail("Choisis le jour et l'heure");
    const dur = slot ? (SLOTS[slot][1] - SLOTS[slot][0]) * 60 : b.dur !== undefined ? Math.round(+b.dur) : old.dur_min; if (!slot && !(dur >= 5 && dur <= 600)) throw fail("Durée entre 5 minutes et 10 heures");
    const price = b.price === undefined ? (old ? old.price : null) : (b.price === "" || b.price == null ? null : Math.max(0, +b.price || 0));
    return { type, mid, start, dur, slot, title: b.title !== undefined ? str(b.title, 80) : (old ? old.title : ""), note: b.note !== undefined ? str(b.note, 400) : (old ? old.note : ""), price };
  }
  const INS = "INSERT INTO plan_events (model_id, type, start_at, dur_min, title, note, price, created_by, created_at, source, source_id, slot) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)";
  app.post("/api/mplan", auth, admin, wrap(async req => {
    const b = req.body || {}, e = readEv(b, null), weeks = Math.min(12, Math.max(1, Math.round(+b.repeat) || 1)); if (e.start + (e.slot ? e.dur * 60e3 : 0) < now() - 12 * 3600e3) throw fail("Ce moment est déjà passé");
    const ids = []; for (let i = 0; i < weeks; i++) ids.push(db.prepare(INS).run(e.mid, e.type, e.slot ? parisMs(addD(b.date, i * 7), "00:00") + SLOTS[e.slot][0] * 3600e3 : parisMs(addD(b.date, i * 7), b.time), e.dur, e.title || null, e.note || null, e.price, req.user.id, now(), "manuel", null, e.slot).lastInsertRowid);
    return { ok: true, ids };
  }));
  const getEv = id => { const e = db.prepare("SELECT * FROM plan_events WHERE id = ?").get(+String(id).replace(/^e/, "")); if (!e) throw fail("Rendez-vous introuvable", 404); return e; };
  app.put("/api/mplan/:id", auth, admin, wrap(async req => { const old = getEv(req.params.id), b = req.body || {};
    if (b.status === "done" || b.status === "todo") { db.prepare("UPDATE plan_events SET status = ?, done_at = ? WHERE id = ?").run(b.status, b.status === "done" ? now() : null, old.id); return { ok: true }; }
    const e = readEv(b, old), moved = e.start !== old.start_at;
    db.prepare("UPDATE plan_events SET slot = ? WHERE id = ?").run(e.slot, old.id);
    db.prepare("UPDATE plan_events SET model_id = ?, type = ?, start_at = ?, dur_min = ?, title = ?, note = ?, price = ?, reminded_at = CASE WHEN ? THEN NULL ELSE reminded_at END, seen_at = CASE WHEN ? THEN NULL ELSE seen_at END WHERE id = ?").run(e.mid, e.type, e.start, e.dur, e.title || null, e.note || null, e.price, moved ? 1 : 0, moved ? 1 : 0, old.id);
    if (moved) { const a = accOfModel(e.mid); if (a) pushTo(a.id, { tag: "mv" + old.id, title: "Rendez-vous déplacé", body: `${e.title || TYPES[e.type]} : ${pDate(e.start).split("-").reverse().slice(0, 2).join("/")} ${e.slot ? "· " + SLOTS[e.slot][2] : "à " + pTime(e.start)}` }).catch(() => {}); }
    return { ok: true }; }));
  app.delete("/api/mplan/:id", auth, admin, wrap(async req => { const e = getEv(req.params.id); db.prepare("UPDATE plan_events SET status = 'cancelled' WHERE id = ?").run(e.id);
    const a = accOfModel(e.model_id); if (a && e.start_at > now()) pushTo(a.id, { tag: "cx" + e.id, title: "Rendez-vous annulé", body: `${e.title || TYPES[e.type]} · ${pTime(e.start_at)}` }).catch(() => {}); return { ok: true }; }));
  // accès de la modèle : créé ou réinitialisé par le fondateur (le mot de passe n'est jamais relu ensuite)
  app.post("/api/mplan/account", auth, admin, founder, wrap(async req => {
    const b = req.body || {}, mid = +b.model_id, m = db.prepare("SELECT id, name FROM models WHERE id = ?").get(mid); if (!m) throw fail("Modèle inconnue");
    const u = str(b.username, 30).toLowerCase(), pw = String(b.password || ""), ex = db.prepare("SELECT * FROM model_accounts WHERE model_id = ?").get(mid);
    if (!/^[a-z0-9._-]{3,30}$/.test(u)) throw fail("Identifiant : 3 à 30 lettres, chiffres, points ou tirets"); if (pw.length < 8) throw fail("Mot de passe : 8 caractères au moins");
    const other = db.prepare("SELECT model_id FROM model_accounts WHERE lower(username) = ?").get(u); if (other && other.model_id !== mid) throw fail("Cet identifiant est déjà pris");
    const h = bcrypt.hashSync(pw, 10);
    if (ex) { db.prepare("UPDATE model_accounts SET username = ?, pass_hash = ?, active = 1 WHERE id = ?").run(u, h, ex.id); db.prepare("DELETE FROM model_tokens WHERE account_id = ?").run(ex.id); }
    else db.prepare("INSERT INTO model_accounts (model_id, username, pass_hash, created_at) VALUES (?,?,?,?)").run(mid, u, h, now());
    log(req.user.id, "s", `Accès à l'espace modèle ${ex ? "réinitialisé" : "créé"} : ${m.name}`, "Identifiant " + u); return { ok: true, username: u };
  }));
  app.post("/api/mplan/account/:mid/toggle", auth, admin, founder, wrap(async req => { const a = db.prepare("SELECT * FROM model_accounts WHERE model_id = ?").get(+req.params.mid); if (!a) throw fail("Pas d'accès pour cette modèle", 404);
    const on = a.active ? 0 : 1; db.prepare("UPDATE model_accounts SET active = ? WHERE id = ?").run(on, a.id); if (!on) db.prepare("DELETE FROM model_tokens WHERE account_id = ?").run(a.id); return { ok: true, active: !!on }; }));

  // un live programmé depuis Profils Twizz arrive tout seul dans le planning
  app.locals.mplanLive = (creatorId, startMs, liveId, userId) => { try {
    const c = db.prepare("SELECT model_id FROM twizz_creators WHERE twizz_id = ?").get(String(creatorId)); if (!c || !c.model_id || !startMs) return;
    if (liveId && db.prepare("SELECT 1 FROM plan_events WHERE source = 'twizz' AND source_id = ?").get(String(liveId))) return;
    db.prepare(INS).run(c.model_id, "twizz", startMs, 60, null, null, null, userId || null, now(), "twizz", liveId ? String(liveId) : null, null); } catch (e) {} };
  app.locals.mplanLiveCancel = liveId => { try { db.prepare("UPDATE plan_events SET status = 'cancelled' WHERE source = 'twizz' AND source_id = ?").run(String(liveId)); } catch (e) {} };
  return { eventsOf, remind };
};
