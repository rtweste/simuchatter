// Connexion au CRM Twizz Business (l'API du site business.twizz.com, non officielle) — LECTURE SEULE.
// Le serveur se connecte avec le compte agence (variables TWIZZ_EMAIL et TWIZZ_PASSWORD sur Railway),
// renouvelle son badge tout seul, et importe les ventes de chaque créatrice toutes les quelques minutes.
// Discrétion : une seule requête à la fois, espacées d'au moins 1,5 s, peu de pages, en-têtes d'un vrai navigateur.
module.exports = function mount(app, db, auth, admin, { gest }) {
  const BASE = process.env.TWIZZ_BASE || "https://api.twizz.com";
  // espaces, retours à la ligne ou guillemets collés par erreur dans Railway : on les retire
  const clean = v => String(v || "").trim().replace(/^(["'])(.*)\1$/s, "$2").trim();
  const EMAIL = () => clean(process.env.TWIZZ_EMAIL), PASS = () => clean(process.env.TWIZZ_PASSWORD);
  const credInfo = () => { const e = EMAIL(), raw0 = String(process.env.TWIZZ_PASSWORD || ""); return { email: e ? e.replace(/^(.{2}).*(@.*)$/, "$1…$2") : null, pwLen: PASS().length,
    pwCleaned: raw0.length !== PASS().length, pwFp: require("crypto").createHash("sha256").update(PASS()).digest("hex").slice(0, 8), pwOdd: /[^\x21-\x7e]/.test(PASS()), emailFp: require("crypto").createHash("sha256").update(EMAIL()).digest("hex").slice(0, 8), emailCleaned: String(process.env.TWIZZ_EMAIL || "").length !== e.length, bootAt: BOOT_AT }; };
  const BOOT_AT = Date.now();
  const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
  const SYNC_MIN = Math.max(2, +(process.env.TWIZZ_SYNC_MIN || 3));
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const now = () => Date.now();
  const r2 = x => Math.round(x * 100) / 100;
  const log = (...a) => { try { gest.log(...a); } catch (e) {} };
  const founder = (req, res, next) => req.user.rk === "founder" ? next() : res.status(403).json({ error: "Réservé au fondateur" });

  /* ---------- réglages et tables ---------- */
  db.exec(`CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE IF NOT EXISTS twizz_creators (twizz_id TEXT PRIMARY KEY, label TEXT, model_id INTEGER, seen_at INTEGER);
    CREATE TABLE IF NOT EXISTS twizz_tx (id TEXT PRIMARY KEY, tx_id TEXT, creator_id TEXT, model_id INTEGER, type TEXT, net REAL, at INTEGER,
      refund INTEGER NOT NULL DEFAULT 0, validated INTEGER NOT NULL DEFAULT 0, fan_id TEXT, fan_name TEXT, conv_id TEXT,
      state TEXT, sale_id INTEGER, user_id INTEGER, seen_at INTEGER);
    CREATE INDEX IF NOT EXISTS twizz_tx_at ON twizz_tx(at);
    CREATE INDEX IF NOT EXISTS twizz_tx_state ON twizz_tx(state, at);
    CREATE TABLE IF NOT EXISTS twizz_sent (id INTEGER PRIMARY KEY, msg_id TEXT, conv_id TEXT, fan_id TEXT, creator_id TEXT, user_id INTEGER, price REAL, at INTEGER);
    CREATE INDEX IF NOT EXISTS twizz_sent_conv ON twizz_sent(conv_id, at);`);
  if (!db.prepare("PRAGMA table_info(twizz_creators)").all().some(x => x.name === "note")) db.exec("ALTER TABLE twizz_creators ADD COLUMN note TEXT");
  if (!db.prepare("PRAGMA table_info(twizz_tx)").all().some(x => x.name === "ai")) db.exec("ALTER TABLE twizz_tx ADD COLUMN ai INTEGER NOT NULL DEFAULT 0");   // vendu par l'IA de secours
  if (!db.prepare("PRAGMA table_info(twizz_creators)").all().some(x => x.name === "no_sales")) db.exec("ALTER TABLE twizz_creators ADD COLUMN no_sales INTEGER");   // créatrice gérée sur le site (contenu, profil) mais dont les ventes ne sont pas comptées dans les résultats
  if (!db.prepare("PRAGMA table_info(twizz_creators)").all().some(x => x.name === "since_at")) db.exec("ALTER TABLE twizz_creators ADD COLUMN since_at INTEGER");   // ventes comptées à partir de ce moment (créatrice arrivée en cours de route)
  if (!db.prepare("PRAGMA table_info(twizz_creators)").all().some(x => x.name === "username")) db.exec("ALTER TABLE twizz_creators ADD COLUMN username TEXT");   // pseudo Twizz (connexion au compte de la créatrice)
  for (const [c, t] of [["source", "TEXT"], ["twizz_id", "TEXT"]])
    if (!db.prepare("PRAGMA table_info(sales)").all().some(x => x.name === c)) db.exec(`ALTER TABLE sales ADD COLUMN ${c} ${t}`);
  const S = {
    get(k, d) { const r = db.prepare("SELECT value FROM settings WHERE key = ?").get(k); if (!r) return d; try { return JSON.parse(r.value); } catch (e) { return r.value; } },
    set(k, v) { db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(k, JSON.stringify(v)); }
  };
  const TYPES = { privatemedia: "Média privé", mediapush: "Média push", collection: "Collection", monthly_subscription: "Abonnement" };
  const LABELS = { stream: "Ticket de live", "stream tip": "Don en live", tip: "Pourboire" };   // noms affichés des autres types Twizz
  // deux interrupteurs indépendants : ventes automatiques (commissions) et compta automatique (CA des créatrices)
  const cfg = () => ({ on: !!S.get("twizz_on", false), since: S.get("twizz_since", null), types: S.get("twizz_types", ["privatemedia"]),
    compta: !!S.get("twizz_compta_on", false), comptaSince: S.get("twizz_compta_since", null) });
  const configured = () => !!(EMAIL() && PASS());

  /* ---------- session (badge + renouvellement) ---------- */
  let sess = S.get("twizz_session", null) || { cookies: {}, deviceId: null };
  const saveSess = () => S.set("twizz_session", { ...sess, at: now() });
  const status = S.get("twizz_status", { ok: null, error: null, at: null, lastSync: null, pausedUntil: null, fails: 0 });
  const saveStatus = () => S.set("twizz_status", status);
  const fail = msg => { const e = new Error(msg); e.twizz = true; return e; };

  // une requête à la fois, espacées (on se comporte comme quelqu'un qui navigue)
  let chain = Promise.resolve(), lastAt = 0;
  // fast : action dans la messagerie. Un navigateur envoie plusieurs requêtes en même temps quand on ouvre
  // une conversation : on fait pareil (3 au plus), sans attente. La synchro des ventes reste en file, espacée.
  let busyFast = 0; const waitFast = [];
  // suivi de la file (diagnostic fondateur) : durées des derniers appels, attente
  const QS = { calls: [], maxWait: 0 };
  // 5 places ; un envoi (POST…) passe devant les lectures qui attendent : un message ne reste pas coincé derrière des rechargements de listes
  const FAST = 5;
  async function fastRun(fn, prio, tag) { const t0 = Date.now();
    while (busyFast >= FAST) { let wake; const ok = await new Promise(r => { wake = () => r(true); if (prio) waitFast.unshift(wake); else waitFast.push(wake); setTimeout(() => r(false), Math.max(0, 30e3 - (Date.now() - t0))); });
      if (!ok) { const i = waitFast.indexOf(wake); if (i >= 0) waitFast.splice(i, 1); throw fail("Twizz répond lentement en ce moment : réessaie dans quelques secondes"); } }
    busyFast++; const t1 = Date.now(); QS.maxWait = Math.max(QS.maxWait, t1 - t0);
    // un appel bloqué libère sa place au bout de 45 s (sinon 3 appels coincés bloquent toute la messagerie)
    let tk; try { return await Promise.race([fn(), new Promise((_, no) => { tk = setTimeout(() => no(fail("Twizz ne répond pas (délai dépassé)")), 45e3); })]); } finally { clearTimeout(tk); busyFast--; QS.calls.push({ at: t1, wait: t1 - t0, ms: Date.now() - t1, what: tag || "" }); if (QS.calls.length > 200) QS.calls.shift(); const n = waitFast.shift(); if (n) n(); } }
  function queued(fn, fast, prio, tag) {
    if (fast) return fastRun(fn, prio, tag);
    const p = chain.then(async () => { const w = lastAt + (fast ? 350 + Math.random() * 450 : 1500 + Math.random() * 1200) - now(); if (w > 0) await sleep(w); try { return await fn(); } finally { lastAt = now(); } });
    chain = p.catch(() => {}); return p;
  }
  const cookieHeader = () => Object.entries(sess.cookies || {}).map(([k, v]) => `${k}=${v}`).join("; ");
  function absorb(res) {
    let list = []; try { list = res.headers.getSetCookie ? res.headers.getSetCookie() : []; } catch (e) {}
    list.forEach(c => { const kv = c.split(";")[0], i = kv.indexOf("="); if (i < 1) return; const k = kv.slice(0, i).trim(), v = kv.slice(i + 1).trim();
      if (!v || /max-age=0|expires=thu, 01 jan 1970/i.test(c)) delete sess.cookies[k]; else sess.cookies[k] = v; });
  }
  async function raw(method, path, body, maxMs) {
    const headers = { Accept: "application/json, text/plain, */*", "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8", "User-Agent": UA,
      Origin: "https://business.twizz.com", Referer: "https://business.twizz.com/" };
    if (sess.deviceId) headers["X-Device-Id"] = sess.deviceId;
    const ck = cookieHeader(); if (ck) headers.Cookie = ck;
    if (sess.bearer && sess.cookies.token) headers.Authorization = "Bearer " + sess.cookies.token;
    const form = typeof FormData !== "undefined" && body instanceof FormData;
    if (body && !form) headers["Content-Type"] = "application/json";
    let r; try { r = await fetch(BASE + path, { method, headers, body: body ? (form ? body : JSON.stringify(body)) : undefined, signal: AbortSignal.timeout(form ? 60000 : maxMs || 25000) }); }
    catch (e) { throw fail("Twizz ne répond pas (" + (e.name === "TimeoutError" ? "délai dépassé" : e.message) + ")"); }
    absorb(r);
    const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch (e) {}
    return { status: r.status, json, text };
  }
  const isBlocked = r => !r.json && (r.status === 403 || r.status === 503) && /cloudflare|just a moment|attention required|cf-ray|challenge/i.test(r.text);
  async function login() {
    if (!configured()) throw fail("Identifiants Twizz absents : ajoute TWIZZ_EMAIL et TWIZZ_PASSWORD dans les variables Railway");
    const keep = {}; Object.keys(sess.cookies || {}).forEach(k => { if (!/^(token|refreshToken)$/i.test(k)) keep[k] = sess.cookies[k]; });   // garde le cookie « appareil de confiance »
    sess = { cookies: keep, deviceId: sess.deviceId || null, bearer: false };
    const r = await raw("POST", "/auth/login", { usernameOrEmail: EMAIL(), password: PASS(),
      device: { userAgent: UA, platform: "MacIntel", language: "fr-FR", browser: "Chrome", os: "MacOS" }, isBusiness: true });
    if (isBlocked(r)) throw fail("Twizz bloque les requêtes du serveur (protection Cloudflare)");
    const d = (r.json && (r.json.data || r.json)) || null, tok = d && d.token;
    // Twizz demande un code reçu par mail (nouvel appareil) : on garde la demande et on attend que le fondateur entre le code dans Réglages
    if (!tok && d && d.step === "device-code" && d.challengeId) {
      CH = { id: String(d.challengeId), email: String(d.maskedEmail || ""), at: Date.now(), exp: Date.now() + (+d.codeExpiresIn || 600) * 1e3 }; S.set("twizz_challenge", CH);
      throw fail(`Twizz demande un code de sécurité envoyé par mail${CH.email ? " à " + CH.email : ""} : entre-le dans Réglages → Connexion Twizz`); }
    if (!tok && r.json && r.json.message === "security-code-send-limit") { const ra = +((r.json.details || {}).retryAfter) || 1800; loginHold = Date.now() + ra * 1e3;
      throw fail(`Twizz a envoyé trop de codes de sécurité : nouvel essai possible à ${new Date(loginHold).toLocaleTimeString("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" }).replace(":", " h ")}`); }
    if (!tok) { if (!r.json) console.error("Twizz login refusé", r.status, String(r.text || "").replace(/\s+/g, " ").slice(0, 300));
      throw fail(r.json && r.json.message ? "Connexion refusée par Twizz : " + r.json.message : `Connexion refusée par Twizz (code ${r.status})`); }
    if (!sess.cookies.token) sess.cookies.token = tok; CH = null; S.set("twizz_challenge", null);
    if (d.deviceId) sess.deviceId = d.deviceId;
    saveSess(); console.log("Twizz : connecté");
  }
  async function refresh() {
    if (!sess.deviceId || !sess.cookies.refreshToken) return false;
    const r = await raw("POST", "/auth/refresh", { deviceId: sess.deviceId });
    const tok = r.json && ((r.json.data && r.json.data.token) || r.json.token); if (!tok) return false;
    sess.cookies.token = tok; saveSess(); return true;
  }
  // une seule (re)connexion à la fois, même si plusieurs requêtes trouvent le badge expiré en même temps
  let authP = null;
  // connexion refusée : on ne réessaie pas à chaque requête (sinon Twizz voit des dizaines de connexions par minute et bloque encore plus) ;
  // on attend 3 min, puis 10, puis 20 avant de retenter, et on renvoie la même erreur en attendant
  let loginErr = null, loginUntil = 0, loginFails = 0, loginHold = 0, CH = S.get("twizz_challenge", null);
  function reauth(fresh) {
    if (!authP) authP = (async () => { const ok = !fresh && await refresh().catch(() => false); if (ok) return;
      if (loginErr && Date.now() < Math.max(loginUntil, loginHold)) throw loginErr;
      // un code a déjà été envoyé et n'est pas expiré : on n'en redemande pas un autre (sinon Twizz bloque l'envoi)
      if (CH && Date.now() < CH.exp) throw fail(`Twizz attend le code de sécurité envoyé par mail${CH.email ? " à " + CH.email : ""} : entre-le dans Réglages → Connexion Twizz`);
      try { await login(); loginErr = null; loginFails = 0; }
      catch (e) { loginFails++; loginErr = e; loginUntil = Date.now() + [3, 10, 20][Math.min(loginFails, 3) - 1] * 60e3; throw e; } })().finally(() => { authP = null; });
    return authP; }
  // la synchro des ventes ne fait que des GET ; les envois passent par call() depuis la messagerie (fondateur)
  const get = (path, fast) => call("GET", path, null, fast);
  function call(method, path, body, fast) {
    // lecture de la messagerie : 12 s au plus (une lecture bloquée ne garde pas sa place 25 s) ; les envois gardent 25 s
    const ms = fast && method === "GET" ? 12000 : 0, rawT = (m, p, b) => raw(m, p, b, ms);
    return queued(async () => { const raw = rawT;
      const pause = () => sleep(600 + Math.random() * 900);   // comme un navigateur : pas deux appels collés
      if (!sess.cookies.token) { await reauth(true); if (!fast) await pause(); }
      let r = await raw(method, path, body);
      if (isBlocked(r)) throw fail("Twizz bloque les requêtes du serveur (protection Cloudflare)");
      if (r.status === 401 || r.status === 403) {
        await reauth(); if (!fast) await pause(); r = await raw(method, path, body);
        // dernier recours : certains serveurs attendent le badge dans l'en-tête plutôt qu'en cookie
        if ((r.status === 401 || r.status === 403) && !sess.bearer) { sess.bearer = true; saveSess(); await pause(); r = await raw(method, path, body); }
      }
      if (isBlocked(r)) throw fail("Twizz bloque les requêtes du serveur (protection Cloudflare)");
      if (r.status === 429) throw fail("Twizz demande de ralentir (trop de requêtes)");
      if (r.status >= 400 || !r.json) { const v = r.json && r.json.validation, why = v && typeof v === "object" ? Object.values(v).map(x => x && x.message).filter(Boolean).join(" ; ").slice(0, 240) : "";
        throw fail(`Twizz a répondu une erreur (code ${r.status})${r.json && r.json.message ? " : " + r.json.message : ""}${why ? " (" + why + ")" : ""}`); }
      return r.json;
    }, fast, method !== "GET", method + " " + String(path).split("?")[0].replace(/[0-9a-f]{24}/g, ":id").slice(0, 60));
  }

  /* ---------- créatrices ---------- */
  // format Twizz : { creatorId, creatorDetails: { name, firstName, lastName, username, … }, chatters: [...] }
  const creatorOf = c => {
    const d = c.creatorDetails || c.creator || {}, o = { ...c, ...d };
    const id = String(c.creatorId || d._id || c._id || c.id || "");
    const full = [o.firstName || o.creatorFirstName, o.lastName || o.creatorLastName].filter(Boolean).join(" ").trim();
    const label = String(d.name || c.name || full || o.username || id).trim();
    return { id, label, username: String(d.username || o.username || "").trim(), note: String(d.note || c.note || "").slice(0, 2000), alts: [d.name, d.firstName, d.username, full].filter(Boolean).map(String) };
  };
  async function loadCreators() {
    const j = await get("/business/creators");
    const list = (j.creators || (j.data && (j.data.creators || j.data)) || []).map(creatorOf).filter(c => c.id);
    const models = db.prepare("SELECT id, name FROM models").all(), norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
    // association automatique si le nom (ou le prénom, ou le pseudo) correspond à une créatrice du site
    const guess = c => { for (const a of c.alts) { const A = norm(a); if (!A) continue; const m = models.find(x => norm(x.name) && (A === norm(x.name) || A.startsWith(norm(x.name)) || norm(x.name).startsWith(A))); if (m) return m.id; } return null; };
    list.forEach(c => {
      const ex = db.prepare("SELECT * FROM twizz_creators WHERE twizz_id = ?").get(c.id);
      if (ex) return db.prepare("UPDATE twizz_creators SET label = ?, note = ?, username = COALESCE(NULLIF(?, ''), username), model_id = COALESCE(model_id, ?), seen_at = ? WHERE twizz_id = ?").run(c.label, c.note, c.username, guess(c), now(), c.id);
      const mid = guess(c); db.prepare("INSERT INTO twizz_creators (twizz_id, label, note, username, model_id, seen_at) VALUES (?,?,?,?,?,?)").run(c.id, c.label, c.note, c.username || null, mid, now());
      if (list.length > 1) db.prepare("UPDATE twizz_creators SET since_at = ? WHERE twizz_id = ?").run(now(), c.id);   // nouvelle créatrice : ses ventes comptent à partir de son arrivée dans l'agence
    });
    return list;
  }

  /* ---------- ventes ---------- */
  // part que Twizz reverse sur le prix payé par le fan (5 € payés → 3,76 € net) : sert à retrouver le vrai prix d'une vente Twizz.
  // À ne pas confondre avec les « frais de plateforme » de la Compta (ex. 37,5 %), qui servent à calculer le net des commissions.
  const keep = () => { const k = Number(process.env.TWIZZ_KEEP || S.get("twizz_keep", 0.752)); return k > 0.3 && k <= 1 ? k : 0.752; };
  // une fois : les ventes Twizz déjà importées (périodes non clôturées) sont recalculées au vrai prix payé par le fan
  try { if (!S.get("twizz_amount_fix_1", 0)) {
    const per = ms => { const [y, m, d] = new Date(ms).toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" }).split("-"); return `${y}-${m}-${+d <= 15 ? "A" : "B"}`; };
    const locked = new Set(db.prepare("SELECT period FROM period_locks").all().map(r => r.period)); let n = 0;
    // seulement les ventes encore au montant calculé automatiquement (ancien taux : frais Compta actuels, ou 25 % par défaut) : une vente corrigée à la main n'est jamais touchée
    const fee = Number(S.get("platform_fee", 25)), olds = [...new Set([fee, 25, 37.5].filter(f => f > 0 && f < 100))].map(f => 1 - f / 100), r2 = x => Math.round(x * 100) / 100;
    db.prepare("SELECT s.id, s.sold_at, s.amount, s.declared_amount, t.net FROM sales s JOIN twizz_tx t ON t.id = s.twizz_id WHERE s.source = 'twizz' AND t.net > 0").all().forEach(r => {
      if (locked.has(per(r.sold_at))) return; const a = r2(r.net / keep());
      if (!olds.some(k => Math.abs(r.amount - r2(r.net / k)) < 0.011 && Math.abs((r.declared_amount ?? r.amount) - r2(r.net / k)) < 0.011)) return;   // modifiée à la main : on n'y touche pas
      n += db.prepare("UPDATE sales SET amount = ?, declared_amount = ? WHERE id = ? AND amount <> ?").run(a, a, r.id, a).changes; });
    S.set("twizz_amount_fix_1", Date.now()); if (n) console.log(`Ventes Twizz recalculées au vrai prix : ${n}`);
  } } catch (e) { console.error("Ventes Twizz, recalcul", e.message); }
  // qui était sur cette créatrice à ce moment-là (shift principal d'abord ; 10 min de tolérance après la fin)
  function whoSold(modelId, at) {
    const L = db.prepare(`SELECT c.user_id, c.reinforce, c.start_at FROM clocks c JOIN users u ON u.id = c.user_id
      WHERE c.model_id = ? AND c.start_at <= ? AND COALESCE(c.end_at, ?) + 600000 >= ? ORDER BY c.reinforce, c.start_at DESC`).all(modelId, at, now(), at);
    return L.length ? L[0].user_id : null;
  }
  function makeSale(t, userId) {
    const amount = r2(t.net / keep());   // le prix payé par le fan (3,76 € net Twizz → 5 €), comme une déclaration de chatter
    const info = db.prepare(`INSERT INTO sales (user_id, model_id, amount, declared_amount, sold_at, note, status, reviewed_at, created_at, source, twizz_id)
      VALUES (?,?,?,?,?,?, 'validated', ?, ?, 'twizz', ?)`).run(userId, t.model_id, amount, amount, t.at, `Twizz · ${TYPES[t.type] || LABELS[t.type] || t.type} · ${String(r2(t.net).toFixed(2)).replace(".", ",")} € net`, now(), now(), t.id);
    db.prepare("UPDATE twizz_tx SET state = 'imported', sale_id = ?, user_id = ? WHERE id = ?").run(info.lastInsertRowid, userId, t.id);
    return info.lastInsertRowid;
  }
  function ingest(it, creatorId, modelId) {
    const id = String(it._id || it.transactionId || ""); if (!id) return 0;
    const at = Date.parse(it.createdAt) || now(), net = Number(it.netPrice) || 0, refund = it.isRefund ? 1 : 0, validated = it.isValidate ? 1 : 0;
    const ex = db.prepare("SELECT * FROM twizz_tx WHERE id = ?").get(id);
    if (!ex) { const cr = db.prepare("SELECT since_at, no_sales FROM twizz_creators WHERE twizz_id = ?").get(creatorId); if (cr && (cr.no_sales || (cr.since_at && at < cr.since_at))) return 0; }   // vente d'avant son arrivée : pas comptée
    if (ex) {
      if (refund && !ex.refund) {   // remboursement après coup : la vente sort du CA et de la commission
        db.prepare("UPDATE twizz_tx SET refund = 1, validated = ? WHERE id = ?").run(validated, id);
        if (ex.sale_id) { db.prepare("UPDATE sales SET status = 'refused', reason = 'Remboursée sur Twizz', reviewed_at = ? WHERE id = ?").run(now(), ex.sale_id);
          log(ex.user_id || 0, "a", `Vente Twizz remboursée (${r2(ex.net)} € net) : retirée des commissions`, ""); }
      } else if (validated !== ex.validated) db.prepare("UPDATE twizz_tx SET validated = ? WHERE id = ?").run(validated, id);
      return 0;
    }
    const fan = it.fan || {};
    const t = { id, tx_id: String(it.transactionId || ""), creator_id: creatorId, model_id: modelId, type: String(it.type || ""), net, at, refund, validated,
      fan_id: String(fan._id || ""), fan_name: String(fan.name || fan.username || ""), conv_id: String(it.conversationId || "") };
    const C = cfg();
    let state = "ca_only";
    if (refund || net <= 0) state = refund ? "refund" : "free";
    else if (!C.on || !C.since || at < C.since) state = "before_auto";
    else if (C.types.includes(t.type)) state = "pending";
    db.prepare(`INSERT INTO twizz_tx (id, tx_id, creator_id, model_id, type, net, at, refund, validated, fan_id, fan_name, conv_id, state, seen_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(t.id, t.tx_id, t.creator_id, t.model_id, t.type, t.net, t.at, t.refund, t.validated, t.fan_id, t.fan_name, t.conv_id, state, now());
    // vendu par l'IA de secours : le dernier média payant de la conversation vient d'elle (CA de l'agence, aucune commission)
    const byAi = !refund && net > 0 && !!t.conv_id && (db.prepare("SELECT via FROM twizz_sent WHERE conv_id = ? AND price IS NOT NULL AND at <= ? AND at > ? ORDER BY at DESC LIMIT 1").get(t.conv_id, at + 60e3, at - 7 * 864e5) || {}).via === "ia";
    if (byAi) db.prepare("UPDATE twizz_tx SET ai = 1 WHERE id = ?").run(id);
    if (state === "pending" && byAi) db.prepare("UPDATE twizz_tx SET state = 'ca_only' WHERE id = ?").run(id);
    else if (state === "pending") {
      let uid = null;
      if (t.conv_id) { const s = (db.prepare("SELECT user_id FROM twizz_sent WHERE conv_id = ? AND price IS NOT NULL AND at <= ? AND at > ? ORDER BY at DESC LIMIT 1").get(t.conv_id, at + 60e3, at - 7 * 864e5) || db.prepare("SELECT user_id FROM twizz_sent WHERE conv_id = ? AND at <= ? AND at > ? ORDER BY at DESC LIMIT 1").get(t.conv_id, at + 60e3, at - 7 * 864e5)); if (s) uid = s.user_id; }
      // vente faite pendant un shift accompagné (chatter en formation, fan réservé) : CA de l'agence, aucune commission ; elle s'affiche dans sa fiche de formation
      const supSale = (uid && (db.prepare("SELECT stage FROM users WHERE id = ?").get(uid) || {}).stage === "formation") || (app.locals.supFanAt && t.fan_id && app.locals.supFanAt(creatorId, t.fan_id, at));
      if (supSale) { uid = null; db.prepare("UPDATE twizz_tx SET state = 'ca_only' WHERE id = ?").run(id); }
      else if (!uid && modelId) uid = whoSold(modelId, at);
      if (supSale) {}
      else if (uid) makeSale(t, uid); else db.prepare("UPDATE twizz_tx SET state = 'ca_only' WHERE id = ?").run(id);   // personne à qui la relier : CA de l'agence, sans commission
    }
    try { if (app.locals.paidNotif) app.locals.paidNotif(id); } catch (e) {}   // achat d'un fan : le chatter concerné est prévenu (paid.js)
    return 1;
  }
  /* ---------- demandes Studio (Snap, contenu perso) : on retrouve la vente Twizz qui correspond ----------
     même créatrice, même montant (prix payé par le fan, ou déjà net), entre 6 h avant la demande et 2 h après ;
     à égalité, le même pseudo de fan puis le plus proche dans le temps. La vente va au chatter qui a envoyé la demande. */
  const near = (a, b) => Math.abs(a - b) <= Math.max(0.6, b * 0.03);
  const norm = v => String(v || "").toLowerCase().replace(/^@/, "").replace(/[^a-z0-9]/g, "");
  function matchOne(cid) {
    let c; try { c = db.prepare("SELECT * FROM customs WHERE id = ?").get(cid); } catch (e) { return null; }
    if (!c || c.price == null || c.tw_tx || c.sale_id || c.status === "cancelled") return null;
    const k = keep(), used = new Set(db.prepare("SELECT tw_tx FROM customs WHERE tw_tx IS NOT NULL").all().map(r => r.tw_tx));
    const L = db.prepare("SELECT * FROM twizz_tx WHERE model_id = ? AND refund = 0 AND net > 0 AND at BETWEEN ? AND ? AND type <> 'monthly_subscription'")
      .all(c.model_id, c.created_at - 6 * 3600e3, c.created_at + 2 * 3600e3).filter(t => !used.has(t.id) && (near(t.net, c.price * k) || near(t.net, c.price)));
    if (!L.length) return null;
    const fan = norm(c.fan); L.sort((a, b) => ((fan && norm(b.fan_name) === fan) - (fan && norm(a.fan_name) === fan)) || Math.abs(a.at - c.created_at) - Math.abs(b.at - c.created_at));
    const t = L[0];
    db.prepare("UPDATE customs SET tw_tx = ?, paid_at = ? WHERE id = ?").run(t.id, t.at, c.id);
    // la vente compte pour le chatter qui a envoyé la demande (seulement depuis l'activation des ventes automatiques)
    const u = db.prepare("SELECT id, role, sells FROM users WHERE id = ?").get(c.user_id), C = cfg();
    if (u && (u.role === "chatter" || u.sells) && C.on && C.since && t.at >= C.since) {
      if (t.sale_id) { const sa = db.prepare("SELECT id, user_id, source FROM sales WHERE id = ?").get(t.sale_id);
        if (sa && sa.source === "twizz" && sa.user_id !== u.id) { db.prepare("UPDATE sales SET user_id = ? WHERE id = ?").run(u.id, sa.id); db.prepare("UPDATE twizz_tx SET user_id = ? WHERE id = ?").run(u.id, t.id); } }
      else if (["ca_only", "no_chatter", "pending"].includes(t.state)) makeSale(t, u.id);
    }
    return t.id;
  }
  function matchCustoms() { try { db.prepare("SELECT id FROM customs WHERE price IS NOT NULL AND tw_tx IS NULL AND sale_id IS NULL AND status <> 'cancelled' AND created_at > ?").all(now() - 2 * 864e5).forEach(r => matchOne(r.id)); } catch (e) {} }
  app.locals.twizzMatch = id => { try { return matchOne(id); } catch (e) { console.error("Twizz : demande Studio", e.message); return null; } };
  const ymd = ms => new Date(ms).toISOString().slice(0, 10);
  // les synchros passent l'une après l'autre (jamais deux en même temps)
  let running = Promise.resolve();
  function sync(reason) { const p = running.then(() => doSync(reason), () => doSync(reason)); running = p.catch(() => {}); return p; }
  async function doSync(reason) {
    let added = 0;
    try {
      if (!db.prepare("SELECT 1 FROM twizz_creators").get()) await loadCreators();
      const mapped = db.prepare("SELECT * FROM twizz_creators WHERE model_id IS NOT NULL AND COALESCE(no_sales, 0) = 0").all();
      const from = ymd(Math.min(now() - 864e5, status.lastSync ? status.lastSync - 864e5 : now())), to = ymd(now() + 864e5);
      let okCount = 0, lastErr = null;
      for (const c of mapped) {
        try {
          for (let page = 0; page < 6; page++) {
            const q = new URLSearchParams({ creatorId: c.twizz_id, includeStats: "true", fromDate: from, toDate: to, type: "month", offset: String(page * 15), limit: "15" });
            const j = await get("/earning/twizz/stats?" + q);
            const L = (j.data && j.data.detailPaymentReport) || [];
            let fresh = 0; L.forEach(it => fresh += ingest(it, c.twizz_id, c.model_id)); added += fresh;
            if (L.length < 15 || !fresh) break;   // plus rien de nouveau : on s'arrête là
          }
          okCount++;
        } catch (e) {
          lastErr = e;
          // créatrice qui a quitté l'agence côté Twizz : on la retire de la synchro pour qu'elle ne bloque plus tout le reste
          if (/not managed by this manager/i.test(e.message)) { db.prepare("UPDATE twizz_creators SET no_sales = 1 WHERE twizz_id = ?").run(c.twizz_id); console.error(`Twizz : ${c.label || c.twizz_id} n'est plus dans l'agence, retirée de la synchro`); }
          else console.error(`Twizz : échec sur ${c.label || c.twizz_id} : ${e.message}`);
        }
      }
      // on ne fait échouer la synchro que si TOUTES les créatrices ont planté (vrai souci de connexion)
      if (okCount === 0 && lastErr) throw lastErr;
      Object.assign(status, { ok: true, error: null, at: now(), lastSync: now(), fails: 0, pausedUntil: null }); saveStatus();
      matchCustoms();
      if (added) console.log(`Twizz : ${added} transaction(s) importée(s)${reason ? " (" + reason + ")" : ""}`);
      return { added };
    } catch (e) {
      status.ok = false; status.error = e.message; status.at = now(); status.fails = (status.fails || 0) + 1;
      // plusieurs échecs d'affilée : on se met en pause 30 min pour ne pas insister
      if (status.fails >= 4) { status.pausedUntil = now() + 30 * 60e3; status.fails = 0; }
      saveStatus(); console.error("Twizz :", e.message); throw e;
    }
  }
  // reprend toutes les ventes depuis une date (une fois, à l'activation) : pages espacées, 40 au plus par créatrice
  async function backfill(fromMs, reason, only) {
    let added = 0; const mapped = db.prepare("SELECT * FROM twizz_creators WHERE model_id IS NOT NULL AND COALESCE(no_sales, 0) = 0").all().filter(c => !only || c.twizz_id === only), from = ymd(fromMs), to = ymd(now() + 864e5);
    for (const c of mapped) for (let page = 0; page < 40; page++) {
      const q = new URLSearchParams({ creatorId: c.twizz_id, includeStats: "true", fromDate: from, toDate: to, type: "month", offset: String(page * 15), limit: "15" });
      const j = await get("/earning/twizz/stats?" + q), L = (j.data && j.data.detailPaymentReport) || [];
      L.forEach(it => added += ingest(it, c.twizz_id, c.model_id)); if (L.length < 15) break;
    }
    S.set("twizz_backfill", { from: fromMs, at: now(), added, reason: reason || "", only: only || null }); if (added) console.log(`Twizz : reprise de ${added} transaction(s) depuis le ${from}`);
    return { added };
  }
  function catchUp(id) { setTimeout(() => { if (!cfg().on && !cfg().compta) return; running = running.then(() => backfill(monthStart(), "nouvelle créatrice", id)).catch(e => console.error("Twizz reprise :", e.message)); }, 50); }
  const monthStart = () => { const p = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" }).slice(0, 7); return Date.parse(p + "-01T00:00:00+01:00"); };
  setInterval(() => {
    if ((!cfg().on && !cfg().compta) || !configured()) return;
    if (status.pausedUntil && now() < status.pausedUntil) return;
    sync("auto").catch(() => {});
  }, SYNC_MIN * 60e3).unref?.();

  /* ---------- réglages (fondateur) ---------- */
  function overview() {
    const C = cfg(), d0 = new Date(); d0.setHours(0, 0, 0, 0);
    const models = db.prepare("SELECT id, name FROM models ORDER BY name").all();
    const creators = db.prepare("SELECT t.*, m.name model FROM twizz_creators t LEFT JOIN models m ON m.id = t.model_id WHERE COALESCE(t.hidden, 0) = 0 ORDER BY t.label").all();
    const tx = db.prepare(`SELECT t.*, u.username, m.name model FROM twizz_tx t LEFT JOIN users u ON u.id = t.user_id LEFT JOIN models m ON m.id = t.model_id ORDER BY t.at DESC LIMIT 25`).all();
    const today = db.prepare("SELECT COUNT(*) n, COALESCE(SUM(net), 0) net FROM twizz_tx WHERE at >= ? AND refund = 0 AND net > 0").get(d0.getTime());
    const noChatter = db.prepare(`SELECT t.*, m.name model FROM twizz_tx t LEFT JOIN models m ON m.id = t.model_id WHERE t.state = 'no_chatter' ORDER BY t.at DESC LIMIT 50`).all();
    return { configured: configured(), cred: credInfo(), ...C, status, challenge: CH && Date.now() < CH.exp ? { email: CH.email, exp: CH.exp } : null, hold: loginHold > Date.now() ? loginHold : null, syncMin: SYNC_MIN, types: C.types, typeLabels: TYPES, models, creators, tx, today, noChatter,
      chatters: db.prepare("SELECT id, username FROM users WHERE active = 1 AND (role = 'chatter' OR (role = 'admin' AND sells = 1)) ORDER BY username COLLATE NOCASE").all() };
  }
  app.get("/api/admin/twizz", auth, admin, (req, res) => res.json(overview()));
  // Gros clients : par créatrice, les fans qui dépensent le plus (médias, médias push, collections, pourboires ; pas les abonnements), avec le chatter attitré et le suivi
  db.exec("CREATE TABLE IF NOT EXISTS twizz_vip (creator_id TEXT NOT NULL, fan_id TEXT NOT NULL, user_id INTEGER, note TEXT, by_id INTEGER, at INTEGER, PRIMARY KEY (creator_id, fan_id))");
  app.get("/api/admin/clients", auth, admin, (req, res) => { const now = Date.now(), d = new Date(now + 3600e3), m0 = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - 3600e3, n = Math.min(50, Math.max(5, +req.query.n || 15));
    const R = db.prepare("SELECT creator_id, model_id, fan_id, MAX(fan_name) fan_name, MAX(conv_id) conv_id, SUM(net) total, COUNT(*) n, SUM(CASE WHEN at >= ? THEN net ELSE 0 END) month, SUM(CASE WHEN at >= ? THEN 1 ELSE 0 END) nMonth, MAX(at) last FROM twizz_tx WHERE refund = 0 AND net > 0 AND fan_id IS NOT NULL AND fan_id <> '' AND type NOT LIKE '%subscri%' GROUP BY creator_id, fan_id").all(m0, m0);
    const V = {}; db.prepare("SELECT v.*, u.username FROM twizz_vip v LEFT JOIN users u ON u.id = v.user_id").all().forEach(v => V[v.creator_id + "|" + v.fan_id] = v);
    const cr = {}; db.prepare("SELECT c.twizz_id, c.label, m.name model FROM twizz_creators c LEFT JOIN models m ON m.id = c.model_id").all().forEach(c => cr[c.twizz_id] = c.model || c.label);
    const conv = db.prepare("SELECT conv_id FROM twizz_tx WHERE creator_id = ? AND fan_id = ? AND conv_id IS NOT NULL AND conv_id <> '' ORDER BY at DESC LIMIT 1");
    const by = {}; R.forEach(r => (by[r.creator_id] = by[r.creator_id] || []).push(r));
    const creators = Object.keys(by).map(cid => { const L = by[cid].sort((a, b) => b.month - a.month || b.total - a.total).slice(0, n).map(r => { const v = V[cid + "|" + r.fan_id] || {}; let c = r.conv_id; if (!c) { const x = conv.get(cid, r.fan_id); c = x ? x.conv_id : ""; }
        return { fan: r.fan_id, name: String(r.fan_name || "Fan").replace(/\s+/g, " ").trim(), conv: c, total: Math.round(r.total * 100) / 100, n: r.n, month: Math.round(r.month * 100) / 100, nMonth: r.nMonth, last: r.last, user: v.user_id || null, username: v.username || null, note: v.note || "" }; });
      return { id: cid, name: cr[cid] || cid, monthTotal: Math.round(by[cid].reduce((t, r) => t + r.month, 0) * 100) / 100, buyers: by[cid].filter(r => r.nMonth > 0).length, fans: L }; }).sort((a, b) => b.monthTotal - a.monthTotal);
    let since = null; try { since = db.prepare("SELECT MIN(at) t FROM twizz_tx").get().t; } catch (e) {}
    res.json({ creators, since, monthFrom: m0, chatters: db.prepare("SELECT id, username FROM users WHERE active = 1 AND deleted_at IS NULL AND role = 'chatter' ORDER BY username").all() }); });
  app.post("/api/admin/clients/assign", auth, admin, (req, res) => { const b = req.body || {}, cid = String(b.creator || ""), fan = String(b.fan || ""); if (!cid || !fan) return res.status(400).json({ error: "Fan inconnu" });
    const cur = db.prepare("SELECT * FROM twizz_vip WHERE creator_id = ? AND fan_id = ?").get(cid, fan) || {};
    const user = b.user === undefined ? cur.user_id || null : (b.user ? +b.user : null), note = b.note === undefined ? cur.note || "" : String(b.note).slice(0, 400);
    db.prepare("INSERT INTO twizz_vip (creator_id, fan_id, user_id, note, by_id, at) VALUES (?,?,?,?,?,?) ON CONFLICT(creator_id, fan_id) DO UPDATE SET user_id = excluded.user_id, note = excluded.note, by_id = excluded.by_id, at = excluded.at").run(cid, fan, user, note, req.user.id, Date.now());
    res.json({ ok: true }); });
  // ventes de médias privés d'une période, avec la conversation et le chatter qui a envoyé le média (pour analyser ce qui fait vendre) ; lecture seule
  app.get("/api/admin/twizz/ppv", auth, admin, (req, res) => { const from = Date.parse(String(req.query.from || "")) || Date.now() - 30 * 864e5, to = Date.parse(String(req.query.to || "")) || Date.now();
    const rows = db.prepare("SELECT t.id, t.creator_id, t.model_id, t.net, t.at, t.fan_id, t.fan_name, t.conv_id, t.ai, t.sale_id, s.user_id sale_user FROM twizz_tx t LEFT JOIN sales s ON s.id = t.sale_id WHERE t.type LIKE '%private%' AND t.refund = 0 AND t.net > 0 AND t.at >= ? AND t.at <= ? ORDER BY t.at DESC LIMIT 2000").all(from, to);
    const sent = db.prepare("SELECT s.user_id, u.username, s.price, s.msg_id, s.via, s.at FROM twizz_sent s LEFT JOIN users u ON u.id = s.user_id WHERE s.conv_id = ? AND s.price > 0 AND s.at <= ? AND s.at > ? ORDER BY s.at DESC LIMIT 1"), un = db.prepare("SELECT username FROM users WHERE id = ?");
    res.json({ items: rows.map(r => { const x = r.conv_id ? sent.get(r.conv_id, r.at + 60e3, r.at - 7 * 864e5) : null; return { ...r, by: x ? (x.via === "ia" ? "IA" : x.username) : r.sale_user ? (un.get(r.sale_user) || {}).username : null, sentAt: x ? x.at : null, msgId: x ? x.msg_id : null, price: x ? x.price : null }; }) }); });
  // tester la connexion : se connecte et lit le compte + la liste des créatrices (2 requêtes)
  // code de sécurité Twizz (nouvel appareil) : le fondateur entre le code reçu par mail ; l'appareil est mémorisé ensuite
  app.post("/api/admin/twizz/code", auth, admin, founder, async (req, res) => {
    const code = String((req.body || {}).code || "").replace(/\D/g, "");
    if (!CH) return res.status(400).json({ error: "Aucun code en attente : clique d'abord sur « Tester la connexion »" });
    if (code.length < 4) return res.status(400).json({ error: "Entre le code à 6 chiffres reçu par mail" });
    const r = await raw("POST", "/auth/login/verify-code", { challengeId: CH.id, code, rememberDevice: true, device: { userAgent: UA, platform: "MacIntel", language: "fr-FR", browser: "Chrome", os: "MacOS" } });
    const d = (r.json && (r.json.data || r.json)) || {}, tok = d.token;
    if (!tok) { const m = (r.json && r.json.message) || ""; if (/expired|challenge/.test(m) || r.status === 404 || r.status === 410) { CH = null; S.set("twizz_challenge", null); }
      return res.status(400).json({ error: m === "security-code-invalid" ? `Code incorrect${r.json.attemptsLeft != null ? ` (${r.json.attemptsLeft} essai(s) restant(s))` : ""}` : /expired|challenge/.test(m) ? "Code expiré : clique sur « Tester la connexion » pour en recevoir un nouveau" : "Twizz refuse le code" + (m ? " : " + m : ` (code ${r.status})`) }); }
    sess.cookies.token = tok; if (d.deviceId) sess.deviceId = d.deviceId; sess.bearer = false; saveSess();
    CH = null; S.set("twizz_challenge", null); loginErr = null; loginFails = 0; loginUntil = 0; loginHold = 0; console.log("Twizz : connecté (code de sécurité)");
    res.json({ ok: true });
  });
  app.post("/api/admin/twizz/resend", auth, admin, founder, async (req, res) => {
    if (!CH) return res.status(400).json({ error: "Aucun code en attente" });
    const r = await raw("POST", "/auth/login/resend-code", { challengeId: CH.id }); const d = (r.json && (r.json.data || r.json)) || {};
    if (r.status >= 400) return res.status(400).json({ error: r.json && r.json.message === "security-code-resend-too-early" ? "Attends encore un peu avant de redemander un code" : "Twizz n'a pas renvoyé le code" + (r.json && r.json.message ? " : " + r.json.message : "") });
    CH.exp = Date.now() + (+d.codeExpiresIn || 600) * 1e3; S.set("twizz_challenge", CH); res.json({ ok: true });
  });
  app.get("/api/admin/twizz/queue", auth, admin, founder, (req, res) => { const L = QS.calls, slow = {}; L.filter(c => c.ms > 5000).forEach(c => { slow[c.what] = (slow[c.what] || 0) + 1; }); const by = {}; L.forEach(c => { by[c.what] = (by[c.what] || 0) + 1; });
    res.json({ busyFast, places: FAST, waiting: waitFast.length, maxWait: QS.maxWait, slow, by, last: L.slice(-25), slowLastAt: lastAt }); });
  app.post("/api/admin/twizz/test", auth, admin, founder, async (req, res) => {
    loginUntil = 0;   // essai manuel : on ne garde pas la pause automatique (le code en attente et la limite de Twizz restent respectés)
    try {
      const me = await get("/users/me"), list = await loadCreators();
      const u = (me && (me.data || me.user)) || me || {};
      Object.assign(status, { ok: true, error: null, at: now() }); saveStatus();
      res.json({ ok: true, account: u.username || u.email || [u.firstName, u.lastName].filter(Boolean).join(" ") || "compte agence", creators: list.length, ...overview() });
    } catch (e) { status.ok = false; status.error = e.message; status.at = now(); saveStatus(); res.status(e.twizz ? 502 : 500).json({ error: e.message, ...overview() }); }
  });
  /* ---------- inviter une créatrice dans l'agence (comme le bouton « Inviter » du CRM Twizz Business) ---------- */
  const shapeOf = (v, d = 0) => v == null ? null : Array.isArray(v) ? [v.length, v.length && d < 3 ? shapeOf(v[0], d + 1) : null] : typeof v === "object" ? (d > 3 ? "{…}" : Object.fromEntries(Object.entries(v).slice(0, 30).map(([k, x]) => [k, shapeOf(x, d + 1)]))) : typeof v;
  const invRow = i => { const u = i.recipient || i.receiver || i.invitee || i.user || i.creator || i.to || i.receiverDetails || {}; return { id: String(i._id || i.id || ""), username: String(u.username || i.username || i.receiverUsername || ""), name: String(u.name || [u.firstName, u.lastName].filter(Boolean).join(" ") || i.name || ""), status: String(i.status || ""), at: +new Date(i.createdAt || i.sentAt || 0) || 0, exp: +new Date(i.expiresAt || 0) || 0 }; };
  const invList = async () => { const j = await get("/business/manager/invitations/creator?page=1"), d = j.data || j, L = d.invitations || (Array.isArray(d) ? d : []); return { list: L.map(invRow), total: +d.total || L.length, raw: j }; };
  const findCreator = async q => { const j = await get("/users/search?" + new URLSearchParams({ q, limit: "10", offset: "0", type: "creator" })), d = j.data || j, L = (d && (d.data || d)) || []; return (Array.isArray(L) ? L : []).map(u => ({ username: String(u.username || ""), name: String(u.name || [u.firstName, u.lastName].filter(Boolean).join(" ") || "") })).filter(u => u.username); };
  app.get("/api/admin/twizz/invites", auth, admin, founder, async (req, res) => { try { const r = await invList(); res.json(req.query.shape ? { shape: shapeOf(r.raw) } : { list: r.list, total: r.total }); } catch (e) { res.status(e.twizz ? 502 : 500).json({ error: e.message }); } });
  app.get("/api/admin/twizz/invite/search", auth, admin, founder, async (req, res) => { try { const q = String(req.query.q || "").trim().replace(/^@/, "").slice(0, 60); if (q.length < 2) return res.json({ list: [] }); res.json({ list: await findCreator(q) }); } catch (e) { res.status(e.twizz ? 502 : 500).json({ error: e.message }); } });
  app.post("/api/admin/twizz/invite", auth, admin, founder, async (req, res) => {
    try {
      const want = String(req.body?.username || "").trim().replace(/^@/, "").slice(0, 60);
      if (!want) return res.status(400).json({ error: "Écris le pseudo Twizz de la créatrice" });
      if (req.body?.confirm !== "INVITER") return res.status(400).json({ error: "Confirmation manquante" });
      if (db.prepare("SELECT 1 FROM twizz_creators WHERE lower(username) = lower(?)").get(want)) return res.status(400).json({ error: "Cette créatrice est déjà dans ton agence" });
      // on n'invite que si Twizz connaît exactement ce pseudo comme compte créatrice (pas d'invitation envoyée à la mauvaise personne)
      const hit = (await findCreator(want)).find(u => u.username.toLowerCase() === want.toLowerCase());
      if (!hit) return res.status(404).json({ error: `Twizz ne trouve pas de compte créatrice « ${want} » : vérifie le pseudo exact` });
      const j = await call("POST", "/business/invite", { username: hit.username, invitationType: "manager-to-creator", message: "" });
      if (j && j.success === false) return res.status(502).json({ error: "Twizz a refusé l'invitation" + (j.message ? " : " + j.message : "") });
      console.log("Twizz : invitation agence envoyée à", hit.username);
      res.json({ ok: true, username: hit.username, name: hit.name });
    } catch (e) { res.status(e.twizz ? 502 : 500).json({ error: e.message }); }
  });
  app.post("/api/admin/twizz/map", auth, admin, founder, (req, res) => {
    const id = String(req.body?.twizz_id || ""), mid = req.body?.model_id ? +req.body.model_id : null;
    if (!db.prepare("SELECT 1 FROM twizz_creators WHERE twizz_id = ?").get(id)) return res.status(404).json({ error: "Créatrice Twizz inconnue" });
    if (mid && !db.prepare("SELECT 1 FROM models WHERE id = ?").get(mid)) return res.status(400).json({ error: "Créatrice du site inconnue" });
    db.prepare("UPDATE twizz_creators SET model_id = ? WHERE twizz_id = ?").run(mid, id);
    db.prepare("UPDATE twizz_tx SET model_id = ? WHERE creator_id = ? AND sale_id IS NULL").run(mid, id);
    res.json(overview());
  });
  app.post("/api/admin/twizz/config", auth, admin, founder, (req, res) => {
    const b = req.body || {};
    if (Array.isArray(b.types)) S.set("twizz_types", b.types.filter(t => TYPES[t]));
    if (typeof b.on === "boolean") {
      const was = cfg().on; S.set("twizz_on", b.on);
      // les ventes automatiques commencent maintenant (pas de doublon avec les ventes déjà déclarées)
      if (b.on && !was) { S.set("twizz_since", now()); log(req.user.id, "a", `**${req.user.username}** a activé les ventes automatiques Twizz`, "");
        running = running.then(() => doSync("activation")).catch(() => {}); }
      if (!b.on && was) log(req.user.id, "a", `**${req.user.username}** a coupé les ventes automatiques Twizz`, "");
    }
    if (typeof b.compta === "boolean") {
      const was = cfg().compta; S.set("twizz_compta_on", b.compta);
      // compta automatique : le CA du mois se calcule depuis Twizz ; on reprend le mois en cours depuis le 1er (une fois), puis la synchro normale continue
      if (b.compta && !was) { S.set("twizz_compta_since", now()); log(req.user.id, "a", `**${req.user.username}** a activé la compta automatique Twizz`, "");
        running = running.then(() => backfill(monthStart(), "compta")).catch(e => console.error("Twizz reprise :", e.message)).then(() => doSync("compta")).catch(() => {}); }
      if (!b.compta && was) log(req.user.id, "a", `**${req.user.username}** a coupé la compta automatique Twizz`, "");
    }
    res.json(overview());
  });
  // reprise des ventes d'une créatrice depuis le début du mois (lecture seule côté Twizz) ; le résultat se lit ensuite avec GET
  app.post("/api/admin/twizz/catchup/:id", auth, admin, founder, (req, res) => { const id = String(req.params.id); if (!db.prepare("SELECT 1 FROM twizz_creators WHERE twizz_id = ? AND model_id IS NOT NULL").get(id)) return res.status(404).json({ error: "Créatrice inconnue ou pas reliée" }); catchUp(id); res.json({ ok: true }); });
  // à partir de quand les ventes d'une créatrice comptent ; ce qui a déjà été importé avant ce moment est retiré du site (rien ne change sur Twizz)
  app.post("/api/admin/twizz/since/:id", auth, admin, founder, (req, res) => { const id = String(req.params.id), at = +req.body?.at || 0, c = db.prepare("SELECT * FROM twizz_creators WHERE twizz_id = ?").get(id);
    if (!c) return res.status(404).json({ error: "Créatrice inconnue" }); if (!(at > 1.6e12 && at <= now())) return res.status(400).json({ error: "Date invalide" });
    const before = db.prepare("SELECT COUNT(*) n, ROUND(COALESCE(SUM(net), 0), 2) net, SUM(sale_id IS NOT NULL) linked FROM twizz_tx WHERE creator_id = ? AND at < ?").get(id, at);
    if (req.body?.confirm !== "OK") return res.json({ dry: true, before });
    if (before.linked) return res.status(400).json({ error: "Des ventes d'avant cette date ont déjà donné une commission : je ne les retire pas", before });
    db.prepare("UPDATE twizz_creators SET since_at = ? WHERE twizz_id = ?").run(at, id); db.prepare("DELETE FROM twizz_tx WHERE creator_id = ? AND at < ?").run(id, at);
    res.json({ ok: true, removed: before, left: db.prepare("SELECT COUNT(*) n, ROUND(COALESCE(SUM(net), 0), 2) net, MIN(at) first FROM twizz_tx WHERE creator_id = ?").get(id) }); });
  // « hors résultats » : la créatrice reste sur le site (contenu, profil, planning) mais ses ventes ne sont plus lues ni comptées.
  // Ce qui a déjà été importé depuis le début du mois est retiré du site (rien ne change sur Twizz ; on peut le relire en la remettant dans les résultats).
  app.post("/api/admin/twizz/nosales/:id", auth, admin, founder, (req, res) => { const id = String(req.params.id), on = !!(req.body && req.body.on), c = db.prepare("SELECT * FROM twizz_creators WHERE twizz_id = ?").get(id);
    if (!c) return res.status(404).json({ error: "Créatrice inconnue" });
    const m0 = monthStart(), cur = db.prepare("SELECT COUNT(*) n, ROUND(COALESCE(SUM(net), 0), 2) net, COALESCE(SUM(sale_id IS NOT NULL), 0) linked FROM twizz_tx WHERE creator_id = ? AND at >= ?").get(id, m0), old = db.prepare("SELECT COUNT(*) n, ROUND(COALESCE(SUM(net), 0), 2) net FROM twizz_tx WHERE creator_id = ? AND at < ?").get(id, m0);
    if (req.body?.confirm !== "OK") return res.json({ dry: true, on: !!c.no_sales, moisEnCours: cur, moisPasses: old });
    if (on && cur.linked) return res.status(400).json({ error: "Des ventes de ce mois ont déjà donné une commission à un chatter : je ne les retire pas", moisEnCours: cur });
    db.prepare("UPDATE twizz_creators SET no_sales = ? WHERE twizz_id = ?").run(on ? 1 : 0, id);
    if (on) db.prepare("DELETE FROM twizz_tx WHERE creator_id = ? AND at >= ?").run(id, m0); else catchUp(id);
    res.json({ ok: true, on, retire: on ? cur : null, moisPasses: old }); });
  app.get("/api/admin/twizz/catchup", auth, admin, founder, (req, res) => res.json({ last: S.get("twizz_backfill", null), byModel: db.prepare("SELECT m.name, COUNT(*) n, ROUND(SUM(t.net), 2) net, MIN(t.at) first FROM twizz_tx t JOIN models m ON m.id = t.model_id WHERE t.at >= ? AND t.refund = 0 GROUP BY m.name").all(monthStart()) }));
  app.post("/api/admin/twizz/sync", auth, admin, founder, async (req, res) => {
    try { const r = await sync("manuel"); res.json({ ...r, ...overview() }); } catch (e) { res.status(502).json({ error: e.message }); }
  });
  // vente Twizz sans chatter pointé : un manager la donne à quelqu'un (ou la laisse au CA de l'agence)
  app.post("/api/admin/twizz/tx/:id/assign", auth, admin, (req, res) => {
    const t = db.prepare("SELECT * FROM twizz_tx WHERE id = ?").get(String(req.params.id));
    if (!t || t.state !== "no_chatter") return res.status(404).json({ error: "Vente introuvable ou déjà traitée" });
    if (req.body?.none) { db.prepare("UPDATE twizz_tx SET state = 'ca_only' WHERE id = ?").run(t.id); return res.json(overview()); }
    const uid = +req.body?.user_id; if (!db.prepare("SELECT 1 FROM users WHERE id = ? AND active = 1").get(uid)) return res.status(400).json({ error: "Chatter introuvable" });
    if (!t.model_id) return res.status(400).json({ error: "Associe d'abord la créatrice Twizz à une créatrice du site" });
    makeSale(t, uid); log(req.user.id, "a", `**${req.user.username}** a attribué une vente Twizz (${r2(t.net)} € net)`, ""); res.json(overview());
  });
  // pour la page Ventes : les déclarations sont remplacées par l'import automatique
  app.get("/api/twizz/mode", auth, (req, res) => res.json({ auto: cfg().on, since: cfg().since }));

  // pour le temps réel (socket Twizz) : badge courant et identifiant du compte (champ sourceId du badge)
  const token = () => sess.cookies.token || null;
  const accountId = () => { try { return JSON.parse(Buffer.from(String(token()).split(".")[1], "base64url").toString()).sourceId || ""; } catch (e) { return ""; } };
  async function ensureAuth() { if (!token()) await reauth(true); return token(); }
  return { auto: () => cfg().on, since: () => cfg().since, backfill, sync, status: () => status, call, get, S, configured, fail, token, accountId, ensureAuth, reauth };
};
