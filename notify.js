// Notifications sur le téléphone (Web Push) + arrivée des chatters (invitations, premier lancement, suivi du lancement)
// - messages privés, mentions, annonces, rappels de shift, renforts, conseils / entraînements, ventes validées
// - un lien d'invitation personnel par compte : le chatter choisit son mot de passe, puis se laisse guider
const crypto = require("crypto");
let webpush = null; try { webpush = require("web-push"); } catch (e) { console.error("web-push absent : pas de notifications"); }

module.exports = function mount(app, db, auth, admin, ctx) {
  const { bcrypt, PROD, gest, planning } = ctx;
  db.exec(`CREATE TABLE IF NOT EXISTS push_subs (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL,
      ua TEXT, standalone INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, last_ok INTEGER, fails INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS push_prefs (user_id INTEGER PRIMARY KEY, prefs TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS push_sent (key TEXT PRIMARY KEY, at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS invites (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, used_at INTEGER, created_by INTEGER);`);
  if (!db.prepare("PRAGMA table_info(users)").all().some(c => c.name === "onboarded_at")) db.exec("ALTER TABLE users ADD COLUMN onboarded_at INTEGER");
  const has = t => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);
  const getSet = k => { const r = db.prepare("SELECT value FROM settings WHERE key = ?").get(k); return r ? r.value : null; };
  const setSet = (k, v) => db.prepare("INSERT INTO settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(k, v);
  const AG = () => { try { return gest.agency(); } catch (e) { return {}; } };
  const parisDate = ms => new Date(ms).toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
  const addDays = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const eur = n => Math.round(n * 100) / 100 + " €";
  const cut = (s, n) => { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };

  /* ===================== WEB PUSH ===================== */
  let VAPID = null;
  if (webpush) {
    try {
      if (process.env.VAPID_PUBLIC && process.env.VAPID_PRIVATE) VAPID = { publicKey: process.env.VAPID_PUBLIC, privateKey: process.env.VAPID_PRIVATE };
      else { VAPID = JSON.parse(getSet("vapid") || "null"); if (!VAPID) { VAPID = webpush.generateVAPIDKeys(); setSet("vapid", JSON.stringify(VAPID)); } }
      webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:contact@stellads.fr", VAPID.publicKey, VAPID.privateKey);
    } catch (e) { console.error("VAPID", e.message); VAPID = null; }
  }
  const KINDS = { dm: "Messages privés", mention: "Mentions dans le chat", announce: "Annonces de #informations", shift: "Rappels de shift", help: "Demandes de renfort", coach: "Conseils et entraînements", twizz: "Paliers de la journée et bilan à 1 h", health: "Alertes si quelque chose casse (Twizz, publications, sauvegarde, disque)", sales: "Ventes validées ou refusées", paid: "Achats des fans (média payé)", studio: "Studio : Snap et contenus perso" };
  const prefsOf = uid => { const r = db.prepare("SELECT prefs FROM push_prefs WHERE user_id = ?").get(uid); let p = {}; try { p = r ? JSON.parse(r.prefs) : {}; } catch (e) {} const o = {}; for (const k in KINDS) o[k] = p[k] !== false; return o; };
  const once = key => { try { db.prepare("INSERT INTO push_sent (key, at) VALUES (?,?)").run(key, Date.now()); return true; } catch (e) { return false; } };
  async function push(uid, kind, payload) {
    if (!webpush || !VAPID || !uid) return 0;
    if (kind && !prefsOf(uid)[kind]) return 0;
    const subs = db.prepare("SELECT * FROM push_subs WHERE user_id = ?").all(uid); let n = 0;
    const body = JSON.stringify({ kind, tag: payload.tag || kind, url: payload.url || "/home", title: payload.title, body: payload.body || "", urgent: !!payload.urgent, inapp: !!payload.inapp });
    await Promise.all(subs.map(async s => {
      try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, { TTL: payload.ttl || 3600, urgency: payload.urgent ? "high" : "normal" });
        db.prepare("UPDATE push_subs SET last_ok = ?, fails = 0 WHERE id = ?").run(Date.now(), s.id); n++; }
      catch (e) { const code = e.statusCode || 0;
        if (code === 404 || code === 410) db.prepare("DELETE FROM push_subs WHERE id = ?").run(s.id);
        else db.prepare("UPDATE push_subs SET fails = fails + 1 WHERE id = ?").run(s.id); }
    }));
    return n;
  }
  const pushMany = (uids, kind, p) => [...new Set(uids)].forEach(u => push(u, kind, p).catch(() => {}));
  const activeIds = (where = "role IN ('chatter','admin')") => db.prepare(`SELECT id FROM users WHERE active = 1 AND deleted_at IS NULL AND ${where}`).all().map(r => r.id);

  app.get("/api/push/key", auth, (req, res) => res.json({ key: VAPID ? VAPID.publicKey : null, kinds: KINDS, prefs: prefsOf(req.user.id),
    devices: db.prepare("SELECT COUNT(*) n FROM push_subs WHERE user_id = ?").get(req.user.id).n }));
  app.post("/api/push/sub", auth, (req, res) => {
    const s = req.body?.sub || {}; if (!s.endpoint || !s.keys || !s.keys.p256dh || !s.keys.auth || !/^https:\/\//.test(s.endpoint)) return res.status(400).json({ error: "Abonnement invalide" });
    db.prepare(`INSERT INTO push_subs (user_id, endpoint, p256dh, auth, ua, standalone, created_at) VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, ua = excluded.ua, standalone = excluded.standalone, fails = 0`)
      .run(req.user.id, String(s.endpoint).slice(0, 800), String(s.keys.p256dh).slice(0, 200), String(s.keys.auth).slice(0, 100), String(req.get("user-agent") || "").slice(0, 200), req.body.standalone ? 1 : 0, Date.now());
    res.json({ ok: true });
  });
  app.post("/api/push/unsub", auth, (req, res) => { db.prepare("DELETE FROM push_subs WHERE endpoint = ? AND user_id = ?").run(String(req.body?.endpoint || ""), req.user.id); res.json({ ok: true }); });
  app.put("/api/push/prefs", auth, (req, res) => { const p = {}; for (const k in KINDS) p[k] = req.body?.[k] !== false;
    db.prepare("INSERT INTO push_prefs (user_id, prefs) VALUES (?,?) ON CONFLICT(user_id) DO UPDATE SET prefs = excluded.prefs").run(req.user.id, JSON.stringify(p)); res.json({ ok: true, prefs: p }); });
  app.post("/api/push/test", auth, async (req, res) => {
    const n = await push(req.user.id, null, { title: "StellADS", body: "Les notifications marchent sur cet appareil ✨", url: "/home", tag: "test" });
    if (!n) return res.status(400).json({ error: "Aucun appareil n'a reçu la notification : réactive-les sur ce téléphone" }); res.json({ ok: true, n });
  });

  /* ---------- déclencheurs (balayage toutes les 5 s, sans renvoyer l'historique au démarrage) ---------- */
  const max = (t, c = "id") => has(t) ? (db.prepare(`SELECT MAX(${c}) m FROM ${t}`).get().m || 0) : 0;
  const C = { msg: max("chat_messages"), help: max("help_requests"), tip: max("team_tips"), asg: max("sim_assignments"), rev: Date.now(), sev: max("sale_events"), cus: max("customs") };
  function chatScan() {
    if (!has("chat_messages")) return;
    const rows = db.prepare(`SELECT m.id, m.channel_id, m.user_id, m.body, m.kind, m.meta, m.thread_root, u.username, u.role u_role, c.kind ch_kind, c.name ch_name, c.slug FROM chat_messages m
      JOIN chat_channels c ON c.id = m.channel_id LEFT JOIN users u ON u.id = m.user_id WHERE m.id > ? AND m.deleted_at IS NULL ORDER BY m.id LIMIT 200`).all(C.msg);
    rows.forEach(m => {
      C.msg = Math.max(C.msg, m.id);
      let meta = {}; try { meta = JSON.parse(m.meta || "{}"); } catch (e) {}
      const txt = m.kind === "voice" ? "🎤 Message vocal" : m.kind === "image" ? "📷 Photo" : m.kind === "poll" ? "📊 Sondage" : m.kind === "sos" ? "🆘 " + cut(m.body, 120) : cut(m.body, 140) || "Nouveau message";
      const url = `/chat?c=${m.channel_id}`, done = new Set([m.user_id]);
      if (m.ch_kind === "dm" && m.user_id) {
        db.prepare("SELECT user_id FROM chat_members WHERE channel_id = ?").all(m.channel_id).forEach(r => { if (done.has(r.user_id)) return; done.add(r.user_id);
          push(r.user_id, "dm", { title: m.username || "Message privé", body: txt, url, tag: "dm-" + m.channel_id }).catch(() => {}); });
      }
      if (m.slug === "informations" && (meta.level === "urgent" || meta.level === "important")) {
        const ids = activeIds("role = 'chatter'").filter(u => !done.has(u)); ids.forEach(u => done.add(u));
        pushMany(ids, "announce", { title: meta.level === "urgent" ? "Annonce urgente" : "Annonce importante", body: (m.username ? m.username + " : " : "") + cut(m.body, 140), url: "/home", tag: "ann-" + m.id, urgent: meta.level === "urgent", ttl: 86400 });
      }
      // un manager écrit dans #formation : les élèves sont prévenus
      if (m.ch_kind === "training" && m.u_role === "admin" && !m.thread_root) {
        const ids = activeIds("role = 'trainee'").filter(u => !done.has(u)); ids.forEach(u => done.add(u));
        pushMany(ids, "announce", { title: `${m.username || "Ton manager"} dans #formation`, body: txt, url, tag: "form-" + m.channel_id });
      }
      (meta.mentions || []).forEach(u => { if (done.has(u)) return; done.add(u);
        push(u, "mention", { title: `${m.username || "Quelqu'un"} t'a mentionné${m.ch_kind === "dm" ? "" : " dans #" + m.ch_name}`, body: txt, url, tag: "men-" + m.channel_id }).catch(() => {}); });
    });
  }
  function otherScan() {
    const now = Date.now();
    if (has("help_requests")) db.prepare("SELECT h.*, m.name model FROM help_requests h JOIN models m ON m.id = h.model_id WHERE h.id > ? AND h.resolved_at IS NULL ORDER BY h.id").all(C.help).forEach(h => {
      C.help = Math.max(C.help, h.id);
      const ids = db.prepare("SELECT DISTINCT user_id FROM clocks WHERE end_at IS NULL AND reinforce = 0").all().map(r => r.user_id).filter(u => u !== h.for_user && u !== h.created_by);
      pushMany(ids, "help", { title: `Renfort demandé pour ${h.model}`, body: "Tu peux la prendre en renfort depuis ton shift.", url: "/planning", tag: "help-" + h.id });
    });
    if (has("team_tips")) db.prepare("SELECT t.*, u.username FROM team_tips t JOIN users u ON u.id = t.leader_id WHERE t.id > ? ORDER BY t.id").all(C.tip).forEach(t => {
      C.tip = Math.max(C.tip, t.id); push(t.recruit_id, "coach", { title: `Conseil de ${t.username}`, body: cut(t.text, 140), url: "/home", tag: "tip-" + t.id }).catch(() => {}); });
    if (has("sim_assignments")) db.prepare("SELECT a.*, u.username FROM sim_assignments a LEFT JOIN users u ON u.id = a.created_by WHERE a.id > ? ORDER BY a.id").all(C.asg).forEach(a => {
      C.asg = Math.max(C.asg, a.id); push(a.user_id, "coach", { title: "Nouvel entraînement à faire", body: `${a.username || "Ton manager"} t'assigne une simulation · objectif ${a.goal}`, url: "/app", tag: "asg-" + a.id }).catch(() => {}); });
    // vente déclarée pour un chatter par un manager, ou transférée d'un chatter à un autre
    if (has("sale_events")) db.prepare("SELECT e.*, u.username who, s.amount, m.name model FROM sale_events e LEFT JOIN users u ON u.id = e.by_id LEFT JOIN sales s ON s.id = e.sale_id LEFT JOIN models m ON m.id = s.model_id WHERE e.id > ? AND e.to_user IS NOT NULL ORDER BY e.id").all(C.sev).forEach(e => {
      C.sev = Math.max(C.sev, e.id); const amt = e.amount != null ? eur(e.amount) : "";
      if (e.action === "declared") push(e.to_user, "sales", { title: `${e.who || "Un manager"} a déclaré une vente pour toi`, body: `${amt}${e.model ? " · " + e.model : ""} · en attente de validation`, url: "/ventes", tag: "sale-" + e.sale_id }).catch(() => {});
      if (e.action === "edited") { push(e.to_user, "sales", { title: "Une vente t'a été attribuée", body: `${amt}${e.model ? " · " + e.model : ""} · par ${e.who || "un manager"}`, url: "/ventes", tag: "sale-" + e.sale_id }).catch(() => {});
        if (e.from_user) { const to = db.prepare("SELECT username FROM users WHERE id = ?").get(e.to_user); push(e.from_user, "sales", { title: `Vente transférée à ${to ? to.username : "un autre chatter"}`, body: `${amt}${e.model ? " · " + e.model : ""} · par ${e.who || "un manager"}`, url: "/ventes", tag: "sale-" + e.sale_id }).catch(() => {}); } }
    });
    if (has("sales")) { db.prepare("SELECT s.id, s.user_id, s.amount, s.com_amount, s.com_reason, s.status, s.reason, s.reviewed_at, m.name model FROM sales s JOIN models m ON m.id = s.model_id WHERE s.reviewed_at > ? AND s.status IN ('validated','refused') ORDER BY s.reviewed_at").all(C.rev).forEach(s => {
      C.rev = Math.max(C.rev, s.reviewed_at); if (!once("sale:" + s.id + ":" + s.status)) return;
      // vente Twizz automatique : le chatter vient déjà d'être prévenu de l'achat (nom du fan, lien vers la conversation), pas de seconde notification
      try { if (s.status === "validated" && has("paid_notifs") && db.prepare("SELECT 1 FROM paid_notifs p JOIN twizz_tx t ON t.id = p.tx_id WHERE t.sale_id = ? AND p.user_id = ?").get(s.id, s.user_id)) return; } catch (e) {}
      push(s.user_id, "sales", s.status === "validated" && s.com_amount != null ? { title: s.com_amount > 0 ? `Vente validée · ${eur(s.com_amount)} pour toi` : "Vente validée · hors commission", body: `${s.model} · ${eur(s.amount)} au CA${s.com_reason ? " · " + cut(s.com_reason, 90) : ""}`, url: "/ventes", tag: "sale-" + s.id }
        : s.status === "validated" ? { title: `Vente validée · +${eur(s.amount)}`, body: `${s.model} · elle compte dans ta paie`, url: "/ventes", tag: "sale-" + s.id }
        : { title: "Vente refusée", body: `${s.model} · ${eur(s.amount)}${s.reason ? " · " + cut(s.reason, 90) : ""}`, url: "/ventes", tag: "sale-" + s.id }).catch(() => {}); }); }
  }
  // Studio : nouvelle demande → les managers ; contenu prêt ou Snap fait → le chatter qui l'a demandé
  function studioScan() {
    if (!has("customs")) return; const now = Date.now();
    db.prepare("SELECT c.*, u.username, m.name model FROM customs c JOIN users u ON u.id = c.user_id JOIN models m ON m.id = c.model_id WHERE c.id > ? ORDER BY c.id").all(C.cus).forEach(c => {
      C.cus = Math.max(C.cus, c.id); if (!once("cus:" + c.id + ":new")) return;
      const ids = activeIds("role = 'admin' AND COALESCE(grade, '') <> 'assistant'").filter(u => u !== c.user_id), price = c.price != null ? " · " + eur(c.price) : "";
      pushMany(ids, "studio", c.kind === "snap"
        ? { title: `Nouveau Snap · ${c.model}`, body: `${c.fan}${price} · envoyé par ${c.username}`, url: "/studio", tag: "cus-" + c.id }
        : { title: `Contenu perso à faire · ${c.model}`, body: `@${c.fan}${price} · ${cut(c.request, 90)}`, url: "/studio", tag: "cus-" + c.id, urgent: !!c.urgent });
    });
    db.prepare("SELECT c.*, m.name model FROM customs c JOIN models m ON m.id = c.model_id WHERE (c.status = 'ready' AND c.ready_at > ?) OR (c.kind = 'snap' AND c.status = 'delivered' AND c.delivered_at > ?)").all(now - 15 * 60e3, now - 15 * 60e3).forEach(c => {
      if (!once("cus:" + c.id + ":" + c.status)) return;
      push(c.user_id, "studio", c.kind === "snap" ? { title: `Snap fait · ${c.model}`, body: `Le Studio s'est occupé de ${c.fan}`, url: "/ventes", tag: "cus-" + c.id }
        : { title: `Contenu perso prêt pour @${c.fan}`, body: `${c.model} · télécharge-le et envoie-le au fan`, url: "/ventes", tag: "cus-" + c.id }).catch(() => {});
    });
  }
  // rappels de shift : X minutes avant, puis si le shift a commencé sans pointage
  function shiftScan() {
    try {
      const now = Date.now(), today = parisDate(now), a = AG(), rem = Math.max(5, +a.reminder || 30), thr = +a.missedAlert || 10;
      planning.decorate(db.prepare(`${planning.SHIFT_SQL} WHERE s.date BETWEEN ? AND ?`).all(addDays(today, -1), addDays(today, 1))).forEach(s => {
        const left = (s.start_ms - now) / 60000;
        if (s.state === "future" && left <= rem && left > 0 && once("shiftrem:" + s.id)) push(s.user_id, "shift", { title: `Ton shift commence dans ${Math.round(left)} min`, body: `${s.model_name} · ${s.start}–${s.end}`, url: "/home", tag: "shift-" + s.id });
        if (s.state === "missing" && s.late >= thr && s.late < 180 && once("shiftmiss:" + s.id)) push(s.user_id, "shift", { title: "Tu n'as pas pointé ton shift", body: `${s.model_name} · commencé à ${s.start}, il y a ${s.late} min`, url: "/home", tag: "shift-" + s.id, urgent: true });
      });
    } catch (e) { console.error("rappels shift", e.message); }
  }
  /* ===================== SURVEILLANCE DU FONDATEUR ===================== */
  // règles réglables dans Réglages fondateur → Surveillance ; tout ce qui sonne est gardé dans un journal
  db.exec("CREATE TABLE IF NOT EXISTS watch_log (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, rule TEXT NOT NULL, title TEXT NOT NULL, body TEXT, sent INTEGER NOT NULL DEFAULT 0)");
  const WDEF = { paliers: { on: true }, recap: { on: true }, sync: { on: true, min: 30 }, code: { on: true }, pub: { on: true }, backup: { on: true }, disk: { on: true, mb: 400 },
    slow: { on: true, min: 15, pct: 50, act: 4 }, lost: { on: true, h: 2, n: 5 }, refund: { on: true } };
  const WCFG = () => { let c = {}; try { c = JSON.parse(getSet("watch_cfg") || "{}"); } catch (e) {} const o = {}; for (const k in WDEF) o[k] = { ...WDEF[k], ...(c[k] || {}) }; return o; };
  const founders = () => db.prepare("SELECT id FROM users WHERE active = 1 AND deleted_at IS NULL AND grade = 'founder'").all().map(r => r.id);
  const SALE_RULES = ["paliers", "recap", "refund"];
  function wAlert(rule, title, body, tag, url) {
    const on = rule === "test" || !!(WCFG()[rule] || {}).on, to = founders();
    db.prepare("INSERT INTO watch_log (at, rule, title, body, sent) VALUES (?,?,?,?,?)").run(Date.now(), rule, title, body || "", on && to.length ? 1 : 0);
    db.prepare("DELETE FROM watch_log WHERE id NOT IN (SELECT id FROM watch_log ORDER BY id DESC LIMIT 500)").run();
    if (on && to.length) pushMany(to, SALE_RULES.includes(rule) ? "twizz" : "health", { title, body, url: url || (SALE_RULES.includes(rule) ? "/home" : "/fondateur"), tag, urgent: !SALE_RULES.includes(rule) });
  }
  const founderOnly = (req, res, next) => req.user.rk === "founder" ? next() : res.status(403).json({ error: "Réservé au fondateur" });
  app.get("/api/admin/watch", auth, founderOnly, (req, res) => res.json({ cfg: WCFG(), chat: CW, log: db.prepare("SELECT * FROM watch_log ORDER BY id DESC LIMIT 100").all() }));
  app.put("/api/admin/watch", auth, founderOnly, (req, res) => {
    const b = req.body || {}, cur = WCFG(), num = (v, lo, hi, d) => { v = +v; return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
    for (const k in WDEF) { const x = b[k] || {}; if (typeof x.on === "boolean") cur[k].on = x.on; }
    const L = { sync: { min: [10, 240] }, disk: { mb: [100, 5000] }, slow: { min: [5, 120], pct: [10, 100], act: [1, 50] }, lost: { h: [1, 24], n: [1, 100] } };
    for (const k in L) for (const f in L[k]) if (b[k] && b[k][f] != null) cur[k][f] = num(b[k][f], L[k][f][0], L[k][f][1], cur[k][f]);
    setSet("watch_cfg", JSON.stringify(cur)); res.json({ ok: true, cfg: cur });
  });
  app.post("/api/admin/watch/test", auth, founderOnly, (req, res) => { wAlert("test", "🔔 Test de la surveillance", "Les alertes de la surveillance arrivent bien sur ce téléphone", "w-test"); res.json({ ok: true }); });

  // ventes Twizz : paliers de la journée (1 h → 1 h), remboursements, bilan à 1 h
  C.tx = Date.now();
  const frE = n => (Math.round(n * 100) / 100).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
  const frR = n => Math.round(n).toLocaleString("fr-FR") + " €";
  const bDay = ms => parisDate(ms - 3600e3);   // une journée va de 1 h à 1 h (heure de Paris)
  const PAL = [100, 250, 400, 600, 800, 1000, 1500, 2000];
  const dayRows = d => db.prepare(`SELECT t.net, t.at, m.name model FROM twizz_tx t LEFT JOIN models m ON m.id = t.model_id WHERE t.refund = 0 AND t.net > 0 AND t.at >= ? AND t.at < ?`)
    .all(Date.parse(d + "T00:00:00Z") - 2 * 3600e3, Date.parse(d + "T00:00:00Z") + 30 * 3600e3).filter(r => bDay(r.at) === d);
  function twizzScan() {
    if (!has("twizz_tx")) return;
    const m = db.prepare("SELECT MAX(seen_at) m FROM twizz_tx").get().m || 0; if (m <= C.tx) return; const from = C.tx; C.tx = m;
    // remboursements lus depuis le dernier passage
    db.prepare(`SELECT t.id, t.net, t.type, t.at, t.fan_name, m.name model FROM twizz_tx t LEFT JOIN models m ON m.id = t.model_id WHERE t.refund = 1 AND t.seen_at > ? AND t.seen_at <= ? AND t.at > ?`)
      .all(from, m, Date.now() - 3 * 864e5).forEach(r => { if (once("w-rf:" + r.id)) wAlert("refund", `↩️ Remboursement · ${r.model || "Twizz"}`, `${frE(Math.abs(r.net))}${r.fan_name ? " · " + cut(r.fan_name, 40) : ""}`, "rf-" + r.id); });
    const d = bDay(Date.now()), tot = dayRows(d).reduce((t, r) => t + r.net, 0), hit = PAL.filter(p => tot >= p); if (!hit.length) return;
    const fresh = hit.filter(p => once(`pal:${d}:${p}`)); if (!fresh.length) return;   // plusieurs paliers d'un coup : une seule alerte, la plus haute
    const p = fresh[fresh.length - 1], msg = { 100: "La journée est lancée", 250: "🐴 Le cheval est sorti", 400: "Grosse journée en route", 600: "👑 Journée de roi" }[p] || "Ça ne s'arrête plus";
    wAlert("paliers", `Palier ${frR(p)} passé · ${frE(tot)}`, msg, `pal-${d}-${p}`);
  }
  function recapScan() {
    if (!has("twizz_tx")) return;
    const hm = new Date().toLocaleTimeString("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hour12: false });
    if (hm < "01:00" || hm > "01:20") return;
    const d = bDay(Date.now() - 2 * 3600e3); if (!once("recap:" + d)) return;   // la journée qui vient de finir
    const L = dayRows(d), tot = L.reduce((t, r) => t + r.net, 0), by = {}; L.forEach(r => { by[r.model || "?"] = (by[r.model || "?"] || 0) + r.net; });
    const top = Object.entries(by).sort((x, y) => y[1] - x[1])[0];
    let best = 0; for (let k = 1; k <= 31; k++) { const dk = parisDate(Date.parse(d + "T12:00:00Z") - k * 864e5); if (dk.slice(0, 7) !== d.slice(0, 7)) break; best = Math.max(best, dayRows(dk).reduce((t, r) => t + r.net, 0)); }
    const body = !L.length ? "Journée calme : aucune vente" : [top ? `Meilleure modèle : ${top[0]} (${frE(top[1])})` : "", tot > best && best > 0 ? "🏆 Record du mois battu" : ""].filter(Boolean).join(" · ");
    wAlert("recap", `Ta journée : ${frE(tot)} · ${L.length} vente${L.length > 1 ? "s" : ""}`, body, "recap-" + d);
  }
  setInterval(() => { try { recapScan(); } catch (e) { console.error("notifications bilan", e.message); } }, 60e3).unref();

  // quelque chose casse : le fondateur est prévenu, et quand ça repart
  const HS = (() => { try { return JSON.parse(getSet("health_state") || "{}"); } catch (e) { return {}; } })();
  const hsSave = () => setSet("health_state", JSON.stringify(HS));
  const SG = k => { const v = getSet(k); try { return JSON.parse(v); } catch (e) { return v; } };
  function healthScan() {
    const now = Date.now(), fs = require("fs"), path = require("path"), W = WCFG();
    const st = SG("twizz_status");
    if (st && st.lastSync) {
      const down = now - st.lastSync > W.sync.min * 60e3;
      if (down && !HS.sync) { HS.sync = now; hsSave(); wAlert("sync", "⚠️ Synchro Twizz bloquée", (st.error ? cut(st.error, 120) : `Aucune mise à jour des ventes depuis plus de ${W.sync.min} minutes`) + " · Ouvre Réglages fondateur", "h-sync"); }
      else if (!down && HS.sync) { const m = Math.round((now - HS.sync) / 60e3) + W.sync.min; delete HS.sync; hsSave(); wAlert("sync", "✅ Synchro Twizz rétablie", `Les ventes remontent de nouveau (coupure d'environ ${m} min)`, "h-sync"); }
    }
    db.prepare("SELECT key, value FROM settings WHERE key LIKE 'twizz_pub_ch:%'").all().forEach(r => { let c = null; try { c = JSON.parse(r.value); } catch (e) {}
      if (c && c.exp > now && c.id && once("h-code:" + c.id)) { const cid = r.key.slice(13), cr = has("twizz_creators") ? db.prepare("SELECT t.label, m.name model FROM twizz_creators t LEFT JOIN models m ON m.id = t.model_id WHERE t.twizz_id = ?").get(cid) : null;
        wAlert("code", "🔐 Code de sécurité Twizz demandé", `${cr ? (cr.model || cr.label || "Une modèle") : "Une modèle"} : Twizz a envoyé un code par mail${c.email ? " à " + c.email : ""}. Entre-le dans Contenu (valable quelques minutes)`, "h-code-" + cid, "/publications"); } });
    if (!HS.init) { if (has("twizz_posts")) db.prepare("SELECT id, error FROM twizz_posts WHERE status = 'failed'").all().forEach(p => once("h-post:" + p.id + ":" + (p.error || "").slice(0, 40)));
      if (has("twizz_pres")) db.prepare("SELECT id, error FROM twizz_pres WHERE status = 'failed'").all().forEach(p => once("h-pres:" + p.id + ":" + (p.error || "").slice(0, 40))); HS.init = 1; hsSave(); }   // les échecs d'avant ne sonnent pas
    if (has("twizz_posts")) db.prepare("SELECT id, error FROM twizz_posts WHERE status = 'failed'").all().forEach(p => { if (once("h-post:" + p.id + ":" + (p.error || "").slice(0, 40)))
      wAlert("pub", "❌ Publication du feed en échec", cut(p.error || "Erreur inconnue", 140) + " · Ouvre Contenu", "h-post-" + p.id, "/publications"); });
    if (has("twizz_pres")) db.prepare("SELECT id, error FROM twizz_pres WHERE status = 'failed'").all().forEach(p => { if (once("h-pres:" + p.id + ":" + (p.error || "").slice(0, 40)))
      wAlert("pub", "❌ Vidéo de présentation en échec", cut(p.error || "Erreur inconnue", 140) + " · Ouvre Contenu", "h-pres-" + p.id, "/publications"); });
    const hm = new Date(now).toLocaleTimeString("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hour12: false }), today = parisDate(now);
    let dataDir = null; try { const f = db.prepare("PRAGMA database_list").all()[0].file; if (f) dataDir = path.dirname(f); } catch (e) {}
    if (dataDir && hm >= "06:00" && hm <= "07:00" && once("h-bk-check:" + today)) {
      let ok = false; try { ok = fs.readdirSync(path.join(dataDir, "backups")).some(f => f.includes(today)); } catch (e) {}
      if (!ok) wAlert("backup", "💾 Pas de sauvegarde cette nuit", "La copie de la nuit n'a pas été faite. Ouvre Réglages fondateur → Les sauvegardes", "h-bk");
    }
    if (dataDir && fs.statfsSync) { try { const f = fs.statfsSync(dataDir), free = f.bavail * f.bsize;
      if (free < W.disk.mb * 1e6 && once("h-disk:" + today)) wAlert("disk", "💽 Disque du site presque plein", `Il reste ${Math.round(free / 1e6)} Mo. Les envois de photos et les sauvegardes vont échouer`, "h-disk"); } catch (e) {} }
  }
  setTimeout(() => { try { healthScan(); } catch (e) {} }, 90e3).unref();
  setInterval(() => { try { healthScan(); } catch (e) { console.error("surveillance", e.message); } }, 120e3).unref();

  // les chatteurs : réponses trop lentes, fans laissés sans réponse (conversations relues sur Twizz toutes les 5 min)
  const CW = { at: null, models: [] };   // dernier passage, pour la page Surveillance
  async function chatWatch() {
    const W = WCFG(); if (!W.slow.on && !W.lost.on) return; const seen = [];
    const look = app.locals.watchConvs, list = app.locals.watchCreators; if (!look || !list) return;
    const now = Date.now();
    for (const cr of list()) {
      let L = []; try { L = await look(cr.id); } catch (e) { seen.push({ name: cr.model || cr.label, error: cut(e.message, 120) }); continue; }
      const name = cr.model || cr.label || "Une modèle", at = c => Date.parse(c.last && c.last.at) || 0;
      const act = L.filter(c => c.fan && c.fan.id && at(c) > now - 6 * 3600e3), wait = act.filter(c => c.last.fromFan && now - at(c) > W.slow.min * 60e3);
      if (W.slow.on && act.length >= W.slow.act && wait.length * 100 >= act.length * W.slow.pct) {
        const k = "w-slow:" + cr.id + ":" + Math.floor(now / 3600e3); const avg = Math.round(wait.reduce((t, c) => t + (now - at(c)), 0) / wait.length / 60e3);
        if (once(k)) wAlert("slow", `⏱ Réponses lentes chez ${name}`, `${wait.length} fan${wait.length > 1 ? "s" : ""} sur ${act.length} attendent depuis plus de ${W.slow.min} min · attente moyenne ${avg} min`, "w-slow-" + cr.id, "/messagerie");
      }
      const lost = L.filter(c => c.fan && c.fan.id && c.last.fromFan && now - at(c) > W.lost.h * 3600e3 && now - at(c) < 48 * 3600e3);
      if (W.lost.on && lost.length >= W.lost.n && once("w-lost:" + cr.id + ":" + Math.floor(now / (3 * 3600e3))))
        wAlert("lost", `🫥 Fans sans réponse chez ${name}`, `${lost.length} fan${lost.length > 1 ? "s" : ""} attendent depuis plus de ${W.lost.h} h${lost.length ? " · dont " + lost.slice(0, 3).map(c => cut(c.fan.name || "Fan", 20)).join(", ") : ""}`, "w-lost-" + cr.id, "/messagerie");
      seen.push({ name, convs: L.length, active: act.length, waiting: wait.length, lost: lost.length });
      await new Promise(r => setTimeout(r, 1500));
    }
    CW.at = Date.now(); CW.models = seen;
  }
  let cwBusy = false; setTimeout(() => { cwBusy = true; chatWatch().catch(e => console.error("surveillance chat", e.message)).finally(() => { cwBusy = false; }); }, 60e3).unref(); setInterval(() => { if (cwBusy) return; cwBusy = true; chatWatch().catch(e => console.error("surveillance chat", e.message)).finally(() => { cwBusy = false; }); }, 5 * 60e3).unref();
  setInterval(() => { try { recapScan(); } catch (e) { console.error("notifications bilan", e.message); } }, 60e3).unref();
  setInterval(() => { try { twizzScan(); } catch (e) { console.error("notifications twizz", e.message); } try { chatScan(); otherScan(); } catch (e) { console.error("notifications", e.message); } try { studioScan(); } catch (e) { console.error("notifications studio", e.message); } }, 5000).unref();
  setInterval(shiftScan, 60e3).unref();
  setInterval(() => { try { db.prepare("DELETE FROM push_sent WHERE at < ?").run(Date.now() - 14 * 864e5); db.prepare("DELETE FROM push_subs WHERE fails >= 15").run(); } catch (e) {} }, 6 * 3600e3).unref();

  /* ===================== INVITATIONS ===================== */
  const INV_DAYS = 7;
  function newInvite(uid, by) {
    db.prepare("DELETE FROM invites WHERE user_id = ? AND used_at IS NULL").run(uid);
    const t = crypto.randomBytes(18).toString("base64url");
    db.prepare("INSERT INTO invites (token, user_id, created_at, expires_at, created_by) VALUES (?,?,?,?,?)").run(t, uid, Date.now(), Date.now() + INV_DAYS * 864e5, by || null);
    return t;
  }
  const base = req => (PROD ? "https://" : req.protocol + "://") + req.get("host");
  const canInvite = req => ["founder", "manager"].includes(req.user.rk);
  app.post("/api/admin/invites/bulk", auth, admin, (req, res) => {
    if (!canInvite(req)) return res.status(403).json({ error: "Réservé au Fondateur et aux managers" });
    const role = req.body?.role === "trainee" ? "trainee" : "chatter";
    const lines = String(req.body?.names || "").split(/[\n,;]+/).map(s => s.trim().replace(/^@/, "")).filter(Boolean).slice(0, 200);
    if (!lines.length) return res.status(400).json({ error: "Colle au moins un pseudo" });
    const models = (Array.isArray(req.body?.models) ? req.body.models : []).map(Number).filter(id => db.prepare("SELECT 1 FROM models WHERE id = ?").get(id));
    const team = req.body?.team ? parseInt(req.body.team, 10) : null, tl = team ? db.prepare("SELECT id FROM users WHERE id = ? AND grade = 'tl' AND active = 1").get(team) : null;
    const out = [], seen = new Set();
    db.exec("BEGIN");
    try {
      for (const raw of lines) {
        const username = raw.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, ".").replace(/[^\w.\-]/g, "").toLowerCase().slice(0, 30);
        if (username.length < 3) { out.push({ input: raw, error: "Pseudo trop court (3 caractères minimum)" }); continue; }
        if (seen.has(username.toLowerCase())) { out.push({ input: raw, username, error: "En double dans la liste" }); continue; } seen.add(username.toLowerCase());
        const ex = db.prepare("SELECT id, active, deleted_at FROM users WHERE username = ? COLLATE NOCASE").get(username);
        if (ex) { out.push({ input: raw, username, error: ex.deleted_at ? "Ancien compte supprimé" : "Ce compte existe déjà", existing: ex.deleted_at ? null : ex.id }); continue; }
        const uid = db.prepare("INSERT INTO users (username, pass_hash, role, created_at, team_lead) VALUES (?,?,?,?,?)").run(username, "!", role, Date.now(), role === "chatter" && tl ? tl.id : null).lastInsertRowid;
        models.forEach(m => db.prepare("INSERT OR IGNORE INTO user_models (user_id, model_id) VALUES (?,?)").run(uid, m));
        const t = newInvite(uid, req.user.id); out.push({ input: raw, username, id: uid, link: `${base(req)}/bienvenue?t=${t}` });
      }
      db.exec("COMMIT");
    } catch (e) { db.exec("ROLLBACK"); console.error("invitations", e.message); return res.status(500).json({ error: "Impossible de créer les comptes" }); }
    const n = out.filter(x => x.link).length;
    if (n) gest.log(req.user.id, "a", `a créé **${n} compte${n > 1 ? "s" : ""}** avec un lien d'invitation`, out.filter(x => x.link).map(x => x.username).join(", ").slice(0, 200));
    res.json({ results: out, days: INV_DAYS });
  });
  app.post("/api/admin/invites/:id", auth, admin, (req, res) => {
    if (!canInvite(req)) return res.status(403).json({ error: "Réservé au Fondateur et aux managers" });
    const u = db.prepare("SELECT id, username, role, grade FROM users WHERE id = ? AND deleted_at IS NULL").get(parseInt(req.params.id, 10));
    if (!u) return res.status(404).json({ error: "Compte introuvable" });
    if (u.grade === "founder" || (u.role === "admin" && req.user.rk !== "founder")) return res.status(403).json({ error: "Seul le Fondateur peut inviter un manager" });
    res.json({ username: u.username, link: `${base(req)}/bienvenue?t=${newInvite(u.id, req.user.id)}`, days: INV_DAYS });
  });
  // public : ouvrir un lien d'invitation
  const invOf = t => db.prepare("SELECT i.*, u.username, u.role, u.active, u.deleted_at FROM invites i JOIN users u ON u.id = i.user_id WHERE i.token = ?").get(String(t || ""));
  const tries = new Map();
  app.get("/api/invite/:t", (req, res) => {
    const i = invOf(req.params.t);
    if (!i || i.deleted_at || !i.active) return res.status(404).json({ error: "Ce lien d'invitation n'existe pas ou n'est plus valable" });
    if (i.used_at) return res.status(410).json({ error: "Ce lien a déjà servi : connecte-toi avec ton mot de passe", used: true, username: i.username });
    if (i.expires_at < Date.now()) return res.status(410).json({ error: "Ce lien a expiré : demande-en un nouveau à ton manager", expired: true });
    res.json({ username: i.username, role: i.role });
  });
  app.post("/api/invite/:t", (req, res) => {
    const ip = req.ip, a = tries.get(ip) || { n: 0, t: Date.now() }; if (Date.now() - a.t > 15 * 60e3) { a.n = 0; a.t = Date.now(); } a.n++; tries.set(ip, a);
    if (a.n > 20) return res.status(429).json({ error: "Trop de tentatives, réessaie dans 15 minutes" });
    const i = invOf(req.params.t);
    if (!i || i.deleted_at || !i.active || i.used_at || i.expires_at < Date.now()) return res.status(410).json({ error: "Ce lien n'est plus valable : demande-en un nouveau à ton manager" });
    const pw = String(req.body?.password || "");
    if (pw.length < 8) return res.status(400).json({ error: "Ton mot de passe doit faire au moins 8 caractères" });
    if (pw.toLowerCase() === i.username.toLowerCase()) return res.status(400).json({ error: "Choisis un mot de passe différent de ton pseudo" });
    db.prepare("UPDATE users SET pass_hash = ? WHERE id = ?").run(bcrypt.hashSync(pw, 10), i.user_id);
    db.prepare("UPDATE invites SET used_at = ? WHERE token = ?").run(Date.now(), i.token);
    db.prepare("DELETE FROM tokens WHERE user_id = ?").run(i.user_id);
    const token = crypto.randomBytes(32).toString("hex"), ttl = 30 * 24 * 3600e3;
    db.prepare("INSERT INTO tokens VALUES (?,?,?)").run(token, i.user_id, Date.now() + ttl);
    res.cookie("tok", token, { httpOnly: true, sameSite: "lax", secure: PROD, maxAge: ttl });
    gest.log(i.user_id, "a", `**${i.username}** a activé son compte`, "Lien d'invitation");
    res.json({ ok: true, role: i.role });
  });

  /* ===================== COMPTES FORMATION EXPRESS (sessions d'entretien) ===================== */
  // un lien (ou QR code) valable quelques heures : chaque candidat crée lui-même son compte élève avec son prénom
  db.exec("CREATE TABLE IF NOT EXISTS signup_sessions (token TEXT PRIMARY KEY, created_by INTEGER, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, max INTEGER NOT NULL, closed_at INTEGER)");
  if (!db.prepare("PRAGMA table_info(users)").all().some(c => c.name === "signup_session")) db.exec("ALTER TABLE users ADD COLUMN signup_session TEXT");
  const sessOf = t => db.prepare("SELECT * FROM signup_sessions WHERE token = ?").get(String(t || ""));
  const sessUsers = t => db.prepare("SELECT id, username, created_at FROM users WHERE signup_session = ? ORDER BY created_at DESC").all(t);
  const sessView = (req, x) => { const users = sessUsers(x.token); return { token: x.token, link: `${base(req)}/rejoindre?t=${x.token}`, expiresAt: x.expires_at, max: x.max, closed: !!x.closed_at || x.expires_at < Date.now(), users }; };
  app.post("/api/admin/trainee-sessions", auth, admin, (req, res) => {
    if (!canInvite(req)) return res.status(403).json({ error: "Réservé au Fondateur et aux managers" });
    const hours = Math.max(1, Math.min(12, parseInt(req.body?.hours, 10) || 3)), max = Math.max(1, Math.min(60, parseInt(req.body?.max, 10) || 25));
    const t = crypto.randomBytes(9).toString("base64url"), now = Date.now();
    db.prepare("INSERT INTO signup_sessions (token, created_by, created_at, expires_at, max) VALUES (?,?,?,?,?)").run(t, req.user.id, now, now + hours * 3.6e6, max);
    gest.log(req.user.id, "a", "a ouvert une session de comptes formation", `${max} comptes max · ${hours} h`);
    res.json(sessView(req, sessOf(t)));
  });
  app.get("/api/admin/trainee-sessions", auth, admin, (req, res) => {
    const x = db.prepare("SELECT * FROM signup_sessions WHERE closed_at IS NULL AND expires_at > ? ORDER BY created_at DESC LIMIT 1").get(Date.now());
    res.json({ session: x ? sessView(req, x) : null });
  });
  app.get("/api/admin/trainee-sessions/:t", auth, admin, (req, res) => { const x = sessOf(req.params.t); if (!x) return res.status(404).json({ error: "Session introuvable" }); res.json(sessView(req, x)); });
  app.post("/api/admin/trainee-sessions/:t/close", auth, admin, (req, res) => { db.prepare("UPDATE signup_sessions SET closed_at = ? WHERE token = ? AND closed_at IS NULL").run(Date.now(), String(req.params.t)); res.json({ ok: true }); });
  app.get("/api/admin/trainee-sessions/:t/qr.svg", auth, admin, (req, res) => {
    const x = sessOf(req.params.t); if (!x) return res.status(404).end();
    require("qrcode").toString(`${base(req)}/rejoindre?t=${x.token}`, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#0a0a0a", light: "#00000000" } }, (e, svg) => { if (e) return res.status(500).end(); res.type("image/svg+xml").send(svg); });
  });
  // public : rejoindre une session
  const jtries = new Map();
  app.get("/api/join/:t", (req, res) => {
    const x = sessOf(req.params.t); if (!x || x.closed_at || x.expires_at < Date.now()) return res.status(410).json({ error: "Ce lien n'est plus valable : demande-en un nouveau au recruteur" });
    const n = sessUsers(x.token).length; if (n >= x.max) return res.status(410).json({ error: "Toutes les places de cette session sont prises : préviens le recruteur" });
    res.json({ ok: true, left: x.max - n });
  });
  app.post("/api/join/:t", (req, res) => {
    const ip = req.ip, k = ip + ":" + req.params.t, a = jtries.get(k) || 0; if (a >= 4) return res.status(429).json({ error: "Trop de comptes créés depuis cet appareil" });
    const x = sessOf(req.params.t); if (!x || x.closed_at || x.expires_at < Date.now()) return res.status(410).json({ error: "Ce lien n'est plus valable : demande-en un nouveau au recruteur" });
    if (sessUsers(x.token).length >= x.max) return res.status(410).json({ error: "Toutes les places de cette session sont prises" });
    const first = String(req.body?.firstName || "").trim().slice(0, 40), pw = String(req.body?.password || "");
    if (first.length < 2) return res.status(400).json({ error: "Indique ton prénom" });
    if (pw.length < 8) return res.status(400).json({ error: "Ton mot de passe doit faire au moins 8 caractères" });
    let b0 = first.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 20); if (b0.length < 3) b0 = (b0 + "chat").slice(0, 8);
    let username = b0, n = 1; while (db.prepare("SELECT 1 FROM users WHERE username = ? COLLATE NOCASE").get(username)) username = b0 + (++n);
    const now = Date.now();
    const uid = db.prepare("INSERT INTO users (username, pass_hash, role, created_at, signup_session) VALUES (?,?,?,?,?)").run(username, bcrypt.hashSync(pw, 10), "trainee", now, x.token).lastInsertRowid;
    jtries.set(k, a + 1);
    const token = crypto.randomBytes(32).toString("hex"), ttl = 30 * 24 * 3600e3;
    db.prepare("INSERT INTO tokens VALUES (?,?,?)").run(token, uid, now + ttl);
    res.cookie("tok", token, { httpOnly: true, sameSite: "lax", secure: PROD, maxAge: ttl });
    gest.log(uid, "a", `**${first}** a créé son compte formation **${username}**`, "Session d'entretien");
    res.json({ ok: true, username });
  });

  /* ===================== PREMIER LANCEMENT ===================== */
  app.get("/api/onboarding", auth, (req, res) => {
    const u = db.prepare("SELECT onboarded_at FROM users WHERE id = ?").get(req.user.id);
    res.json({ done: !!u.onboarded_at, models: db.prepare("SELECT id, name FROM models ORDER BY name").all(),
      mine: db.prepare("SELECT model_id FROM user_models WHERE user_id = ?").all(req.user.id).map(r => r.model_id),
      devices: db.prepare("SELECT COUNT(*) n FROM push_subs WHERE user_id = ?").get(req.user.id).n, push: !!VAPID });
  });
  app.put("/api/onboarding/models", auth, (req, res) => {
    if (req.user.role !== "chatter") return res.json({ ok: true });
    const ids = (Array.isArray(req.body?.models) ? req.body.models : []).map(Number).filter(id => db.prepare("SELECT 1 FROM models WHERE id = ?").get(id)).slice(0, 20);
    db.prepare("DELETE FROM user_models WHERE user_id = ?").run(req.user.id); ids.forEach(m => db.prepare("INSERT OR IGNORE INTO user_models (user_id, model_id) VALUES (?,?)").run(req.user.id, m));
    res.json({ ok: true });
  });
  app.post("/api/onboarding/done", auth, (req, res) => { db.prepare("UPDATE users SET onboarded_at = COALESCE(onboarded_at, ?) WHERE id = ?").run(Date.now(), req.user.id); res.json({ ok: true }); });

  /* ===================== SUIVI DU LANCEMENT (manager) ===================== */
  app.get("/api/admin/launch", auth, admin, (req, res) => {
    const now = Date.now();
    const rows = db.prepare(`SELECT u.id, u.username, u.role, u.grade, u.created_at, u.onboarded_at, u.pass_hash = '!' pending,
        (SELECT MAX(created_at) FROM invites i WHERE i.user_id = u.id) inv_at, (SELECT MAX(used_at) FROM invites i WHERE i.user_id = u.id) used_at,
        (SELECT expires_at FROM invites i WHERE i.user_id = u.id AND i.used_at IS NULL ORDER BY created_at DESC LIMIT 1) inv_exp,
        (SELECT COUNT(*) FROM push_subs p WHERE p.user_id = u.id) devices, (SELECT MAX(standalone) FROM push_subs p WHERE p.user_id = u.id) installed,
        (SELECT COUNT(*) FROM tokens t WHERE t.user_id = u.id AND t.expires_at > ?) sessions
      FROM users u WHERE u.active = 1 AND u.deleted_at IS NULL AND u.role = 'chatter' ORDER BY u.username COLLATE NOCASE`).all(now);
    const people = rows.map(r => ({ id: r.id, username: r.username, role: r.role, tl: r.grade === "tl", invitedAt: r.inv_at, joined: !r.pending, joinedAt: r.used_at, onboarded: !!r.onboarded_at,
      notifs: r.devices > 0, installed: !!r.installed, online: r.sessions > 0, expired: r.pending && r.inv_exp && r.inv_exp < now, noInvite: r.pending && !r.inv_exp }));
    res.json({ people, totals: { accounts: people.length, joined: people.filter(p => p.joined).length, onboarded: people.filter(p => p.onboarded).length, notifs: people.filter(p => p.notifs).length, installed: people.filter(p => p.installed).length }, push: !!VAPID });
  });

  return { push, pushMany, newInvite };
};
