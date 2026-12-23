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
  db.exec(`
    CREATE TABLE IF NOT EXISTS model_avail (model_id INTEGER NOT NULL, slot_at INTEGER NOT NULL, PRIMARY KEY (model_id, slot_at));
    CREATE TABLE IF NOT EXISTS agency_accounts (id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE, pass_hash TEXT NOT NULL, label TEXT, active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, last_at INTEGER);
    CREATE TABLE IF NOT EXISTS agency_tokens (token TEXT PRIMARY KEY, account_id INTEGER NOT NULL, expires_at INTEGER NOT NULL);
  `);
  { const cols = db.prepare("PRAGMA table_info(plan_events)").all().map(x => x.name), add = (c, t) => { if (!cols.includes(c)) db.exec(`ALTER TABLE plan_events ADD COLUMN ${c} ${t}`); };
    add("snap", "TEXT"); add("agency_id", "INTEGER"); add("reason", "TEXT"); add("answered_at", "INTEGER"); add("counter_at", "INTEGER"); add("handled_at", "INTEGER");
    db.exec("CREATE TABLE IF NOT EXISTS agency_push (id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL, created_at INTEGER NOT NULL)");
    try { const cc = db.prepare("PRAGMA table_info(customs)").all().map(x => x.name); if (cc.length) { if (!cc.includes("agency_id")) db.exec("ALTER TABLE customs ADD COLUMN agency_id INTEGER"); if (!cc.includes("refuse_reason")) db.exec("ALTER TABLE customs ADD COLUMN refuse_reason TEXT"); } } catch (e) {} }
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
  const stateOf = (e, t) => e.status === "done" ? "done" : e.status === "refused" ? "refused" : e.status === "ask" ? "ask" : e.slot ? (t >= e.start_at + e.dur_min * 60e3 ? "late" : "todo") : e.type === "custom" ? (t > e.start_at ? "late" : "todo")
    : t >= e.start_at && t < e.start_at + e.dur_min * 60e3 ? "now" : t >= e.start_at + e.dur_min * 60e3 + LATE ? "late" : "todo";
  function eventsOf(modelId, from, to, withRefused) {
    const t = now(), q = modelId ? "model_id = ? AND " : "", a = modelId ? [modelId] : [];
    const L = db.prepare(`SELECT * FROM plan_events WHERE ${q}start_at >= ? AND start_at < ? AND status NOT IN ('cancelled'${withRefused ? "" : ",'refused'"}) ORDER BY start_at`).all(...a, from, to)
      .map(e => ({ id: "e" + e.id, model_id: e.model_id, type: e.type, start_at: e.start_at, dur_min: e.dur_min, title: e.title || TYPES[e.type] || "Rendez-vous", note: e.note || "", price: e.price,
        slot: SLOTS[e.slot] ? e.slot : null, snap: e.snap || "", agency: !!e.agency_id, reason: e.reason || "", counter_at: e.counter_at || null, answered_at: e.answered_at || null, status: e.status, started_at: e.started_at, done_at: e.done_at, seen_at: e.seen_at, reminded_at: e.reminded_at, source: e.source || "manuel", created_at: e.created_at, created_by: e.created_by }));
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
  async function pushAgency(agencyId, payload) { if (!webpush) return 0; let n = 0;
    for (const s of db.prepare("SELECT * FROM agency_push WHERE account_id = ?").all(agencyId)) {
      try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ kind: "resa", tag: payload.tag || "resa", url: "/reservations", title: payload.title, body: payload.body || "", urgent: true }), { TTL: 3600, urgency: "high" }); n++; }
      catch (e) { if (e.statusCode === 404 || e.statusCode === 410) db.prepare("DELETE FROM agency_push WHERE id = ?").run(s.id); } } return n; }
  const alertAll = (agencyId, payload) => { if (agencyId) pushAgency(agencyId, payload).catch(() => {});
    try { const f = db.prepare("SELECT id FROM users WHERE role = 'admin' AND grade = 'founder'").get(); if (f && ctx.notify) ctx.notify.push(f.id, null, { tag: payload.tag, title: payload.title, body: payload.body, url: "/planning-modeles", urgent: true }).catch(() => {}); } catch (e) {} };
  const dayWord = ms => { const d = pDate(ms), t = pDate(now()); return d === t ? "aujourd'hui" : d === addD(t, 1) ? "demain" : "le " + d.split("-").reverse().slice(0, 2).join("/"); };
  const readCounter = b => { const c = b && b.counter; if (!c || !c.date) return null; if (!/^\d{4}-\d{2}-\d{2}$/.test(c.date) || !/^\d{2}:\d{2}$/.test(c.time || "")) throw fail("Choisis le jour et l'heure que tu proposes");
    const at = parisMs(c.date, c.time); if (at < now() + 30 * 60e3) throw fail("Propose un horaire dans au moins 30 minutes"); if (at > now() + 15 * 864e5) throw fail("Pas plus de deux semaines à l'avance"); return at; };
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
    week.forEach(e => { delete e.price; delete e.created_by; delete e.reminded_at; delete e.fan; }); asks.forEach(c => { delete c.fan; });   // le montant d'une cam ne la regarde pas
    return { now: t, today, dayStart: parisMs(today, "00:00"), monday: mon, name: a.model, username: a.username, types: TYPES, week, asks,
      month: { label: new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", month: "long" }).format(t), ...statsOf(a.model_id, mFrom, t), prev: statsOf(a.model_id, prevFrom, mFrom).pct, weeks, byType },
      streak: streakOf(a.model_id), gains: gainsOf(a.model_id), push: { key: vapidKey(), on: !!db.prepare("SELECT 1 FROM model_push WHERE account_id = ?").get(a.id) } };
  }));
  const myEv = (req) => { const id = +String(req.params.id).replace(/^e/, ""), e = db.prepare("SELECT * FROM plan_events WHERE id = ? AND model_id = ?").get(id, req.acc.model_id); if (!e || e.status === "cancelled") throw fail("Rendez-vous introuvable", 404); return e; };
  app.post("/api/espace/ev/:id/done", mauth, wrap(async req => { const e = myEv(req), on = !(req.body && req.body.done === false);
    db.prepare("UPDATE plan_events SET status = ?, done_at = ? WHERE id = ?").run(on ? "done" : "todo", on ? now() : null, e.id); return { ok: true }; }));
  app.post("/api/espace/ev/:id/start", mauth, wrap(async req => { const e = myEv(req); db.prepare("UPDATE plan_events SET started_at = COALESCE(started_at, ?) WHERE id = ?").run(now(), e.id); return { ok: true }; }));
  // ses dispos cam : des heures pleines, de 10 h à 2 h du matin, sur cette semaine et la suivante
  const HOURS = Array.from({ length: 16 }, (_, i) => 10 + i);
  const availOf = (mid, from, to) => db.prepare("SELECT slot_at FROM model_avail WHERE model_id = ? AND slot_at >= ? AND slot_at < ?").all(mid, from, to).map(r => r.slot_at);
  app.get("/api/espace/avail", mauth, wrap(async req => { const t = now(), mon = monday(pDate(t)), days = Array.from({ length: 14 }, (_, i) => addD(mon, i));
    const from = parisMs(mon, "00:00"), to = parisMs(addD(mon, 15), "00:00"), on = new Set(availOf(req.acc.model_id, from, to));
    const taken = db.prepare("SELECT start_at, dur_min FROM plan_events WHERE model_id = ? AND type = 'cam' AND slot IS NULL AND status IN ('todo','ask','done') AND start_at >= ? AND start_at < ?").all(req.acc.model_id, from, to);
    return { now: t, hours: HOURS, days: days.map(d => { const d0 = parisMs(d, "00:00"); return { d, slots: HOURS.map(hh => { const s = d0 + hh * 3600e3; return { at: s, on: on.has(s), past: s + 3600e3 <= t, cam: taken.some(c => c.start_at < s + 3600e3 && c.start_at + c.dur_min * 60e3 > s) }; }) }; }) }; }));
  app.post("/api/espace/avail", mauth, wrap(async req => { const t = now(), L = Array.isArray(req.body && req.body.slots) ? req.body.slots.slice(0, 300) : [], lim = t + 16 * 864e5;
    const ins = db.prepare("INSERT OR IGNORE INTO model_avail (model_id, slot_at) VALUES (?,?)"), del = db.prepare("DELETE FROM model_avail WHERE model_id = ? AND slot_at = ?");
    L.forEach(s => { const at = +s.at; if (!(at > t - 3600e3 && at < lim) || at % 3600e3) return; s.on ? ins.run(req.acc.model_id, at) : del.run(req.acc.model_id, at); }); return { ok: true }; }));
  // cam proposée hors de ses dispos : elle accepte ou refuse (et peut proposer un autre horaire)
  const camGone = (e, why, counter, acc) => { db.prepare("UPDATE plan_events SET status = 'refused', reason = ?, answered_at = ?, counter_at = ?, handled_at = NULL WHERE id = ?").run(why || null, now(), counter, e.id);
    alertAll(e.agency_id, { tag: "no" + e.id, title: `${acc.model} ne peut pas faire la cam de ${pTime(e.start_at)}`, body: [e.snap ? "Snap : " + e.snap : "", why, counter ? `Elle propose ${dayWord(counter)} à ${pTime(counter)}` : "À recaler"].filter(Boolean).join(" · ") }); };
  app.post("/api/espace/ev/:id/answer", mauth, wrap(async req => { const e = myEv(req); if (e.status !== "ask") throw fail("Cette cam n'attend plus de réponse");
    if (req.body && req.body.accept) { db.prepare("UPDATE plan_events SET status = 'todo', answered_at = ? WHERE id = ?").run(now(), e.id); pushAgency(e.agency_id, { tag: "ok" + e.id, title: `${req.acc.model} a accepté la cam`, body: `${dayWord(e.start_at)} à ${pTime(e.start_at)}${e.snap ? " · " + e.snap : ""}` }).catch(() => {}); return { ok: true }; }
    camGone(e, str(req.body && req.body.reason, 200), readCounter(req.body), req.acc); return { ok: true }; }));
  // empêchement : elle annule une cam calée par l'agence de chatting, avec un motif
  app.post("/api/espace/ev/:id/cant", mauth, wrap(async req => { const e = myEv(req); if (!e.agency_id || e.type !== "cam" || e.status !== "todo") throw fail("Ce rendez-vous ne s'annule pas d'ici : préviens l'agence");
    const why = str(req.body && req.body.reason, 200); if (why.length < 3) throw fail("Écris la raison en quelques mots"); camGone(e, why, readCounter(req.body), req.acc); return { ok: true }; }));
  app.post("/api/espace/custom/:id/cant", mauth, wrap(async req => { if (!hasCustoms()) throw fail("Indisponible"); const id = +String(req.params.id).replace(/^c/, ""), c = db.prepare("SELECT * FROM customs WHERE id = ? AND model_id = ?").get(id, req.acc.model_id);
    if (!c || !["todo", "prod"].includes(c.status)) throw fail("Demande introuvable ou déjà livrée", 404); const why = str(req.body && req.body.reason, 200); if (why.length < 3) throw fail("Écris la raison en quelques mots");
    db.prepare("UPDATE customs SET status = 'cancelled', refuse_reason = ? WHERE id = ?").run(why, c.id); log(c.user_id, "v", `Contenu perso refusé par **${req.acc.model}**`, why);
    alertAll(c.agency_id, { tag: "noc" + c.id, title: `${req.acc.model} ne peut pas faire la vidéo custom`, body: why }); return { ok: true }; }));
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
    const from = parisMs(mon, "00:00"), to = parisMs(addD(mon, 7), "00:00"), models = modelsList(), ev = eventsOf(null, from, to + 4 * 3600e3, true), ids = new Set(models.map(m => m.id));
    const acc = {}; db.prepare("SELECT id, model_id, username, active, last_at FROM model_accounts").all().forEach(a => acc[a.model_id] = a);
    const users = {}; db.prepare("SELECT id, username FROM users").all().forEach(u => users[u.id] = u.username);
    return { now: t, today, day, dayStart: parisMs(day, "00:00"), monday: mon, types: TYPES, slots: Object.fromEntries(Object.entries(SLOTS).map(([k, v]) => [k, v[2]])), founder: (req.realUser || req.user).rk === "founder",
      models: models.map(m => ({ ...m, account: acc[m.id] ? { username: acc[m.id].username, active: !!acc[m.id].active, last_at: acc[m.id].last_at } : null, ...statsOf(m.id, t - 30 * 864e5, t), streak: streakOf(m.id) })),
      avail: Object.fromEntries(models.map(m => [m.id, availOf(m.id, from, to + 4 * 3600e3)])),
      agency: db.prepare("SELECT id, username, label, active, last_at FROM agency_accounts ORDER BY id").all(),
      events: ev.filter(e => ids.has(e.model_id)).map(e => ({ ...e, by: e.agency ? "l'agence de chatting" : users[e.created_by] || null })), all30: statsOf(null, t - 30 * 864e5, t) };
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
  // remet un accès à neuf, comme si personne ne s'était jamais connecté (le mot de passe ne change pas)
  app.post("/api/mplan/account/:mid/reset", auth, admin, founder, wrap(async req => { const mid = +req.params.mid, a = db.prepare("SELECT * FROM model_accounts WHERE model_id = ?").get(mid); if (!a) throw fail("Pas d'accès pour cette modèle", 404);
    const before = { sessions: db.prepare("SELECT COUNT(*) n FROM model_tokens WHERE account_id = ?").get(a.id).n, rappels: db.prepare("SELECT COUNT(*) n FROM model_push WHERE account_id = ?").get(a.id).n, vus: db.prepare("SELECT COUNT(*) n FROM plan_events WHERE model_id = ? AND seen_at IS NOT NULL").get(mid).n, dispos: db.prepare("SELECT COUNT(*) n FROM model_avail WHERE model_id = ?").get(mid).n };
    if (req.body && req.body.confirm === "OK") { db.prepare("DELETE FROM model_tokens WHERE account_id = ?").run(a.id); db.prepare("DELETE FROM model_push WHERE account_id = ?").run(a.id); db.prepare("UPDATE model_accounts SET last_at = NULL WHERE id = ?").run(a.id);
      db.prepare("UPDATE plan_events SET seen_at = NULL WHERE model_id = ? AND status IN ('todo','ask')").run(mid); if (req.body.dispos) db.prepare("DELETE FROM model_avail WHERE model_id = ?").run(mid); }
    return { ok: true, done: !!(req.body && req.body.confirm === "OK"), before }; }));
  app.post("/api/mplan/account/:mid/toggle", auth, admin, founder, wrap(async req => { const a = db.prepare("SELECT * FROM model_accounts WHERE model_id = ?").get(+req.params.mid); if (!a) throw fail("Pas d'accès pour cette modèle", 404);
    const on = a.active ? 0 : 1; db.prepare("UPDATE model_accounts SET active = ? WHERE id = ?").run(on, a.id); if (!on) db.prepare("DELETE FROM model_tokens WHERE account_id = ?").run(a.id); return { ok: true, active: !!on }; }));

  // un live programmé depuis Profils Twizz arrive tout seul dans le planning
  /* ===================== ESPACE DE L'AGENCE DE CHATTING : caler des cams et des customs ===================== */
  const aauth = (req, res, next) => { const tok = req.cookies && req.cookies.st_a, r = tok && db.prepare("SELECT a.*, t.expires_at FROM agency_tokens t JOIN agency_accounts a ON a.id = t.account_id WHERE t.token = ?").get(tok);
    if (!r || r.expires_at < now() || !r.active) return res.status(401).json({ error: "Non connecté" }); req.ag = r; next(); };
  app.post("/api/resa/login", wrap(async (req, res) => {
    const ip = "a" + str(req.headers["x-forwarded-for"] || req.ip, 60).split(",")[0], k = TRY.get(ip) || { n: 0, at: now() }; if (now() - k.at > 15 * 60e3) { k.n = 0; k.at = now(); }
    if (k.n >= 8) throw fail("Trop d'essais : réessaie dans un quart d'heure", 429); k.n++; TRY.set(ip, k);
    const a = db.prepare("SELECT * FROM agency_accounts WHERE lower(username) = ?").get(str(req.body && req.body.username, 40).toLowerCase());
    if (!a || !a.active || !bcrypt.compareSync(String((req.body && req.body.password) || ""), a.pass_hash)) throw fail("Identifiant ou mot de passe incorrect", 401);
    const tok = crypto.randomBytes(32).toString("hex"); db.prepare("INSERT INTO agency_tokens (token, account_id, expires_at) VALUES (?,?,?)").run(tok, a.id, now() + 30 * 864e5); db.prepare("UPDATE agency_accounts SET last_at = ? WHERE id = ?").run(now(), a.id); k.n = 0;
    res.cookie("st_a", tok, { httpOnly: true, sameSite: "lax", secure: !!process.env.RAILWAY_ENVIRONMENT || process.env.NODE_ENV === "production", maxAge: 30 * 864e5, path: "/" }); return { ok: true }; }));
  app.post("/api/resa/logout", (req, res) => { const tok = req.cookies && req.cookies.st_a; if (tok) db.prepare("DELETE FROM agency_tokens WHERE token = ?").run(tok); res.clearCookie("st_a", { path: "/" }); res.json({ ok: true }); });
  const MIN_LEAD = 30 * 60e3, GAP = 10 * 60e3, CAM_DUR = [10, 15, 20, 30, 45, 60];
  // ce qui occupe déjà la modèle (lives et cams à heure fixe), sans aucun détail
  const busyOf = (mid, from, to) => db.prepare("SELECT start_at, dur_min, type FROM plan_events WHERE model_id = ? AND slot IS NULL AND status IN ('todo','ask','done') AND start_at >= ? AND start_at < ?").all(mid, from - 12 * 3600e3, to).map(e => ({ s: e.start_at, e: e.start_at + e.dur_min * 60e3, type: e.type }));
  const camRow = e => ({ id: "e" + e.id, model_id: e.model_id, start_at: e.start_at, date: pDate(e.start_at), time: pTime(e.start_at), dur_min: e.dur_min, snap: e.snap || "", price: e.price, note: e.note || "", reason: e.reason || "", counter_at: e.status === "refused" ? e.counter_at || null : null, handled: !!e.handled_at,
    state: e.status === "ask" ? "ask" : e.status === "refused" ? "refused" : e.status === "cancelled" ? "cancelled" : e.status === "done" ? "done" : e.started_at ? "started" : e.seen_at ? "seen" : "sent" });
  const custRow = c => ({ id: "c" + c.id, model_id: c.model_id, fan: c.fan, duration: c.duration, request: c.request, price: c.price, due_at: c.due_at, due: c.due_at ? pDate(c.due_at) + " " + pTime(c.due_at) : "", created_at: c.created_at, reason: c.refuse_reason || "",
    state: c.status === "cancelled" ? "refused" : ["ready", "delivered"].includes(c.status) ? "ready" : c.status === "prod" ? "prod" : "sent", hasFile: !!c.file, fname: c.fname || "" });
  app.get("/api/resa", aauth, wrap(async req => {
    const t = now(), today = pDate(t), mon = monday(/^\d{4}-\d{2}-\d{2}$/.test(req.query.day || "") ? req.query.day : today), from = parisMs(mon, "00:00"), to = parisMs(addD(mon, 8), "00:00"), models = modelsList();
    const days = Array.from({ length: 7 }, (_, i) => addD(mon, i));
    const grid = {}; models.forEach(m => { const on = new Set(availOf(m.id, from, to)), busy = busyOf(m.id, from, to);
      grid[m.id] = days.map(d => { const d0 = parisMs(d, "00:00"); return HOURS.map(hh => { const s = d0 + hh * 3600e3; return { at: s, on: on.has(s), past: s + 3600e3 <= t, busy: busy.filter(b => b.s < s + 3600e3 && b.e > s).map(b => ({ s: b.s, e: b.e, cam: b.type === "cam" })) }; }); }); });
    let customs = []; if (hasCustoms()) customs = db.prepare("SELECT * FROM customs WHERE agency_id IS NOT NULL AND created_at > ? ORDER BY created_at DESC LIMIT 60").all(t - 45 * 864e5).map(custRow);
    return { now: t, today, monday: mon, days, hours: HOURS, label: req.ag.label || req.ag.username, models, grid, rules: { lead: 30, gap: 10, durs: CAM_DUR }, push: { key: vapidKey(), on: !!db.prepare("SELECT 1 FROM agency_push WHERE account_id = ?").get(req.ag.id) },
      cams: db.prepare("SELECT * FROM plan_events WHERE agency_id IS NOT NULL AND type = 'cam' AND start_at > ? ORDER BY start_at DESC LIMIT 80").all(t - 21 * 864e5).map(camRow), customs }; }));
  app.post("/api/resa/cam", aauth, wrap(async req => {
    const b = req.body || {}, t = now(), mid = +b.model_id, m = modelsList().find(x => x.id === mid); if (!m) throw fail("Modèle inconnue");
    const dur = +b.dur; if (!CAM_DUR.includes(dur)) throw fail("Durée inconnue"); const snap = str(b.snap, 40).replace(/^@/, ""); if (!/^[a-zA-Z0-9._-]{3,40}$/.test(snap)) throw fail("Écris le pseudo Snap du fan");
    const start = Math.round(+b.at / 300e3) * 300e3, end = start + dur * 60e3; if (!(start > 0)) throw fail("Choisis le jour et l'heure");
    if (start < t + MIN_LEAD) throw fail("Trop tard : il faut au moins 30 minutes d'avance"); if (start > t + 15 * 864e5) throw fail("Pas plus de deux semaines à l'avance");
    const clash = busyOf(mid, start - 864e5, end + 864e5).find(x => x.s < end + GAP && x.e + GAP > start); if (clash) throw fail(`Elle est déjà prise de ${pTime(clash.s)} à ${pTime(clash.e)} (10 minutes de pause entre deux rendez-vous)`);
    // dans ses dispos : chaque heure touchée par la cam doit être cochée
    const on = new Set(availOf(mid, start - 3600e3, end)); let inside = true; for (let s = start - (start % 3600e3); s < end; s += 3600e3) if (!on.has(s)) inside = false;
    const price = b.price === "" || b.price == null ? null : Math.max(0, +String(b.price).replace(",", ".") || 0);
    const r = db.prepare("INSERT INTO plan_events (model_id, type, start_at, dur_min, title, note, price, status, created_at, source, snap, agency_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)").run(mid, "cam", start, dur, null, str(b.note, 300) || null, price, inside ? "todo" : "ask", t, "agence", snap, req.ag.id);
    if (b.recal_of) db.prepare("UPDATE plan_events SET handled_at = ? WHERE id = ? AND agency_id IS NOT NULL AND status = 'refused'").run(t, +String(b.recal_of).replace(/^e/, ""));
    const a = accOfModel(mid); if (a) pushTo(a.id, { tag: "cam" + r.lastInsertRowid, title: inside ? "Nouvelle sexcam calée" : "Sexcam proposée : à toi de dire oui", body: `${pDate(start).split("-").reverse().slice(0, 2).join("/")} à ${pTime(start)} · ${dur} minutes` }).catch(() => {});
    return { ok: true, confirmed: inside }; }));
  const refusedCam = id => { const e = db.prepare("SELECT * FROM plan_events WHERE id = ? AND agency_id IS NOT NULL AND status = 'refused'").get(+String(id).replace(/^e/, "")); if (!e) throw fail("Cam introuvable", 404); return e; };
  // elle a proposé un autre horaire : le manager l'accepte, la cam est recalée et confirmée (c'est elle qui l'a choisi)
  app.post("/api/resa/cam/:id/counter", aauth, wrap(async req => { const e = refusedCam(req.params.id), t = now(); if (!e.counter_at || e.handled_at) throw fail("Cette proposition n'est plus valable"); if (e.counter_at < t + 5 * 60e3) throw fail("L'horaire qu'elle proposait est passé");
    const end = e.counter_at + e.dur_min * 60e3, clash = busyOf(e.model_id, e.counter_at - 864e5, end + 864e5).find(x => x.s < end + GAP && x.e + GAP > e.counter_at); if (clash) throw fail(`Entre-temps elle a été prise de ${pTime(clash.s)} à ${pTime(clash.e)}`);
    db.prepare("INSERT INTO plan_events (model_id, type, start_at, dur_min, title, note, price, status, created_at, source, snap, agency_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)").run(e.model_id, "cam", e.counter_at, e.dur_min, null, e.note, e.price, "todo", t, "agence", e.snap, req.ag.id);
    db.prepare("UPDATE plan_events SET handled_at = ? WHERE id = ?").run(t, e.id); const a = accOfModel(e.model_id); if (a) pushTo(a.id, { tag: "ct" + e.id, title: "Ton horaire est accepté", body: `Sexcam ${dayWord(e.counter_at)} à ${pTime(e.counter_at)} · ${e.dur_min} minutes` }).catch(() => {}); return { ok: true }; }));
  app.post("/api/resa/cam/:id/handled", aauth, wrap(async req => { const e = refusedCam(req.params.id); db.prepare("UPDATE plan_events SET handled_at = ? WHERE id = ?").run(now(), e.id); return { ok: true }; }));
  app.post("/api/resa/push", aauth, wrap(async req => { const s = (req.body && req.body.sub) || {}, k = s.keys || {}; if (!/^https:\/\//.test(s.endpoint || "") || !k.p256dh || !k.auth) throw fail("Abonnement invalide");
    db.prepare("INSERT INTO agency_push (account_id, endpoint, p256dh, auth, created_at) VALUES (?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET account_id = excluded.account_id, p256dh = excluded.p256dh, auth = excluded.auth").run(req.ag.id, str(s.endpoint, 800), str(k.p256dh, 300), str(k.auth, 300), now()); return { ok: true }; }));
  app.delete("/api/resa/cam/:id", aauth, wrap(async req => { const e = db.prepare("SELECT * FROM plan_events WHERE id = ? AND agency_id IS NOT NULL").get(+String(req.params.id).replace(/^e/, "")); if (!e || !["todo", "ask"].includes(e.status)) throw fail("Cette cam ne peut plus être annulée", 404);
    db.prepare("UPDATE plan_events SET status = 'cancelled', reason = ? WHERE id = ?").run("Annulée par l'agence de chatting", e.id); const a = accOfModel(e.model_id); if (a && e.status === "todo") pushTo(a.id, { tag: "cx" + e.id, title: "Sexcam annulée", body: `${pTime(e.start_at)} · annulée par l'agence` }).catch(() => {}); return { ok: true }; }));
  app.post("/api/resa/custom", aauth, wrap(async req => { if (!hasCustoms()) throw fail("Indisponible");
    const b = req.body || {}, t = now(), mid = +b.model_id; if (!modelsList().find(x => x.id === mid)) throw fail("Modèle inconnue");
    const fan = str(b.fan, 60); if (fan.length < 2) throw fail("Écris le pseudo du fan"); const request = str(b.request, 1500); if (request.length < 10) throw fail("Écris la consigne (ce que le fan veut voir)");
    const duration = b.duration === "" || b.duration == null ? null : Math.round(+b.duration); if (duration != null && !(duration >= 1 && duration <= 60)) throw fail("Durée entre 1 et 60 minutes");
    const hours = Math.round(+b.delay); if (!(hours >= 24 && hours <= 24 * 21)) throw fail("Délai de livraison : 24 h au moins");
    const price = b.price === "" || b.price == null ? null : Math.max(0, +String(b.price).replace(",", ".") || 0), owner = db.prepare("SELECT id FROM users WHERE role = 'admin' AND grade = 'founder'").get() || db.prepare("SELECT id FROM users WHERE role = 'admin' ORDER BY id").get();
    const r = db.prepare("INSERT INTO customs (user_id, model_id, fan, kind, duration, request, due_at, status, created_at, price, agency_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)").run(owner ? owner.id : 0, mid, fan, "video", duration, request, t + hours * 3600e3, "todo", t, price, req.ag.id);
    const a = accOfModel(mid); if (a) pushTo(a.id, { tag: "cu" + r.lastInsertRowid, title: "Nouvelle demande de vidéo", body: `À livrer avant le ${pDate(t + hours * 3600e3).split("-").reverse().slice(0, 2).join("/")} à ${pTime(t + hours * 3600e3)}` }).catch(() => {});
    return { ok: true }; }));
  app.get("/api/resa/custom/:id/file", aauth, (req, res) => { try { const c = db.prepare("SELECT * FROM customs WHERE id = ? AND agency_id IS NOT NULL").get(+String(req.params.id).replace(/^c/, "")); if (!c || !c.file || !dataDir) return res.status(404).json({ error: "Vidéo pas encore déposée" });
    const f = path.join(dataDir, "studio", path.basename(c.file)); if (!fs.existsSync(f)) return res.status(404).json({ error: "Fichier introuvable" }); res.setHeader("Content-Type", c.mime || "application/octet-stream"); res.setHeader("Content-Disposition", `attachment; filename="${String(c.fname || c.file).replace(/[^\w .-]+/g, "_")}"`); fs.createReadStream(f).pipe(res); } catch (e) { res.status(400).json({ error: e.message }); } });
  // compte de l'agence de chatting : créé par le fondateur
  app.get("/api/mplan/agency", auth, admin, founder, wrap(async () => ({ list: db.prepare("SELECT id, username, label, active, last_at FROM agency_accounts ORDER BY id").all() })));
  app.post("/api/mplan/agency", auth, admin, founder, wrap(async req => { const b = req.body || {}, u = str(b.username, 30).toLowerCase(), pw = String(b.password || "");
    if (!/^[a-z0-9._-]{3,30}$/.test(u)) throw fail("Identifiant : 3 à 30 lettres, chiffres, points ou tirets"); if (pw.length < 8) throw fail("Mot de passe : 8 caractères au moins");
    const ex = db.prepare("SELECT * FROM agency_accounts WHERE lower(username) = ?").get(u), hsh = bcrypt.hashSync(pw, 10);
    if (ex) { db.prepare("UPDATE agency_accounts SET pass_hash = ?, active = 1, label = COALESCE(?, label) WHERE id = ?").run(hsh, str(b.label, 60) || null, ex.id); db.prepare("DELETE FROM agency_tokens WHERE account_id = ?").run(ex.id); }
    else db.prepare("INSERT INTO agency_accounts (username, pass_hash, label, created_at) VALUES (?,?,?,?)").run(u, hsh, str(b.label, 60) || null, now());
    log(req.user.id, "s", `Accès de l'agence de chatting ${ex ? "réinitialisé" : "créé"}`, "Identifiant " + u); return { ok: true, username: u }; }));
  app.post("/api/mplan/agency/:id/toggle", auth, admin, founder, wrap(async req => { const a = db.prepare("SELECT * FROM agency_accounts WHERE id = ?").get(+req.params.id); if (!a) throw fail("Compte introuvable", 404); const on = a.active ? 0 : 1;
    db.prepare("UPDATE agency_accounts SET active = ? WHERE id = ?").run(on, a.id); if (!on) db.prepare("DELETE FROM agency_tokens WHERE account_id = ?").run(a.id); return { ok: true, active: !!on }; }));

  app.locals.mplanLive = (creatorId, startMs, liveId, userId) => { try {
    const c = db.prepare("SELECT model_id FROM twizz_creators WHERE twizz_id = ?").get(String(creatorId)); if (!c || !c.model_id || !startMs) return;
    if (liveId && db.prepare("SELECT 1 FROM plan_events WHERE source = 'twizz' AND source_id = ?").get(String(liveId))) return;
    db.prepare(INS).run(c.model_id, "twizz", startMs, 60, null, null, null, userId || null, now(), "twizz", liveId ? String(liveId) : null, null); } catch (e) {} };
  app.locals.mplanLiveCancel = liveId => { try { db.prepare("UPDATE plan_events SET status = 'cancelled' WHERE source = 'twizz' AND source_id = ?").run(String(liveId)); } catch (e) {} };
  return { eventsOf, remind };
};
