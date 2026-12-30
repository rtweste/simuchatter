// Compte Twizz de chaque créatrice : publications sur son feed (file automatique) et vidéos de présentation.
// Connexion avec son pseudo Twizz et un mot de passe rangé dans Railway (variable TWIZZ_PW_<PSEUDO>), jamais dans la base.
// Discrétion : une requête à la fois, espacées, comme quelqu'un qui navigue ; rien n'est publié sans action d'un manager
// ou sans l'interrupteur « Publication automatique » du fondateur.
const fs = require("fs"), path = require("path"), crypto = require("crypto");
module.exports = function mount(app, db, auth, admin, { gest, notify, dataDir }) {
  const BASE = process.env.TWIZZ_BASE || "https://api.twizz.com";
  const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
  const TZ = "Europe/Paris", CHUNK = 5242880;   // morceaux de 5 Mo, comme l'appli Twizz
  const now = () => Date.now(), sleep = ms => new Promise(r => setTimeout(r, ms));
  const str = v => (v == null ? "" : String(v));
  const log = (...a) => { try { gest.log(...a); } catch (e) {} };
  const fail = msg => { const e = new Error(msg); e.twizz = true; return e; };
  const PRES_DIR = path.join(dataDir, "presentation"); fs.mkdirSync(PRES_DIR, { recursive: true });
  const FEED_DIR = path.join(dataDir, "feed-files"); fs.mkdirSync(FEED_DIR, { recursive: true });   // photos et vidéos du feed envoyées depuis l'ordinateur

  const S = {
    get(k, d) { const r = db.prepare("SELECT value FROM settings WHERE key = ?").get(k); if (!r) return d; try { return JSON.parse(r.value); } catch (e) { return r.value; } },
    set(k, v) { db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(k, JSON.stringify(v)); }
  };
  db.exec(`CREATE TABLE IF NOT EXISTS twizz_posts (id INTEGER PRIMARY KEY, creator_id TEXT NOT NULL, file TEXT NOT NULL, text TEXT NOT NULL DEFAULT '', blurred INTEGER NOT NULL DEFAULT 1,
      pos REAL NOT NULL, status TEXT NOT NULL DEFAULT 'queued', idem TEXT NOT NULL, feed_id TEXT, error TEXT, via TEXT, created_by INTEGER, created_at INTEGER NOT NULL, published_at INTEGER, published_by INTEGER);
    CREATE INDEX IF NOT EXISTS twizz_posts_q ON twizz_posts(creator_id, status, pos);
    CREATE TABLE IF NOT EXISTS twizz_pub_slots (creator_id TEXT NOT NULL, slot TEXT NOT NULL, post_id INTEGER, at INTEGER, PRIMARY KEY (creator_id, slot));
    CREATE TABLE IF NOT EXISTS twizz_pres (id INTEGER PRIMARY KEY, creator_id TEXT NOT NULL, name TEXT, type TEXT, size INTEGER, pos REAL NOT NULL, status TEXT NOT NULL DEFAULT 'queued',
      discover_id TEXT, error TEXT, via TEXT, created_by INTEGER, created_at INTEGER NOT NULL, sent_at INTEGER, sent_by INTEGER);`);
  if (!db.prepare("PRAGMA table_info(twizz_posts)").all().some(x => x.name === "cycles")) db.exec("ALTER TABLE twizz_posts ADD COLUMN cycles INTEGER NOT NULL DEFAULT 0");
  if (!db.prepare("PRAGMA table_info(twizz_posts)").all().some(x => x.name === "due_at")) db.exec("ALTER TABLE twizz_posts ADD COLUMN due_at INTEGER");
  if (!db.prepare("PRAGMA table_info(twizz_posts)").all().some(x => x.name === "norec")) db.exec("ALTER TABLE twizz_posts ADD COLUMN norec INTEGER NOT NULL DEFAULT 0");   // 1 : média introuvable, sort de la banque qui tourne
  if (!db.prepare("PRAGMA table_info(twizz_pres)").all().some(x => x.name === "cycles")) db.exec("ALTER TABLE twizz_pres ADD COLUMN cycles INTEGER NOT NULL DEFAULT 0");
  if (!db.prepare("PRAGMA table_info(twizz_pres)").all().some(x => x.name === "rejected")) db.exec("ALTER TABLE twizz_pres ADD COLUMN rejected INTEGER NOT NULL DEFAULT 0");
  const PRES_DAYS = 5, PRES_MAX = 5;   // Twizz : 5 jours au moins entre deux vidéos, 5 vidéos au plus sur le profil

  /* ---------- créatrices et mots de passe (variables Railway) ---------- */
  const varName = u => "TWIZZ_PW_" + str(u).toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "");
  const creators = () => db.prepare("SELECT c.twizz_id id, c.label, c.username, c.model_id, m.name model FROM twizz_creators c LEFT JOIN models m ON m.id = c.model_id WHERE COALESCE(c.hidden, 0) = 0 ORDER BY c.label").all();
  const creatorOf = cid => db.prepare("SELECT twizz_id id, label, username FROM twizz_creators WHERE twizz_id = ?").get(str(cid));
  const passOf = c => String((c && c.username && process.env[varName(c.username)]) || "").trim().replace(/^(["'])(.*)\1$/s, "$2").trim();   // espaces ou guillemets collés par erreur : retirés

  /* ---------- session de chaque créatrice ---------- */
  const SESS = S.get("twizz_csess", {}) || {};
  const saveSess = () => S.set("twizz_csess", SESS);
  const WIPE = {};   // suppression de tout le feed en cours, par créatrice
  const CHC = cid => { const c = S.get("twizz_pub_ch:" + cid, null); return c && c.exp > Date.now() ? c : null; };   // code de sécurité en attente pour une créatrice
  const STAT = S.get("twizz_cstat", {}) || {};   // dernier test / dernière erreur par créatrice (sans aucun secret)
  const setStat = (cid, o) => { STAT[cid] = { ...(STAT[cid] || {}), ...o, at: now() }; S.set("twizz_cstat", STAT); };
  let chain = Promise.resolve(), lastAt = 0;
  const queued = fn => { const p = chain.then(async () => { const w = lastAt + 1500 + Math.random() * 1200 - now(); if (w > 0) await sleep(w); try { return await fn(); } finally { lastAt = now(); } }); chain = p.catch(() => {}); return p; };
  const isBlocked = r => !r.json && (r.status === 403 || r.status === 503) && /cloudflare|just a moment|attention required|cf-ray|challenge/i.test(r.text);
  async function raw(cid, method, p, body, extra = {}) {
    const s = SESS[cid] || {};
    const headers = { Accept: "application/json, text/plain, */*", "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8", "User-Agent": UA, Origin: "https://www.twizz.com", Referer: "https://www.twizz.com/", ...extra };
    if (s.token) headers.Authorization = s.token;
    if (s.deviceId) headers["X-Device-Id"] = s.deviceId;
    if (s.cookies && Object.keys(s.cookies).length) headers.Cookie = Object.entries(s.cookies).map(([k, v]) => `${k}=${v}`).join("; ");
    const form = typeof FormData !== "undefined" && body instanceof FormData;
    if (body && !form) headers["Content-Type"] = "application/json";
    let r; try { r = await fetch(BASE + p, { method, headers, body: body ? (form ? body : JSON.stringify(body)) : undefined, signal: AbortSignal.timeout(form ? 120000 : 25000) }); }
    catch (e) { throw fail("Twizz ne répond pas (" + (e.name === "TimeoutError" ? "délai dépassé" : e.message) + ")"); }
    const sc = typeof r.headers.getSetCookie === "function" ? r.headers.getSetCookie() : [];
    if (sc.length) { s.cookies = s.cookies || {}; sc.forEach(c => { const kv = c.split(";")[0], i = kv.indexOf("="); if (i > 0) s.cookies[kv.slice(0, i).trim()] = kv.slice(i + 1).trim(); }); SESS[cid] = s; }
    const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch (e) {}
    return { status: r.status, json, text };
  }
  async function login(cid) {
    const c = creatorOf(cid); if (!c) throw fail("Créatrice inconnue");
    if (!c.username) throw fail("Pseudo Twizz de la créatrice inconnu : teste d'abord la connexion Twizz dans Réglages fondateur");
    const pw = passOf(c); if (!pw) throw fail(`Mot de passe absent : ajoute la variable ${varName(c.username)} dans Railway`);
    // un code envoyé par mail attend déjà : on n'en redemande pas un autre (sinon Twizz bloque l'envoi)
    const pend = CHC(cid); if (pend) throw fail(`Twizz attend le code de sécurité envoyé par mail${pend.email ? " à " + pend.email : ""} : entre-le dans Contenu`);
    const keep = {}; Object.keys((SESS[cid] && SESS[cid].cookies) || {}).forEach(k => { if (!/^(token|refreshToken)$/i.test(k)) keep[k] = SESS[cid].cookies[k]; });   // garde le cookie « appareil de confiance »
    SESS[cid] = { cookies: keep, deviceId: (SESS[cid] && SESS[cid].deviceId) || crypto.randomUUID() };
    const r = await raw(cid, "POST", "/auth/login", { usernameOrEmail: c.username, password: pw, remember: true, device: { userAgent: UA, platform: "MacIntel", language: "fr-FR", browser: "Chrome", os: "MacOS" } });
    if (isBlocked(r)) throw fail("Twizz bloque les requêtes du serveur (protection Cloudflare)");
    const d = (r.json && (r.json.data || r.json)) || {}, tok = d.token || (SESS[cid].cookies && SESS[cid].cookies.token);
    // nouvel appareil : Twizz envoie un code par mail à la créatrice, le fondateur le recopie dans Contenu
    if (!tok && d.step === "device-code" && d.challengeId) { const ch = { id: String(d.challengeId), email: String(d.maskedEmail || ""), exp: now() + (+d.codeExpiresIn || 600) * 1e3 }; S.set("twizz_pub_ch:" + cid, ch);
      throw fail(`Twizz demande un code de sécurité envoyé par mail${ch.email ? " à " + ch.email : ""} : entre-le dans Contenu`); }
    if (!tok && r.json && r.json.message === "security-code-send-limit") throw fail("Twizz a envoyé trop de codes à ce compte : réessaie dans 30 minutes");
    if (!tok) throw fail(r.json && r.json.message ? "Connexion refusée par Twizz : " + r.json.message : `Connexion refusée par Twizz (code ${r.status})`);
    Object.assign(SESS[cid], { token: tok, refreshToken: d.refreshToken || null, deviceId: d.deviceId || SESS[cid].deviceId, at: now() }); saveSess();
  }
  async function refresh(cid) {
    const s = SESS[cid]; if (!s || !s.refreshToken) return false;
    const r = await raw(cid, "POST", "/auth/refresh", { refreshToken: s.refreshToken, deviceId: s.deviceId });
    const d = r.json && (r.json.data || r.json); if (!d || !d.token) return false;
    s.token = d.token; if (d.refreshToken) s.refreshToken = d.refreshToken; saveSess(); return true;
  }
  const authP = {};
  const reauth = (cid, fresh) => authP[cid] || (authP[cid] = (async () => { const ok = !fresh && await refresh(cid).catch(() => false); if (!ok) await login(cid); })().finally(() => { delete authP[cid]; }));
  function call(cid, method, p, body, extra) {
    return queued(async () => {
      if (!SESS[cid] || !SESS[cid].token) { await reauth(cid, true); await sleep(600 + Math.random() * 700); }
      let r = await raw(cid, method, p, body, extra);
      if (isBlocked(r)) throw fail("Twizz bloque les requêtes du serveur (protection Cloudflare)");
      if (r.status === 401 || r.status === 403) { await reauth(cid); await sleep(600 + Math.random() * 700); r = await raw(cid, method, p, body, extra); }
      if (r.status === 429) throw fail("Twizz demande de ralentir (trop de requêtes)");
      if (r.status >= 400 || !r.json) throw fail(`Twizz a répondu une erreur (code ${r.status})${r.json && r.json.message ? " : " + r.json.message : ""}`);
      if (r.json && r.json.status && r.json.status !== 200 && r.json.message && !r.json.data) throw fail("Twizz a refusé : " + r.json.message);
      return r.json;
    });
  }
  const dataOf = j => (j && (j.data !== undefined ? j.data : j));

  // envoi d'un fichier sur le stockage Twizz (même méthode que l'appli : début, morceaux de 5 Mo, fin)
  async function upload(cid, file, folder) {
    const size = fs.statSync(file.path).size, parts = Math.max(1, Math.ceil(size / CHUNK));
    const init = dataOf(await call(cid, "POST", "/storage/init-upload", { filename: file.name, contentType: file.type, partNumbers: parts, totalSize: size, folder }));
    const urls = (init && (init.signedUrls || (init.data && init.data.signedUrls))) || [], uploadId = init && init.uploadId, fname = (init && init.filename) || file.name;
    if (!uploadId || urls.length < parts) throw fail("Twizz n'a pas préparé l'envoi du fichier");
    const fd = fs.openSync(file.path, "r"), done = [];
    try {
      for (let i = 0; i < parts; i++) {
        const len = Math.min(CHUNK, size - i * CHUNK), buf = Buffer.alloc(len); fs.readSync(fd, buf, 0, len, i * CHUNK);
        const u = typeof urls[i] === "string" ? urls[i] : (urls[i] && (urls[i].url || urls[i].signedUrl));
        let r; try { r = await fetch(u, { method: "PUT", headers: { "Content-Type": file.type }, body: buf, signal: AbortSignal.timeout(120000) }); } catch (e) { throw fail("Envoi du fichier interrompu : " + e.message); }
        const etag = r.headers.get("etag"); if (!r.ok || !etag) throw fail(`Envoi du fichier refusé (morceau ${i + 1}, code ${r.status})`);
        done.push({ ETag: etag, PartNumber: i + 1 });
      }
    } finally { fs.closeSync(fd); }
    const fin = await call(cid, "POST", "/storage/finalize-upload", { uploadId, parts: done, filename: fname });
    const m = fin && (fin.message || (fin.data && fin.data.message) || fin.data);
    if (!m || !m.Location) throw fail("Twizz n'a pas confirmé l'envoi du fichier");
    return { Location: m.Location, Key: m.Key, ETag: m.ETag, Bucket: m.Bucket, filename: file.name, size };
  }

  /* ---------- droits ---------- */
  const mgr = (req, res, next) => req.user.role === "admin" && req.user.rk !== "assistant" && !req.viewAs ? next() : res.status(403).json({ error: "Réservé aux managers" });
  const founder = (req, res, next) => req.user.rk === "founder" && !req.viewAs ? next() : res.status(403).json({ error: "Réservé au fondateur" });
  const wrap = fn => async (req, res) => { try { res.json(await fn(req, res)); } catch (e) { if (!e.twizz) console.error("Publications", e); res.status(e.code || 400).json({ error: e.message || "Erreur" }); } };
  const okC = cid => { const c = creatorOf(cid); if (!c) throw fail("Créatrice inconnue"); return c; };
  const autoOn = () => !!S.get("twizz_pub_auto", false);
  const ruleOf = cid => ({ on: false, times: ["19:00"], recycle: false, ...(S.get("twizz_pub_rule:" + cid, {}) || {}) });
  const presRuleOf = cid => ({ on: false, ...(S.get("twizz_pres_rule:" + cid, {}) || {}), days: PRES_DAYS });

  /* ---------- heures de Paris ---------- */
  const parisParts = ms => { const p = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(ms)).reduce((o, x) => (o[x.type] = x.value, o), {}); return p; };
  const parisMs = (date, hm) => { const guess = Date.parse(`${date}T${hm}:00Z`), p = parisParts(guess), asParis = Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`); return guess - (asParis - guess); };
  const dayOf = ms => { const p = parisParts(ms); return `${p.year}-${p.month}-${p.day}`; };
  const addDay = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const cleanTimes = L => [...new Set((Array.isArray(L) ? L : []).map(str).filter(t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)))].sort().slice(0, 6);
  function nextSlot(cid) {
    const R = ruleOf(cid); if (!R.on || !R.times.length) return null;
    const t = now(), d0 = dayOf(t);
    for (let k = 0; k < 3; k++) for (const hm of R.times) { const at = parisMs(addDay(d0, k), hm); if (at > t && !db.prepare("SELECT 1 FROM twizz_pub_slots WHERE creator_id = ? AND slot = ?").get(cid, addDay(d0, k) + " " + hm)) return at; }
    return null;
  }

  /* ---------- publier ---------- */
  const postRow = r => r && ({ ...r, file: (() => { try { return JSON.parse(r.file); } catch (e) { return {}; } })(), blurred: !!r.blurred });
  const busy = new Set();
  // Supprimer un post du feed Twizz supprime AUSSI son média du coffre quand le post pointe vers le coffre (constaté le 30/12).
  // On garde donc notre propre copie du média et on l'envoie comme un fichier : le coffre n'est plus jamais lié au post.
  async function copyVault(p) {
    const gone = m => Object.assign(fail(m), { gone: true });
    if (!p.file.album) throw gone("Photo introuvable dans le coffre Twizz");
    const d = dataOf(await call(p.creator_id, "GET", "/quick-files/album/" + encodeURIComponent(p.file.album)).catch(e => { throw /code 404|not found/i.test(e.message) ? gone("Catégorie du coffre introuvable sur Twizz") : e; }));
    const L = Array.isArray(d) ? d : (d && (d.files || d.quickFiles || d.items)); if (!Array.isArray(L)) throw fail("Lecture du coffre impossible");
    const raw = L.find(x => str(x._id || x.id || x.fileId) === str(p.file.id)); if (!raw) throw gone("Photo ou vidéo plus dans le coffre Twizz : ajoute-la de nouveau");
    const url = [raw.originalUrl, raw.downloadUrl, raw.sourceUrl, raw.mp4Url, raw.url, raw.Location, raw.path, raw.absolutePath].map(str).find(u => /^https:\/\//i.test(u) && !/\.m3u8(\?|$)/i.test(u)); if (!url) throw gone("Twizz ne donne pas d'adresse pour ce fichier");
    let x; try { x = await fetch(url, { headers: { Referer: "https://www.twizz.com/", Origin: "https://www.twizz.com", "User-Agent": UA }, signal: AbortSignal.timeout(120000) }); } catch (e) { throw fail("Copie du fichier interrompue : " + e.message); }
    const type = str(x.headers.get("content-type")).split(";")[0], want = p.file.kind === "video" ? "video" : "image";
    if (!x.ok) throw fail(`Copie du fichier refusée (code ${x.status})`);
    const ext = (new URL(url).pathname.match(/\.(jpe?g|png|webp|heic|gif|mp4|mov|webm)$/i) || [])[1] || (want === "video" ? "mp4" : /png/.test(type) ? "png" : /webp/.test(type) ? "webp" : "jpg");
    if (type && !type.startsWith(want + "/") && !/octet-stream/.test(type)) throw fail("Copie du fichier inattendue (" + type + ")");
    if (+x.headers.get("content-length") > 120 * 1048576) throw fail("Vidéo trop lourde pour être copiée");
    const buf = Buffer.from(await x.arrayBuffer()); if (buf.length < 1000) throw fail("Copie du fichier vide");
    try { const st = fs.statfsSync(FEED_DIR); if (st.bavail * st.bsize < buf.length + 200 * 1048576) throw fail("Disque du site plein : libère de la place dans Réglages (sauvegardes)"); } catch (e) { if (e.twizz) throw e; }
    const fn = crypto.randomUUID() + "." + ext.toLowerCase(); fs.writeFileSync(path.join(FEED_DIR, fn), buf);
    const file = { ...p.file, local: fn, vault: str(p.file.id), type: type.startsWith(want + "/") ? type : want === "video" ? "video/mp4" : ext.toLowerCase() === "png" ? "image/png" : ext.toLowerCase() === "webp" ? "image/webp" : "image/jpeg", name: p.file.name || (want === "video" ? "video." : "photo.") + ext.toLowerCase(), size: buf.length, thumb: want === "image" ? `/api/pub/posts/${p.id}/file` : p.file.thumb };
    db.prepare("UPDATE twizz_posts SET file = ? WHERE id = ?").run(JSON.stringify(file), p.id); p.file = file; return file;
  }
  async function publish(id, by, via) {
    const p = postRow(db.prepare("SELECT * FROM twizz_posts WHERE id = ?").get(id)); if (!p) throw fail("Publication introuvable");
    if (p.status === "published") throw fail("Déjà publiée");
    if (busy.has(id) || p.status === "publishing") throw fail("Publication déjà en cours");
    busy.add(id); db.prepare("UPDATE twizz_posts SET status = 'publishing', error = NULL WHERE id = ?").run(id);
    try {
      if (!p.file.local && p.file.kind !== "video") await copyVault(p);
      const f = new FormData(); f.set("isPrivate", p.blurred ? "true" : "false"); f.set("type", p.file.kind === "video" ? "video" : "photo"); f.set("text", p.text || "");
      // fichier envoyé depuis l'ordinateur : une photo part dans la requête, une vidéo passe d'abord par le stockage Twizz (comme sur le site de Twizz)
      if (p.file.local) { const fp = path.join(FEED_DIR, path.basename(p.file.local)); if (!fs.existsSync(fp)) throw fail("Fichier plus sur le serveur : ajoute-le de nouveau");
        if (p.file.kind === "video") { const up = await upload(p.creator_id, { path: fp, name: p.file.name || "video.mp4", type: p.file.type || "video/mp4" });
          f.append("videoFiles", JSON.stringify([{ Location: up.Location, Key: up.Key, ETag: up.ETag, Bucket: up.Bucket, filename: up.filename, size: up.size }])); }
        else f.append("files", new Blob([fs.readFileSync(fp)], { type: p.file.type || "image/jpeg" }), p.file.name || "photo.jpg"); }
      else f.set("quickFiles", str(p.file.id));
      // même clé à chaque nouvel essai : Twizz ne crée pas deux fois la même publication
      const j = await call(p.creator_id, "POST", "/feeds/creators", f, { "x-idempotency-key": p.idem });
      const d = dataOf(j) || {}; let fid = str(d._id || d.id || (d.feed && d.feed._id) || (d.newFeed && d.newFeed._id) || ""); PCACHE.delete("me:" + p.creator_id); rcDrop(p.creator_id);
      if (!fid) try { const L = dataOf(await call(p.creator_id, "GET", "/feeds/creators?page=1")); const A = Array.isArray(L) ? L : (L && (L.feeds || L.data || L.items)) || []; const top = A.slice().sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0))[0]; if (top && Date.now() - Date.parse(top.createdAt || 0) < 10 * 60e3) fid = str(top._id || top.id || ""); } catch (e) {}
      db.prepare("UPDATE twizz_posts SET status = 'published', feed_id = ?, published_at = ?, published_by = ?, via = ?, error = NULL WHERE id = ?").run(fid || null, now(), by || null, via, id);
      setStat(p.creator_id, { ok: true, error: null });
      log(by || 0, "a", `Publication sur le feed de **${(creatorOf(p.creator_id) || {}).label || "?"}**${via === "auto" ? " (automatique)" : ""}`, (p.text || "").slice(0, 80));
      return { ok: true, feedId: fid };
    } catch (e) {
      const media = e.gone || /MEDIA_FORBIDDEN/.test(e.message); if (!e.gone && media) e.message = "Twizz refuse cette photo : elle n'est plus dans le coffre, ajoute-la de nouveau";
      db.prepare("UPDATE twizz_posts SET status = 'failed', error = ? WHERE id = ?").run(str(e.message).slice(0, 300), id);
      setStat(p.creator_id, media ? { ok: true, error: null } : { ok: false, error: str(e.message).slice(0, 300) }); throw e;   // média perdu : le compte, lui, marche
    } finally { busy.delete(id); }
  }

  // banque qui tourne : la plus ancienne publication est retirée de Twizz puis republiée (même média, même description)
  async function recycle(id, by, via) {
    const p = postRow(db.prepare("SELECT * FROM twizz_posts WHERE id = ?").get(id)); if (!p) throw fail("Publication introuvable");
    if (p.status !== "published") throw fail("Seule une publication déjà publiée peut être republiée");
    // post lié au coffre : on copie d'abord le média, et l'ancien post reste sur Twizz (le retirer effacerait la photo du coffre)
    if (!p.file.local) { try { await copyVault(p); } catch (e) { db.prepare("UPDATE twizz_posts SET error = ?, norec = ? WHERE id = ?").run(str(e.message).slice(0, 300), e.gone ? 1 : 0, id); throw e; } }
    else if (p.feed_id) { try { await call(p.creator_id, "DELETE", `/feeds/creators/${encodeURIComponent(p.feed_id)}`); }
      catch (e) { if (!/code 404|not found|introuvable/i.test(e.message)) { db.prepare("UPDATE twizz_posts SET error = ? WHERE id = ?").run(("Retrait de l'ancienne publication impossible : " + e.message).slice(0, 300), id); throw e; } } }
    db.prepare("UPDATE twizz_posts SET status = 'queued', feed_id = NULL, idem = ?, cycles = cycles + 1 WHERE id = ?").run(crypto.randomUUID(), id);
    return publish(id, by, via);
  }

  /* ---------- vidéos de présentation ---------- */
  const presFile = r => path.join(PRES_DIR, `${r.id}${path.extname(r.name || "") || ".mp4"}`);
  const DEAD = ["REJECTED", "EXPIRED", "DELETED"];
  async function sendPres(id, by, via, L0) {
    const v = db.prepare("SELECT * FROM twizz_pres WHERE id = ?").get(id); if (!v) throw fail("Vidéo introuvable");
    if (busy.has("p" + id) || v.status === "sending") throw fail("Envoi déjà en cours");
    const fp = presFile(v); if (!fs.existsSync(fp)) throw fail("Fichier de la vidéo plus sur le serveur : ajoute-la de nouveau");
    const prev = v.status; busy.add("p" + id); db.prepare("UPDATE twizz_pres SET status = 'sending', error = NULL WHERE id = ?").run(id);
    try {
      const L = L0 || await presStats(v.creator_id, true);   // vidéos présentes sur le profil Twizz
      const own = v.discover_id ? L.find(x => x.id === v.discover_id) : null;   // son ancienne mise en ligne, encore sur le profil
      if (own && !DEAD.includes(own.status)) throw fail("Cette vidéo tourne déjà sur le profil Twizz");
      const up = await upload(v.creator_id, { path: fp, name: v.name || "presentation.mp4", type: v.type || "video/mp4" }, "discover");
      // on retire son ancienne copie terminée ; sinon, profil plein : d'abord une refusée ou terminée, puis la plus ancienne
      const old = own || (L.length >= PRES_MAX ? [...L].sort((a, b) => (DEAD.includes(b.status) - DEAD.includes(a.status)) || (Date.parse(a.from || 0) - Date.parse(b.from || 0)))[0] : null);
      if (old) {
        try { await call(v.creator_id, "DELETE", `/discover/${encodeURIComponent(old.id)}`); }
        catch (e) { if (!/code 404|not found|introuvable/i.test(e.message)) throw fail("Suppression de la plus ancienne vidéo impossible : " + e.message); }
        db.prepare("UPDATE twizz_pres SET discover_id = NULL WHERE creator_id = ? AND discover_id = ?").run(v.creator_id, old.id);
      }
      const j = await call(v.creator_id, "POST", "/discover", { videoFiles: [up] }, { "x-idempotency-key": crypto.randomUUID() });
      const d = dataOf(j) || {}, did = str(d._id || d.id || (Array.isArray(d) && d[0] && d[0]._id) || "");
      db.prepare("UPDATE twizz_pres SET status = 'sent', discover_id = ?, sent_at = ?, sent_by = ?, via = ?, error = NULL, rejected = 0, cycles = cycles + ? WHERE id = ?").run(did || null, now(), by || null, via, v.sent_at ? 1 : 0, id);
      PSTATS.delete(v.creator_id); setStat(v.creator_id, { ok: true, error: null });
      log(by || 0, "a", `Nouvelle vidéo de présentation pour **${(creatorOf(v.creator_id) || {}).label || "?"}**${via === "auto" ? " (automatique)" : ""}`, "");
      return { ok: true };
    } catch (e) {
      if (prev === "sent") db.prepare("UPDATE twizz_pres SET status = 'sent', error = ? WHERE id = ?").run(str(e.message).slice(0, 300), id);   // reste dans la banque
      else db.prepare("UPDATE twizz_pres SET status = 'failed', error = ? WHERE id = ?").run(str(e.message).slice(0, 300), id);
      setStat(v.creator_id, { ok: false, error: str(e.message).slice(0, 300) }); throw e;
    } finally { busy.delete("p" + id); }
  }
  // statistiques Twizz des vidéos (vues, clics, statut) : gardées 30 min pour ne pas redemander
  const PSTATS = new Map();
  async function presStats(cid, fresh) {
    const c = PSTATS.get(cid); if (c && !fresh && now() - c.at < 30 * 60e3) return c.list;
    const d = dataOf(await call(cid, "GET", "/discover/creator"));
    const L = Array.isArray(d) ? d : (d && (d.discovers || d.items || d.data || d.list)) || [];
    const thumb = f => { const t = (f && f.thumbnails) || []; const x = t.find(y => y.type === "CLEAR") || t[0]; return str((x && (x.absolutePath || x.url)) || (f && f.url) || ""); };
    const list = L.map(x => { const st = x.stats || {}, views = +st.views || 0, clicks = +st.clicks || 0;
      return { id: str(x._id || x.id), status: str(x.status || "ACTIVE").toUpperCase(), from: x.createdAt || null, to: x.updatedAt || null, views, clicks, conv: views ? Math.round(clicks / views * 1000) / 10 : 0, subs: +st.subscribers || 0, thumb: thumb(x.file), url: str(x.file && x.file.url) }; })
      .sort((a, b) => Date.parse(b.from || 0) - Date.parse(a.from || 0));
    const newest = Math.max(0, ...list.map(x => Date.parse(x.from || 0) || 0)); if (newest > (+S.get("twizz_pres_seen:" + cid, 0) || 0)) S.set("twizz_pres_seen:" + cid, newest);
    const on = new Set(list.map(x => x.id));   // vidéos retirées du profil (à la main sur Twizz) : elles reprennent leur tour dans la banque
    const st = new Map(list.map(x => [x.id, x.status]));   // et les vidéos refusées ne repartent plus toutes seules
    db.prepare("SELECT id, discover_id FROM twizz_pres WHERE creator_id = ? AND discover_id IS NOT NULL AND status != 'sending'").all(cid).forEach(v => {
      if (!on.has(v.discover_id)) db.prepare("UPDATE twizz_pres SET discover_id = NULL WHERE id = ?").run(v.id);
      else if (st.get(v.discover_id) === "REJECTED") db.prepare("UPDATE twizz_pres SET rejected = 1 WHERE id = ?").run(v.id); });
    PSTATS.set(cid, { at: now(), list }); return list;
  }

  /* ---------- automatique (fondateur) : chaque minute ---------- */
  async function tick() {
    const t = now();
    // publications programmées à une date précise depuis Profils Twizz : elles partent même si l'automatique est coupé
    for (const p of db.prepare("SELECT id, due_at, creator_id FROM twizz_posts WHERE status = 'scheduled' AND due_at <= ? ORDER BY due_at").all(t)) {
      if (t - p.due_at > 2 * 3600e3) { db.prepare("UPDATE twizz_posts SET status = 'failed', error = ? WHERE id = ?").run("Heure dépassée de plus de 2 h (site arrêté à ce moment-là) : rien n'a été publié", p.id); continue; }
      await publish(p.id, null, "programmée").catch(e => console.error("Publication programmée", p.creator_id, e.message));
    }
    if (!autoOn()) return;
    for (const c of creators()) {
      const R = ruleOf(c.id);
      if (R.on && R.times.length) for (const hm of R.times) {
        const d = dayOf(t), at = parisMs(d, hm), slot = d + " " + hm;
        if (t < at || t - at > 2 * 3600e3) continue;   // créneau passé depuis plus de 2 h (serveur arrêté) : on ne rattrape pas
        if (db.prepare("SELECT 1 FROM twizz_pub_slots WHERE creator_id = ? AND slot = ?").get(c.id, slot)) continue;
        const next = db.prepare("SELECT id FROM twizz_posts WHERE creator_id = ? AND status = 'queued' ORDER BY pos LIMIT 1").get(c.id);
        const old = !next && R.recycle ? db.prepare("SELECT id FROM twizz_posts WHERE creator_id = ? AND status = 'published' AND norec = 0 ORDER BY published_at LIMIT 1").get(c.id) : null;
        db.prepare("INSERT OR IGNORE INTO twizz_pub_slots (creator_id, slot, post_id, at) VALUES (?,?,?,?)").run(c.id, slot, next ? next.id : old ? old.id : null, t);
        if (next) await publish(next.id, null, "auto").catch(e => console.error("Publication automatique", c.label, e.message));
        else if (old) { let o = old; for (let k = 0; k < 6 && o; k++) { let gone = false; await recycle(o.id, null, "auto").catch(e => { gone = !!e.gone; console.error("Republication automatique", c.label, e.message); });
          o = gone ? db.prepare("SELECT id FROM twizz_posts WHERE creator_id = ? AND status = 'published' AND norec = 0 ORDER BY published_at LIMIT 1").get(c.id) : null; } }   // média disparu : on passe au suivant
        else log(0, "a", `File de publications vide pour **${c.label}** : rien n'a été publié à ${hm}`, "");
      }
      if (presRuleOf(c.id).on && t >= presNext(c.id)) {
        const key = "twizz_pres_try:" + c.id; if (t - (+S.get(key, 0) || 0) > 6 * 3600e3) { S.set(key, t); await autoPres(c).catch(e => console.error("Vidéo de présentation automatique", c.label, e.message)); }
      }
    }
  }
  setInterval(() => { tick().catch(e => console.error("Publications automatiques", e.message)); }, 60e3);
  // vidéos de présentation : 5 jours après la dernière (site ou Twizz) ; d'abord les jamais postées, puis la banque repart de la plus ancienne
  function presNext(cid) {
    const local = db.prepare("SELECT MAX(sent_at) t FROM twizz_pres WHERE creator_id = ?").get(cid).t || 0;
    return Math.max(local, +S.get("twizz_pres_seen:" + cid, 0) || 0) + PRES_DAYS * 864e5;
  }
  // la suivante : une jamais postée, sinon la plus ancienne de la banque qui n'est plus sur le profil ou dont la mise en ligne est terminée
  function presCandidate(cid, L) {
    const q = db.prepare("SELECT id FROM twizz_pres WHERE creator_id = ? AND status = 'queued' ORDER BY pos LIMIT 1").get(cid); if (q) return q.id;
    const on = new Map((L || []).map(x => [x.id, x.status]));
    const r = db.prepare("SELECT * FROM twizz_pres WHERE creator_id = ? AND status = 'sent' AND rejected = 0 ORDER BY sent_at").all(cid)
      .find(v => fs.existsSync(presFile(v)) && (!L || !v.discover_id || !on.has(v.discover_id) || DEAD.includes(on.get(v.discover_id))));
    return r ? r.id : null;
  }
  async function autoPres(c) {
    if (!presCandidate(c.id, null)) return;   // banque vide : aucune requête
    const L = await presStats(c.id, true);
    if (now() < presNext(c.id)) return;   // une vidéo a été mise directement sur Twizz il y a moins de 5 jours
    const id = presCandidate(c.id, L); if (!id) return;
    return sendPres(id, null, "auto", L);
  }

  /* ---------- API ---------- */
  const summary = c => {
    const q = db.prepare("SELECT COUNT(*) n FROM twizz_posts WHERE creator_id = ? AND status = 'queued'").get(c.id).n;
    const pq = db.prepare("SELECT COUNT(*) n FROM twizz_pres WHERE creator_id = ? AND status = 'queued'").get(c.id).n;
    const last = db.prepare("SELECT MAX(published_at) t FROM twizz_posts WHERE creator_id = ? AND status = 'published'").get(c.id).t;
    return { id: c.id, label: c.label, username: c.username || null, model: c.model || null, varName: c.username ? varName(c.username) : null, hasPassword: !!passOf(c),
      connected: !!(SESS[c.id] && SESS[c.id].token), stat: STAT[c.id] || null, challenge: (x => x ? { email: x.email, exp: x.exp } : null)(CHC(c.id)), wipe: WIPE[c.id] || null, queue: q, presQueue: pq, lastPublished: last || null, next: autoOn() ? nextSlot(c.id) : null, rule: ruleOf(c.id), presRule: presRuleOf(c.id) };
  };
  /* ---------- profils Twizz (fondateur) : lecture du compte de la créatrice, avec sa propre session ---------- */
  const okU = u => (/^https?:\/\//i.test(str(u)) ? str(u) : "");
  const thumbF = f => { if (!f) return ""; if (typeof f === "string") return okU(f); const t = f.thumbnails || [], x = t.find(y => y && y.type === "CLEAR") || t[0]; return okU((x && (x.absolutePath || x.url)) || f.thumbnailUrl || f.absolutePath || f.url); };
  const isVid = f => /video/i.test(str(f && (f.type || f.mimeType || f.fileType))) || /\.(mp4|mov|webm|m3u8)(\?|$)/i.test(str(f && f.url));
  const numO = v => (v == null || v === "" || !isFinite(+v) ? null : +v);
  const listOf = d => (Array.isArray(d) ? d : (d && (d.data || d.items || d.list || d.collections || d.feeds || d.docs)) || []);
  const collOf = x => { const F = Array.isArray(x.files) ? x.files : Array.isArray(x.medias) ? x.medias : [], vids = F.filter(isVid).length, th = x.thumbnail || x.cover || F.find(f => f && f.isThumbnail) || F[0];
    return { id: str(x._id || x.id), title: str(x.title || x.name || "Sans titre"), price: numO(x.price ?? x.amount), hidden: !!(x.isHidden ?? x.hidden ?? x.isHide), photos: F.length ? F.length - vids : numO(x.imagesCount ?? x.filesCount), videos: F.length ? vids : numO(x.videosCount),
      cover: thumbF(th), sales: numO(x.purchaseCount ?? x.purchasesCount ?? x.salesCount ?? x.buyersCount ?? (Array.isArray(x.buyers) ? x.buyers.length : null)), net: numO(x.totalNet ?? x.revenue ?? x.earnings), order: numO(x.order), at: x.createdAt || null }; };
  // forme d'une réponse Twizz, sans les valeurs sensibles : sert à brancher une nouvelle lecture sans deviner
  const SENS = /token|pass|secret|iban|bic|bank|mail|phone|address|birth|dob|siret|stripe|card|ip$|lastname|firstname|legal|document|identity|verif|selfie|sponsor/i;
  const shape = (v, k = "", d = 0) => { if (v == null) return null; if (SENS.test(k)) return "(masqué)";
    if (Array.isArray(v)) return d > 5 ? `[${v.length}]` : { "[]": v.length, of: v.length ? shape(v[0], k, d + 1) : null };
    if (typeof v === "object") return d > 5 ? "{…}" : Object.fromEntries(Object.keys(v).slice(0, 60).map(x => [x, shape(v[x], x, d + 1)]));
    if (typeof v === "string") return /^https?:\/\//i.test(v) ? "url:" + v.split("?")[0].slice(0, 70) : v.length > 40 ? v.slice(0, 40) + "…(" + v.length + ")" : v;
    return v; };
  const PROBES = { me: "/users/me", feed: "/feeds/creators?page=1", collections: "/collections/creators?page=1", promotionsUser: "/promotions/user", discover: "/discover/creator", albums: "/quick-files/albums", automation: "/automation", blocked: "/block-fans", unlock: "/unlock-link", scripts: "/scripts" };
  // mémoire des lectures : une page déjà lue se rouvre tout de suite, sans redemander à Twizz (30 min, vidée dès qu'on modifie quelque chose sur ce profil, ou avec « Relire Twizz »)
  app.use("/api/pub", (req, res, next) => { if (req.method !== "GET") res.on("finish", () => rcDrop()); next(); });
  const RC = new Map(), RC_TTL = 30 * 60e3, rcDrop = cid => { for (const k of [...RC.keys()]) if (!cid || k.startsWith(cid + "|")) RC.delete(k); };
  app.use("/api/twizz/profile/:cid", auth, founder, (req, res, next) => { const cid = str(req.params.cid);
    if (req.method !== "GET") { res.on("finish", () => rcDrop(cid)); return next(); }
    if (/[?&]shape=|\/probe/.test(req.originalUrl)) return next();
    const fresh = /[?&]fresh=/.test(req.originalUrl), key = cid + "|" + req.originalUrl.replace(/([?&])fresh=[^&]*&?/, "$1").replace(/[?&]$/, ""), hit = RC.get(key);
    if (hit && !fresh && now() - hit.at < RC_TTL) return res.json(hit.body);
    const json = res.json.bind(res); res.json = body => { if (res.statusCode === 200 && body && !body.error && !body.histError && !body.segError && !body.statsError) { RC.set(key, { at: now(), body }); if (RC.size > 400) RC.delete(RC.keys().next().value); } return json(body); }; next(); });
  app.get("/api/twizz/profile", auth, founder, wrap(async () => ({ creators: creators().map(c => ({ id: c.id, name: c.model || c.label, username: c.username || null, hasPassword: !!passOf(c), connected: !!(SESS[c.id] && SESS[c.id].token), varName: c.username ? varName(c.username) : null })) })));
  app.get("/api/twizz/profile/:cid/probe", auth, founder, wrap(async req => { const c = okC(req.params.cid), only = str(req.query.only).split(",").filter(Boolean), out = {};
    const P = { ...PROBES, monetizations: `/users/creator/${encodeURIComponent(c.id)}/monetizations` };
    for (const [k, p] of Object.entries(P)) { if (only.length && !only.includes(k)) continue; try { out[k] = { path: p, shape: shape(await call(c.id, "GET", p)) }; } catch (e) { out[k] = { path: p, error: str(e.message).slice(0, 160) }; } }
    return out; }));
  const PCACHE = new Map();
  /* ---------- collections : détail, création depuis le coffre, titre et prix, masquer, supprimer, ordre ---------- */
  const cDrop = cid => { PCACHE.delete("col:" + cid); PCACHE.delete("me:" + cid); };
  const cPath = id => "/collections/creators/" + encodeURIComponent(id);
  app.get("/api/twizz/profile/:cid/collections/:id", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)), d = dataOf(await call(c.id, "GET", "/collections/creators/data/" + encodeURIComponent(req.params.id))) || {};
    if (req.query.shape) return { shape: shape(d) };
    const x = d.collection || d, F = Array.isArray(x.files) ? x.files : Array.isArray(d.files) ? d.files : [];
    return { ...collOf(x), files: F.map(f => ({ ...vFile(f), free: f.isPrivate === false, cover: !!f.isThumbnail })) }; }));
  app.post("/api/twizz/profile/:cid/collections", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)), b = req.body || {}, title = str(b.title).trim().slice(0, 80), price = Math.round((+String(b.price).replace(",", ".") || 0) * 100) / 100;
    const seen = new Set(), L = (Array.isArray(b.files) ? b.files : []).map(f => ({ id: str(f && f.id), free: !!(f && f.free), cover: !!(f && f.cover) })).filter(f => f.id && !seen.has(f.id) && seen.add(f.id)).slice(0, 100);
    const desc = str(b.description).trim().slice(0, 1000);
    if (!title) throw fail("Donne un titre à la collection"); if (!desc) throw fail("Écris la description de la collection"); if (!(price > 0)) throw fail("Donne un prix à la collection"); if (!L.length) throw fail("Choisis au moins un média dans le coffre");
    if (L.every(f => f.free)) throw fail("Au moins un média doit rester payant");
    const ci = Math.max(0, L.findIndex(f => f.cover)), f = new FormData();
    f.set("title", title); f.set("description", desc); f.set("price", String(price)); f.set("isMediaPush", "false"); f.set("fileIds", "[]");
    f.set("quickFiles", JSON.stringify(L.map((x, i) => ({ id: x.id, fileId: x.id, isPrivate: !x.free, isThumbnail: i === ci }))));
    const j = await call(c.id, "POST", "/collections/creators", f, { "x-idempotency-key": str(b.idem).slice(0, 80) || crypto.randomUUID() }), d = dataOf(j) || {}; cDrop(c.id);
    log(req.user.id, "a", `Collection créée sur le profil de **${c.label}**`, `${title} · ${price} € · ${L.length} média(s)`); return { ok: true, id: str(d._id || d.id || (d.collection && d.collection._id) || "") }; }));
  app.put("/api/twizz/profile/:cid/collections/:id", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)), b = req.body || {}, title = str(b.title).trim().slice(0, 80), price = Math.round((+String(b.price).replace(",", ".") || 0) * 100) / 100;
    if (!title) throw fail("Donne un titre à la collection"); if (!(price > 0)) throw fail("Donne un prix à la collection");
    await call(c.id, "PUT", cPath(req.params.id), { title, price }); cDrop(c.id); log(req.user.id, "a", `Collection modifiée sur le profil de **${c.label}**`, `${title} · ${price} €`); return { ok: true }; }));
  app.post("/api/twizz/profile/:cid/collections/:id/hide", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)); await call(c.id, "PUT", "/collections/creators/hide/" + encodeURIComponent(req.params.id)); cDrop(c.id);
    log(req.user.id, "a", `Collection masquée ou remise en ligne sur le profil de **${c.label}**`, str((req.body || {}).title).slice(0, 80)); return { ok: true }; }));
  app.post("/api/twizz/profile/:cid/collections/:id/order", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)), targetId = str((req.body || {}).targetId); if (!targetId) throw fail("Position manquante");
    await call(c.id, "PUT", "/collections/creators/setOrder/" + encodeURIComponent(req.params.id), { targetId }); cDrop(c.id); return { ok: true }; }));
  app.delete("/api/twizz/profile/:cid/collections/:id", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)); await call(c.id, "DELETE", cPath(req.params.id)); cDrop(c.id);
    log(req.user.id, "a", `Collection supprimée du profil de **${c.label}**`, str(req.query.title).slice(0, 80)); return { ok: true }; }));

  /* ---------- publications depuis Profils Twizz : maintenant ou à une date, annuler, retirer du profil ---------- */
  const pubRow = r => { const p = postRow(r); return { id: p.id, status: p.status, text: p.text, private: p.blurred, at: p.due_at || null, error: p.error || null, kind: p.file.kind || "image", thumb: p.file.local ? (p.file.kind === "image" ? `/api/pub/posts/${p.id}/file` : "") : str(p.file.thumb) }; };
  app.get("/api/twizz/profile/:cid/posts", auth, founder, wrap(async req => { const c = okC(req.params.cid);
    return { scheduled: db.prepare("SELECT * FROM twizz_posts WHERE creator_id = ? AND status = 'scheduled' ORDER BY due_at").all(c.id).map(pubRow),
      failed: db.prepare("SELECT * FROM twizz_posts WHERE creator_id = ? AND status = 'failed' AND due_at IS NOT NULL ORDER BY due_at DESC LIMIT 10").all(c.id).map(pubRow) }; }));
  app.post("/api/twizz/profile/:cid/posts", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)), b = req.body || {}, text = str(b.text).slice(0, 2000), blurred = b.free ? 0 : 1;
    let due = null; if (b.date || b.time) { if (!/^\d{4}-\d{2}-\d{2}$/.test(str(b.date)) || !/^\d{2}:\d{2}$/.test(str(b.time))) throw fail("Choisis un jour et une heure"); due = parisMs(b.date, b.time);
      if (!(due > now() + 60e3)) throw fail("Choisis une heure à venir"); if (due > now() + 90 * 86400e3) throw fail("Pas plus de 90 jours à l'avance"); }
    let id;
    if (b.postId) { id = parseInt(b.postId, 10); const p = db.prepare("SELECT * FROM twizz_posts WHERE id = ? AND creator_id = ?").get(id, c.id); if (!p || p.status !== "draft") throw fail("Fichier introuvable : ajoute-le de nouveau");
      db.prepare("UPDATE twizz_posts SET text = ?, blurred = ? WHERE id = ?").run(text, blurred, id); }
    else { const f = b.file || {}; if (!f.id || !["image", "video"].includes(f.kind)) throw fail("Choisis un média dans le coffre");
      id = db.prepare("INSERT INTO twizz_posts (creator_id, file, text, blurred, pos, status, idem, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)")
        .run(c.id, JSON.stringify({ id: str(f.id), kind: f.kind, thumb: str(f.thumb).slice(0, 1500) }), text, blurred, 0, "draft", crypto.randomUUID(), req.user.id, now()).lastInsertRowid; }
    if (due) { db.prepare("UPDATE twizz_posts SET status = 'scheduled', due_at = ? WHERE id = ?").run(due, id); log(req.user.id, "a", `Publication programmée sur le feed de **${c.label}**`, text.slice(0, 80)); return { ok: true, id, at: due }; }
    db.prepare("UPDATE twizz_posts SET due_at = ? WHERE id = ?").run(now(), id);
    const r = await publish(id, req.user.id, "manual"); return { ok: true, id, feedId: r.feedId }; }));
  app.delete("/api/twizz/profile/:cid/posts/:id", auth, founder, wrap(async req => { const c = okC(req.params.cid), id = parseInt(req.params.id, 10), p = db.prepare("SELECT * FROM twizz_posts WHERE id = ? AND creator_id = ?").get(id, c.id);
    if (!p) throw fail("Publication introuvable"); if (!["scheduled", "draft", "failed"].includes(p.status)) throw fail("Cette publication est déjà partie");
    db.prepare("DELETE FROM twizz_posts WHERE id = ?").run(id); try { const f = JSON.parse(p.file || "{}"); if (f.local) fs.unlinkSync(path.join(FEED_DIR, path.basename(f.local))); } catch (e) {} return { ok: true }; }));
  app.delete("/api/twizz/profile/:cid/feed/:fid", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)); await call(c.id, "DELETE", `/feeds/creators/${encodeURIComponent(req.params.fid)}`);
    db.prepare("UPDATE twizz_posts SET feed_id = NULL WHERE creator_id = ? AND feed_id = ?").run(c.id, str(req.params.fid)); PCACHE.delete("me:" + c.id);
    log(req.user.id, "a", `Publication retirée du feed de **${c.label}**`, str(req.query.text).slice(0, 80)); return { ok: true }; }));

  /* ---------- réglages : abonnement et codes promo ---------- */
  const PDUR = { unlimited: ["UNLIMITED", 0], h6: ["HOURS", 6], h12: ["HOURS", 12], h24: ["HOURS", 24], d2: ["DAYS", 2], d7: ["DAYS", 7] };
  const promoOf = x => ({ id: str(x._id || x.id), code: str(x.code), discount: +x.discount || 0, pct: str(x.discountType) !== "CURRENCY", on: str(x.promoOn) === "MEDIA_PUSH" ? "media" : "sub", active: x.isActive !== false && (str(x.expireTimeType) === "UNLIMITED" || !x.expiresOn || Date.parse(x.expiresOn) > Date.now()), uses: +x.numberOfUses || 0, unlimited: str(x.expireTimeType) === "UNLIMITED", end: x.expiresOn || null, at: x.createdAt || null });
  app.get("/api/twizz/profile/:cid/settings", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid));
    const m = dataOf(await call(c.id, "GET", `/users/creator/${encodeURIComponent(c.id)}/monetizations`)) || {}, pr = listOf(dataOf(await call(c.id, "GET", "/promotions/user"))).map(promoOf).filter(x => x.id);
    return { monthly: numO(m.monthlyPrice), quarterly: numO(m.trimestrialPrice), promos: pr, limits: { min: 5, monthly: 300, quarterly: 500 }, readAt: now() }; }));
  app.put("/api/twizz/profile/:cid/subscription", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)), b = req.body || {}, mo = Math.round(+b.monthly), q = b.quarterly == null || b.quarterly === "" ? null : Math.round(+b.quarterly);
    if (!(mo >= 5 && mo <= 300)) throw fail("Le prix du mois doit être entre 5 € et 300 €"); if (q != null && !(q >= 5 && q <= 500)) throw fail("Le prix des 3 mois doit être entre 5 € et 500 €");
    const body = { monthlyPrice: mo }; if (q != null) body.trimestrialPrice = q;
    const j = await call(c.id, "PUT", "/users/creator/monetizations", body); PCACHE.delete("me:" + c.id);
    log(req.user.id, "a", `Abonnement de **${c.label}** modifié`, `${mo} € par mois${q != null ? ` · ${q} € les 3 mois` : " · pas d'offre 3 mois"}`); return { ok: true, message: str(j && (j.message || (j.data && j.data.message)) || "") }; }));
  app.post("/api/twizz/profile/:cid/promos", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)), b = req.body || {}, code = str(b.code).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 30), pct = b.pct !== false, discount = Math.round(+b.discount), d = PDUR[str(b.dur)];
    if (code.length < 3) throw fail("Le code doit faire au moins 3 lettres ou chiffres"); if (!d) throw fail("Choisis une durée"); if (!(discount > 0) || (pct && discount > 100)) throw fail(pct ? "La remise doit être entre 1 % et 100 %" : "Donne le montant de la remise");
    const j = await call(c.id, "POST", "/promotions", { code, discount, discountType: pct ? "PERCENTAGE" : "CURRENCY", promoOn: b.on === "media" ? "MEDIA_PUSH" : "SUBSCRIBERS", expireTimeType: d[0], expireTime: d[1] });
    if (j && j.error) throw fail(j.error === "PROMOTION_CODE_EXIST" ? "Ce code existe déjà sur Twizz" : "Twizz a refusé : " + str(j.error).slice(0, 120)); PCACHE.delete("me:" + c.id);
    log(req.user.id, "a", `Code promo créé pour **${c.label}**`, `${code} · −${discount}${pct ? " %" : " €"}`); return { ok: true }; }));
  app.delete("/api/twizz/profile/:cid/promos/:id", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)); await call(c.id, "DELETE", "/promotions/" + encodeURIComponent(req.params.id)); PCACHE.delete("me:" + c.id);
    log(req.user.id, "a", `Code promo supprimé pour **${c.label}**`, str(req.query.code).slice(0, 30)); return { ok: true }; }));

  /* ---------- réglages : messages automatiques (nouvel abonné, renouvellement, désabonnement, réabonnement) ---------- */
  const AUTOF = ["newSubscriber", "renewSubscription", "unsubscribe", "resubscribe"];
  const okF = f => { if (!AUTOF.includes(f)) throw fail("Message automatique inconnu"); return f; };
  const aFile = f => ({ id: str(f.id || f._id || f.fileId), thumb: thumbF(f) || (/\.mp4/i.test(str(f.url)) ? "" : str(f.url)), video: /\.mp4/i.test(str(f.url)) || isVid(f), free: f.isPrivate === false });
  app.get("/api/twizz/profile/:cid/auto", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)), d = dataOf(await call(c.id, "GET", "/automation")) || {};
    return { items: AUTOF.map(k => { const x = d[k] || {}, F = Array.isArray(x.fileIds) ? x.fileIds.filter(Boolean) : []; return { id: k, on: str(x.status) === "active", text: str(x.text), files: F.map(aFile) }; }), readAt: now() }; }));
  app.get("/api/twizz/profile/:cid/auto/:field", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)), k = okF(req.params.field), d = dataOf(await call(c.id, "GET", "/automation/fieldData?field=" + k)) || {};
    if (req.query.shape) return { shape: shape(d) };
    return { id: k, text: str(d.text), price: +d.price || 0, promo: d.promo ? { discount: +d.discount || 0, pct: str(d.discountType) !== "CURRENCY" } : null, files: (Array.isArray(d.fileIds) ? d.fileIds.filter(Boolean) : []).map(aFile).filter(f => f.id) }; }));
  app.post("/api/twizz/profile/:cid/auto/:field/toggle", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)), k = okF(req.params.field); await call(c.id, "PATCH", "/automation/updateStatus", { fieldName: k });
    log(req.user.id, "a", `Message automatique de **${c.label}** activé ou coupé`, k); return { ok: true }; }));
  app.put("/api/twizz/profile/:cid/auto/:field", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)), k = okF(req.params.field), b = req.body || {}, text = str(b.text).trim().slice(0, 2000), price = Math.max(0, Math.round(+b.price || 0));
    if (!text) throw fail("Écris le texte du message"); if (price > 500) throw fail("Prix trop élevé");
    const seen = new Set(), L = (Array.isArray(b.files) ? b.files : []).map(f => ({ id: str(f && f.id), isPrivate: price > 0 ? !(f && f.free) : false })).filter(f => f.id && !seen.has(f.id) && seen.add(f.id)).slice(0, 10);
    if (price > 0 && !L.some(f => f.isPrivate)) throw fail("Avec un prix, au moins un média doit être payant");
    const cur = dataOf(await call(c.id, "GET", "/automation/fieldData?field=" + k)) || {};   // la promotion déjà réglée sur Twizz est gardée telle quelle
    const f = new FormData(); f.set("price", String(price)); f.set("text", text);
    if (price > 0 && cur.promo && cur.discount) { f.set("promo", "true"); f.set("discount", String(cur.discount)); f.set("discountType", str(cur.discountType || "PERCENTAGE")); if (cur.expireTimeType) f.set("expireTimeType", str(cur.expireTimeType)); if (cur.expireTime != null) f.set("expireTime", String(cur.expireTime)); } else f.set("promo", "false");
    f.set("fileIds", "[]"); f.set("quickFiles", JSON.stringify(L)); f.set("type", k);
    const stOf = async () => str(((dataOf(await call(c.id, "GET", "/automation")) || {})[k] || {}).status) === "active", wasOn = await stOf();
    const j = await call(c.id, "PATCH", "/automation/update", f); if (j && j.error) throw fail("Twizz a refusé : " + str(j.error || j.message).slice(0, 140));
    // Twizz active le message à chaque enregistrement : on le remet dans l'état où il était (coupé reste coupé)
    let on = await stOf(); if (on !== wasOn) { await call(c.id, "PATCH", "/automation/updateStatus", { fieldName: k }); on = await stOf(); }
    if (on !== wasOn) throw fail(`Le message est enregistré, mais il est resté ${on ? "ACTIVÉ" : "coupé"} sur Twizz : vérifie l'interrupteur`);
    log(req.user.id, "a", `Message automatique de **${c.label}** modifié`, `${k} · ${text.slice(0, 60)}`); return { ok: true }; }));

  /* ---------- réglages : liens de déblocage (un média vendu par un lien, sans compte) et fans bloqués ---------- */
  const ulOf = x => { const f = (Array.isArray(x.files) ? x.files[0] : null) || x.file || {}, end = x.expiresOn || null, off = str(x.status || "active").toLowerCase() !== "active" || (end && Date.parse(end) < Date.now());
    return { id: str(x._id || x.id), title: str(x.title || "").trim(), price: numO(x.price), fanPrice: numO(x.fanPrice), net: numO(x.creatorPrice), slug: str(x.slug || ""), url: /^https?:\/\//.test(str(x.link)) ? str(x.link) : (x.slug ? "https://www.twizz.com/decrypt?token=" + encodeURIComponent(str(x.slug)) : ""), expired: !!off, end, at: x.createdAt || null,
      clicks: +x.numberOfClicks || 0, sales: +x.numberOfUnlocks || 0, revenue: +(x.totalEarning ?? x.totalEarnings) || 0, thumb: thumbF(f), video: isVid(f) || /\.mp4/i.test(str(f.url)) }; };
  app.get("/api/twizz/profile/:cid/unlock", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)), d = dataOf(await call(c.id, "GET", `/unlock-link/search?creatorId=${encodeURIComponent(c.id)}&limit=50&offset=0&sortBy=createdAt`));
    if (req.query.shape) return { shape: shape(d) };
    const L = Array.isArray(d) ? d : (d && (d.decrypts || d.unlockLinks || d.links || d.items || d.data || d.results || d.docs)) || []; return { items: L.map(ulOf).filter(x => x.id), total: numO(d && (d.total ?? d.count)) ?? L.length, readAt: now() }; }));
  app.get("/api/twizz/profile/:cid/unlock/:id", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)), d = dataOf(await call(c.id, "GET", "/unlock-link/details/" + encodeURIComponent(req.params.id))); return { shape: shape(d) }; }));
  app.post("/api/twizz/profile/:cid/unlock", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)), b = req.body || {}, title = str(b.title).trim().slice(0, 80), price = Math.round(+b.price), fileId = str(b.fileId);
    if (!title) throw fail("Donne un titre au lien"); if (!(price >= 5)) throw fail("Le prix doit être de 5 € au moins"); if (price > 500) throw fail("Prix trop élevé"); if (!fileId) throw fail("Choisis un média dans le coffre");
    const f = new FormData(); f.set("title", title); f.set("price", String(price)); f.set("isMultipleLink", "true"); f.set("isInfiniteUnlocks", "true"); f.set("numberMaxOfUnlocks", "1000"); f.append("quickFiles", fileId);
    const d = dataOf(await call(c.id, "POST", "/unlock-link", f)) || {}, slug = str(d.token || d.slug || "");
    log(req.user.id, "a", `Lien de déblocage créé pour **${c.label}**`, `${title} · ${price} €`); return { ok: true, url: slug ? "https://twizz.com/unlockLink?token=" + encodeURIComponent(slug) : "" }; }));   // jamais d.url : c'est l'adresse du média lui-même
  app.post("/api/twizz/profile/:cid/unlock/:id/expire", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)); await call(c.id, "PUT", "/unlock-link/expires/" + encodeURIComponent(req.params.id));
    log(req.user.id, "a", `Lien de déblocage arrêté pour **${c.label}**`, str((req.body || {}).title).slice(0, 80)); return { ok: true }; }));
  app.get("/api/twizz/profile/:cid/blocked", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)), j = await call(c.id, "GET", "/block-fans"), L = Array.isArray(j) ? j : listOf(dataOf(j));
    return { items: L.map(x => ({ id: str(x._id || x.id), name: str(x.name || ""), username: str(x.username || ""), since: x.blockedSince || null })).filter(x => x.id) }; }));
  app.post("/api/twizz/profile/:cid/blocked/:id/unblock", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)); await call(c.id, "POST", "/block-fans/unblock/" + encodeURIComponent(req.params.id));
    log(req.user.id, "a", `Fan débloqué pour **${c.label}**`, str((req.body || {}).username).slice(0, 60)); return { ok: true }; }));

  /* ---------- réglages : liens de suivi (savoir d'où viennent les abonnés) ---------- */
  const tkOf = (x, on) => { const st = x.stats || x; return { id: str(x._id || x.id), title: str(x.title || x.name || ""), token: str(x.token || x.slug || ""), url: /^https?:\/\//.test(str(x.link || x.url)) ? str(x.link || x.url) : "", on: x.isActive != null ? !!x.isActive : on, at: x.createdAt || null,
    clicks: +(st.totalNumberOfClicks ?? st.clicks ?? st.numberOfClicks ?? st.totalClicks) || 0, subs: +(st.subscribers ?? st.numberOfSubscribers ?? st.totalSubscribers ?? st.subscriptions) || 0, signups: +(st.signups ?? st.registrations ?? st.numberOfSignups ?? st.followers) || 0, revenue: +(st.revenue ?? st.totalRevenue ?? st.earnings ?? st.totalEarning) || 0 }; };
  app.get("/api/twizz/profile/:cid/track", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)), get = async on => { const j = await call(c.id, "GET", "/track-links?isActive=" + on), d = dataOf(j), dd = d && !Array.isArray(d) && d.data !== undefined ? d.data : d; return dd; };
    const a = await get(true); if (req.query.shape) return { shape: shape(a) }; const b = await get(false), arr = d => Array.isArray(d) ? d : (d && (d.trackLinks || d.trackingLinks || d.links || d.items || d.docs)) || [];
    const items = [...arr(a).map(x => tkOf(x, true)), ...arr(b).map(x => tkOf(x, false))].filter(x => x.id);
    for (const x of items.filter(y => y.on).slice(0, 8)) { try { const d = await tkDet(c.id, x.id); x.url = d.url; x.subs = d.subs; x.revenue = d.revenue; x.full = true; } catch (e) {} }   // abonnés et gains : seulement dans le détail de chaque lien
    return { items, readAt: now() }; }));
  const tkDet = async (cid, id) => { const d0 = dataOf(await call(cid, "GET", "/track-links/details?token=" + encodeURIComponent(id))), d = d0 && d0.data !== undefined && !d0._id ? d0.data : d0 || {}, u = str(d.publicLink);
    return { raw: d, id: str(d._id || id), title: str(d.title || ""), url: /^https?:\/\//.test(u) ? u : "", clicks: +d.totalNumberOfClicks || 0, subs: +d.totalNumberOfSubscribers || 0, revenue: +d.totalEarnings || 0,
      days: (Array.isArray(d.clicks) ? d.clicks : []).map(k => ({ d: str(k.clicksDate || k.date).slice(0, 10), n: +k.numberOfClicks || 0 })).filter(k => k.d).slice(-60) }; };
  app.get("/api/twizz/profile/:cid/track/:id", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)), d = await tkDet(c.id, req.params.id); if (req.query.shape) return { shape: shape(d.raw) }; delete d.raw; return d; }));
  app.post("/api/twizz/profile/:cid/track", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)), title = str((req.body || {}).title).trim().slice(0, 60); if (!title) throw fail("Donne un nom au lien");
    await call(c.id, "POST", "/track-links", { title }); log(req.user.id, "a", `Lien de suivi créé pour **${c.label}**`, title); return { ok: true }; }));
  app.post("/api/twizz/profile/:cid/track/:id/toggle", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)), on = !!(req.body || {}).on; await call(c.id, "PATCH", "/track-links/pos/" + encodeURIComponent(req.params.id), { isActive: on });
    log(req.user.id, "a", `Lien de suivi ${on ? "réactivé" : "mis en pause"} pour **${c.label}**`, str((req.body || {}).title).slice(0, 60)); return { ok: true }; }));
  app.delete("/api/twizz/profile/:cid/track/:id", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)); await call(c.id, "DELETE", "/track-links/" + encodeURIComponent(req.params.id));
    log(req.user.id, "a", `Lien de suivi supprimé pour **${c.label}**`, str(req.query.title).slice(0, 60)); return { ok: true }; }));

  /* ---------- profil : nom, bio et photo (les informations personnelles sont renvoyées telles quelles, jamais montrées ni modifiées) ---------- */
  app.put("/api/twizz/profile/:cid/me", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)), b = req.body || {}, name = str(b.name).trim().slice(0, 60), bio = str(b.bio).slice(0, 1000);
    if (!name) throw fail("Le nom ne peut pas être vide");
    // même envoi que le site de Twizz : ses informations privées relues à l'instant (jamais montrées), plus la ville, le nom et la bio
    const infos = async () => dataOf(await call(c.id, "GET", "/users/infos?ipi=true")) || {};
    const me = await infos(), priv = me.privateInfos; if (!priv || typeof priv !== "object" || !Object.keys(priv).length) throw fail("Twizz n'a pas donné les informations du compte : rien n'a été envoyé");
    const snap = JSON.stringify(priv);
    await call(c.id, "PUT", "/users/me", { ...priv, city: me.city, name, description: bio });
    const after = await infos(); PCACHE.delete("me:" + c.id);
    log(req.user.id, "a", `Profil de **${c.label}** modifié (nom ou bio)`, name);
    return { ok: true, name: str(after.name), bio: str(after.description), privateSame: JSON.stringify(after.privateInfos) === snap }; }));
  app.post("/api/twizz/profile/:cid/avatar", auth, founder, (req, res) => { const chunks = []; let n = 0, dead = false;
    let c, type; try { c = needPw(okC(req.params.cid)); type = str(req.headers["content-type"]).split(";")[0]; if (!/^image\/(jpeg|png|webp)$/.test(type)) throw fail("Envoie une image JPG, PNG ou WebP"); } catch (e) { return res.status(400).json({ error: e.message }); }
    req.on("data", ch => { n += ch.length; if (n > 15 * 1024 * 1024) { dead = true; req.destroy(); } else chunks.push(ch); });
    req.on("end", async () => { if (dead) return; try { const f = new FormData(); f.append("avatar", new Blob([Buffer.concat(chunks)], { type }), "avatar." + type.split("/")[1].replace("jpeg", "jpg"));
        await call(c.id, "PUT", "/users/me/avatar", f); PCACHE.delete("me:" + c.id); log(req.user.id, "a", `Photo de profil de **${c.label}** changée`, ""); res.json({ ok: true }); } catch (e) { res.status(400).json({ error: e.message }); } });
    req.on("error", () => { if (!res.headersSent) res.status(400).json({ error: "Envoi interrompu" }); }); });

  /* ---------- envois push : un message (avec ou sans média) envoyé d'un coup à un groupe de fans ---------- */
  const SEGS = ["subscribers", "followers", "oldFollowers", "fansWhoWrote"];
  app.get("/api/twizz/profile/:cid/push", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid));
    let sg = null, sgErr = null, hd = {}, hErr = null;
    if (req.query.part !== "history") try { sg = dataOf(await call(c.id, "GET", "/mediapush/segmentation")); } catch (e) { sgErr = e.message; }
    if (req.query.part !== "segments") try { hd = dataOf(await call(c.id, "GET", "/earning/creator/mediaPushHistory?limit=10&offset=0")) || {}; } catch (e) { hErr = e.message; }
    if (req.query.shape) return { seg: shape(sg), sgErr, hist: shape(hd), hErr };
    const num = k => { const x = sg && sg[k]; return x == null ? null : typeof x === "object" ? numO(x.num ?? x.count ?? x.total) : numO(x); };
    const L = Array.isArray(hd) ? hd : (hd.data || hd.items || []);
    return { segments: SEGS.map(k => ({ id: k, n: num(k), locked: !!(sg && sg[k] && typeof sg[k] === "object" && (sg[k].isLimitReached || sg[k].disabled || sg[k].locked)) })), total: numO(hd.totalGenerated),
      history: L.map(x => { const F = Array.isArray(x.files) ? x.files : Array.isArray(x.medias) ? x.medias : []; return { id: str(x._id || x.id || x.mediaPushId), text: str(x.text || x.message || ""), price: numO(x.price), at: x.createdAt || x.date || null, sent: numO(x.totalSent ?? x.numberOfReceivers ?? x.sent ?? x.receivers), sales: numO(x.totalPurchases ?? x.numberOfPurchases ?? x.purchases ?? x.sales), revenue: numO(x.totalGenerated ?? x.totalRevenue ?? x.revenue ?? x.generated ?? x.total_amount), thumb: thumbF(F[0]) || str(x.thumbnail || ""), files: F.length }; }), segError: sgErr, histError: hErr, readAt: now() }; }));
  app.post("/api/twizz/profile/:cid/push", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)), b = req.body || {}, text = str(b.text).trim().slice(0, 2000), price = Math.max(0, Math.round(+b.price || 0));
    const seg = (Array.isArray(b.segments) ? b.segments : []).filter(x => SEGS.includes(x)); if (!seg.length) throw fail("Choisis à qui envoyer"); if (!text) throw fail("Écris le message");
    if (str(b.confirm) !== "ENVOYER") throw fail("Confirmation manquante");
    const seen = new Set(), L = (Array.isArray(b.files) ? b.files : []).map(f => ({ id: str(f && f.id), fileId: str(f && f.id), isPrivate: price > 0 ? !(f && f.free) : false })).filter(f => f.id && !seen.has(f.id) && seen.add(f.id)).slice(0, 20);
    if (price > 0 && !L.some(f => f.isPrivate)) throw fail("Avec un prix, il faut au moins un média payant"); if (price > 500) throw fail("Prix trop élevé");
    const f = new FormData(); f.set("text", text); f.set("price", String(price)); f.set("isConversation", "false"); f.set("segmentation", JSON.stringify(seg));
    let j; if (!L.length) j = await call(c.id, "POST", "/mediapush/message", f, { "x-idempotency-key": str(b.idem).slice(0, 80) || crypto.randomUUID() });
    else { f.set("conversationId", ""); f.set("receivers", "[]"); f.set("fileIds", "[]"); f.set("quickFiles", JSON.stringify(L)); j = await call(c.id, "POST", "/mediapush/v2", f, { "x-idempotency-key": str(b.idem).slice(0, 80) || crypto.randomUUID() }); }
    const msg = str(j && (j.message || (j.data && j.data.message)) || ""); if (/once-a-week/i.test(msg)) throw fail("Twizz refuse : les intéressés et les anciens abonnés ne peuvent recevoir qu'un envoi par semaine");
    log(req.user.id, "a", `Envoi push pour **${c.label}**`, `${seg.join(", ")} · ${price ? price + " €" : "gratuit"} · ${text.slice(0, 60)}`); return { ok: true }; }));
  app.delete("/api/twizz/profile/:cid/push/:id", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)); await call(c.id, "DELETE", "/mediapush/mediaOrMessagePush/" + encodeURIComponent(req.params.id));
    log(req.user.id, "a", `Envoi push retiré pour **${c.label}**`, ""); return { ok: true }; }));

  /* ---------- lives : voir le live programmé et l'historique, programmer un live, l'annuler ---------- */
  const lvOf = x => { const sd = x.scheduleData || {}, m = sd.media || x.scheduleMedia || x.media || x.thumbnail || {}; return { id: str(x._id || x.id), at: sd.dateTime || x.dateTime || x.scheduledAt || x.startedAt || x.createdAt || null, text: str(sd.message || x.message || x.title || ""), access: str(x.access || ""), price: numO(x.amount ?? x.price), freeSubs: !!x.isFreeForSubscribers, chat: x.isChatAll ? "all" : x.isChatSubscribers ? "subs" : "none", status: str(x.status || ""), type: str(x.startType || ""),
    thumb: typeof m === "string" ? m : str(m.url || m.absolutePath || thumbF(m) || ""), viewers: numO(x.totalViewers ?? x.viewers ?? x.numberOfViewers ?? x.reservationsCount), revenue: numO(x.revenue && typeof x.revenue === "object" ? x.revenue.total : (x.totalRevenue ?? x.revenue ?? x.totalEarning ?? x.totalAmount)), duration: numO(x.duration) }; };
  const arrOf = d => Array.isArray(d) ? d : (d && (d.lives || d.data || d.items || d.docs || d.results)) || (d && d._id ? [d] : []);
  app.get("/api/twizz/profile/:cid/lives", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid));
    let sc = null, scErr = null, hi = null, hiErr = null; try { sc = dataOf(await call(c.id, "GET", "/streaming/lives/schedule/creator/" + encodeURIComponent(c.id))); } catch (e) { scErr = e.message; }
    try { hi = dataOf(await call(c.id, "GET", "/streaming/creator/lives/history")); } catch (e) { hiErr = e.message; }
    if (req.query.shape) return { sc: shape(sc), scErr, hi: shape(hi), hiErr };
    return { scheduled: (sc && sc.event ? [sc.event] : sc && "event" in sc ? [] : arrOf(sc)).map(lvOf).filter(x => x.id), liveNow: !!(sc && sc.currentStream), total: numO(hi && hi.total), history: arrOf(hi).map(lvOf).filter(x => x.id).slice(0, 30), error: scErr || hiErr || null, readAt: now() }; }));
  app.post("/api/twizz/profile/:cid/lives", auth, founder, (req, res) => { const chunks = []; let n = 0, dead = false, c, type, o;
    try { c = needPw(okC(req.params.cid)); type = str(req.headers["content-type"]).split(";")[0]; if (!/^image\/(jpeg|png|webp)$/.test(type)) throw fail("L'image du live doit être en JPG, PNG ou WebP");
      o = JSON.parse(decodeURIComponent(str(req.headers["x-live"]) || "{}")); if (str(o.confirm) !== "PROGRAMMER") throw fail("Confirmation manquante");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(str(o.date)) || !/^\d{2}:\d{2}$/.test(str(o.time))) throw fail("Choisis un jour et une heure"); o.due = parisMs(o.date, o.time); if (!(o.due > now() + 10 * 60e3)) throw fail("Choisis une heure à venir (10 minutes au moins)");
      o.price = Math.max(0, Math.round(+o.price || 0)); if (o.price > 500) throw fail("Prix trop élevé"); if (!["all", "subscribers"].includes(o.access)) throw fail("Choisis qui peut venir");
    } catch (e) { return res.status(400).json({ error: e.message }); }
    req.on("data", ch => { n += ch.length; if (n > 15 * 1024 * 1024) { dead = true; req.destroy(); } else chunks.push(ch); });
    req.on("end", async () => { if (dead) return; try { if (!n) throw fail("Ajoute l'image du live");
        const f = new FormData(); f.append("access", o.access); f.append("amount", String(o.price)); f.append("isChatSubscribers", o.chat === "subs" ? "true" : "false"); f.append("isChatAll", o.chat === "all" ? "true" : "false"); f.append("isFreeForSubscribers", o.freeSubs ? "true" : "false");
        f.append("startType", "schedule"); f.append("streamType", "normal"); f.append("isFromMobile", "false"); f.append("scheduleData[dateTime]", new Date(o.due).toString()); f.append("scheduleData[message]", str(o.text).slice(0, 500));
        f.append("scheduleMedia", new Blob([Buffer.concat(chunks)], { type }), "live." + type.split("/")[1].replace("jpeg", "jpg"));
        const j = await call(c.id, "POST", "/streaming/live", f), d = dataOf(j) || {}; if (d.error) throw fail(d.error === "programmed-live-already-exist" ? "Un live est déjà programmé : Twizz n'en accepte qu'un à la fois" : d.error === "live-daily-quota-consumed" ? "Le temps de live du jour est épuisé" : "Twizz a refusé : " + str(d.error).slice(0, 120));
        log(req.user.id, "a", `Live programmé pour **${c.label}**`, `${o.date} ${o.time} · ${o.price ? o.price + " €" : "gratuit"}`); if (app.locals.mplanLive) app.locals.mplanLive(c.id, o.due, str(d._id || ""), req.user.id); res.json({ ok: true, id: str(d._id || ""), at: o.due }); } catch (e) { res.status(400).json({ error: e.message }); } });
    req.on("error", () => { if (!res.headersSent) res.status(400).json({ error: "Envoi interrompu" }); }); });
  app.delete("/api/twizz/profile/:cid/lives/:id", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)); await call(c.id, "DELETE", "/streaming/live/" + encodeURIComponent(req.params.id)); if (app.locals.mplanLiveCancel) app.locals.mplanLiveCancel(req.params.id);
    log(req.user.id, "a", `Live programmé annulé pour **${c.label}**`, ""); return { ok: true }; }));

  /* ---------- coffre de la créatrice (catégories et médias), avec sa propre session ---------- */
  const VTMP = path.join(dataDir || require("os").tmpdir(), "twizz-vault-tmp"); try { fs.mkdirSync(VTMP, { recursive: true }); for (const f of fs.readdirSync(VTMP)) try { fs.unlinkSync(path.join(VTMP, f)); } catch (e) {} } catch (e) {}
  const vKind = f => /audio/i.test(str(f && (f.type || f.mimeType))) || f.isAudio ? "audio" : isVid(f) || /video/i.test(str(f && f.mimeType)) ? "video" : "image";
  const vFile = f => ({ id: str(f._id || f.id || f.fileId), kind: vKind(f), thumb: thumbF(f), name: str(f.originalFileName || f.title || f.name || "").slice(0, 120), size: numO(f.size), at: f.createdAt || null });
  const vAlbum = a => { const F = Array.isArray(a.files) ? a.files : []; return { id: str(a._id || a.id), name: str(a.name || a.title || "Sans nom"), type: str(a.type) === "audio" ? "audio" : "media", count: +(a.filesNumber ?? a.filesCount ?? a.count ?? F.length) || 0, covers: F.slice(0, 3).map(thumbF).filter(Boolean), cover: thumbF(F[0] || a.cover) }; };
  const vDrop = cid => { for (const k of [...PCACHE.keys()]) if (k.startsWith("v:" + cid)) PCACHE.delete(k); };
  const vGet = async (cid, key, p, fresh) => { const k = "v:" + cid + ":" + key, hit = PCACHE.get(k); if (hit && !fresh && now() - hit.at < 120e3) return hit.d; const d = dataOf(await call(cid, "GET", p)); PCACHE.set(k, { at: now(), d }); return d; };
  const needPw = c => { if (!passOf(c)) throw fail(`Ce profil n'est pas encore relié : ajoute le mot de passe Twizz de ${c.label} dans Railway (variable ${c.username ? varName(c.username) : "TWIZZ_PW_…"})`); return c; };
  app.get("/api/twizz/profile/:cid/vault", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)); const albums = listOf(await vGet(c.id, "albums", "/quick-files/albums", req.query.fresh)).map(vAlbum).filter(a => a.id);
    albums.forEach(a => { if (a.covers.length) return; const hit = PCACHE.get("v:" + c.id + ":a:" + a.id), d = hit && hit.d, L = Array.isArray(d) ? d : (d && (d.files || d.quickFiles || d.items)) || []; a.covers = L.filter(f => vKind(f) !== "audio").slice(0, 3).map(thumbF).filter(Boolean); });   // aperçus : ceux des catégories déjà ouvertes
    return { albums, readAt: now() }; }));
  app.get("/api/twizz/profile/:cid/vault/:album", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)), d = await vGet(c.id, "a:" + req.params.album, "/quick-files/album/" + encodeURIComponent(req.params.album), req.query.fresh);
    const L = Array.isArray(d) ? d : (d && (d.files || d.quickFiles || d.items)) || []; return { name: str(d && !Array.isArray(d) && (d.name || d.title) || ""), files: L.map(vFile).filter(f => f.id) }; }));
  // téléchargement d'un média du coffre avec la session de la créatrice (ne dépend pas du compte agence) ; ?check=1 : dit seulement si c'est possible
  app.get("/api/twizz/profile/:cid/vault/:album/:fid/download", auth, founder, async (req, res) => {
    try {
      const c = needPw(okC(req.params.cid)), d = await vGet(c.id, "a:" + req.params.album, "/quick-files/album/" + encodeURIComponent(req.params.album));
      const L = Array.isArray(d) ? d : (d && (d.files || d.quickFiles || d.items)) || [], raw = L.find(x => str(x._id || x.id || x.fileId) === req.params.fid);
      if (!raw) return res.status(404).json({ error: "Média introuvable dans cette catégorie" });
      const f = vFile(raw), cand = [raw.originalUrl, raw.downloadUrl, raw.sourceUrl, raw.mp4Url, raw.url, raw.Location, raw.path, raw.absolutePath].map(str).filter(u => /^https:\/\//i.test(u));
      const url = cand.find(u => !/\.m3u8(\?|$)/i.test(u)) || cand[0]; if (!url) return res.status(400).json({ error: "Twizz ne donne pas d'adresse pour ce fichier" });
      const host = new URL(url).hostname; if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|\[)/i.test(host) || !host.includes(".")) return res.status(400).json({ error: "Adresse refusée" });
      const base = (f.name || `${f.kind === "video" ? "video" : f.kind === "audio" ? "audio" : "photo"}-${f.id}`).replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[^\w .-]+/g, "_").slice(0, 80) || "media";
      const hd = { Referer: "https://www.twizz.com/", Origin: "https://www.twizz.com", "User-Agent": "Mozilla/5.0" };
      if (/\.m3u8(\?|$)/i.test(url)) {   // vidéo en flux : ffmpeg la recolle en un seul MP4
        if (req.query.check) return res.json({ ok: true });
        const { spawn } = require("child_process"), ff = spawn("ffmpeg", ["-loglevel", "error", "-headers", `Referer: ${hd.Referer}\r\nOrigin: ${hd.Origin}\r\n`, "-i", url, "-c", "copy", "-bsf:a", "aac_adtstoasc", "-movflags", "frag_keyframe+empty_moov", "-f", "mp4", "pipe:1"]);
        let sent = false; ff.on("error", () => { if (!sent && !res.headersSent) res.status(500).json({ error: "Conversion indisponible sur le serveur" }); });
        ff.stdout.once("data", () => { sent = true; }); res.setHeader("Content-Type", "video/mp4"); res.setHeader("Content-Disposition", `attachment; filename="${base}.mp4"`);
        ff.stdout.pipe(res); req.on("close", () => ff.kill("SIGKILL")); return; }
      const ac = new AbortController(), r = await fetch(url, { headers: hd, signal: ac.signal }); if (!r.ok || !r.body) { ac.abort(); return res.status(502).json({ error: `Twizz a refusé le fichier (code ${r.status})` }); }
      if (req.query.check) { ac.abort(); return res.json({ ok: true }); }
      const ct = str(r.headers.get("content-type")) || (f.kind === "video" ? "video/mp4" : "image/jpeg"), ext = (url.split("?")[0].match(/\.([a-z0-9]{2,5})$/i) || [])[1] || (ct.includes("mp4") ? "mp4" : ct.includes("quicktime") ? "mov" : ct.includes("png") ? "png" : ct.includes("webp") ? "webp" : ct.includes("mpeg") ? "mp3" : f.kind === "video" ? "mp4" : "jpg");
      res.setHeader("Content-Type", ct); const len = r.headers.get("content-length"); if (len) res.setHeader("Content-Length", len);
      res.setHeader("Content-Disposition", `attachment; filename="${base}.${ext.toLowerCase()}"`);
      req.on("close", () => { if (!res.writableEnded) ac.abort(); });
      require("stream").Readable.fromWeb(r.body).on("error", () => res.destroy()).pipe(res);
    } catch (e) { if (!res.headersSent) res.status(400).json({ error: e.message || "Erreur" }); }
  });
  app.post("/api/twizz/profile/:cid/vault", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)), name = str((req.body || {}).name).trim().slice(0, 60), type = (req.body || {}).type === "audio" ? "audio" : "photos-videos";
    if (!name) throw fail("Donne un nom à la catégorie"); const d = dataOf(await call(c.id, "POST", "/quick-files/album", { name, type })) || {}; vDrop(c.id);
    log(req.user.id, "a", `Coffre de **${c.label}** : catégorie créée`, name); return { ok: true, id: str(d._id || d.id || (d.album && d.album._id) || "") }; }));
  app.delete("/api/twizz/profile/:cid/vault/:album", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)); await call(c.id, "DELETE", "/quick-files/album/" + encodeURIComponent(req.params.album)); vDrop(c.id);
    log(req.user.id, "a", `Coffre de **${c.label}** : catégorie supprimée`, str(req.query.name).slice(0, 60)); return { ok: true }; }));
  app.post("/api/twizz/profile/:cid/vault/:album/delete", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)), ids = (Array.isArray((req.body || {}).ids) ? req.body.ids : []).map(str).filter(Boolean).slice(0, 200);
    if (!ids.length) throw fail("Aucun média choisi"); await call(c.id, "DELETE", "/quick-files/album/files", { albumId: str(req.params.album), filesId: ids }); vDrop(c.id);
    log(req.user.id, "a", `Coffre de **${c.label}** : ${ids.length} média(s) supprimé(s)`); return { ok: true, n: ids.length }; }));
  app.post("/api/twizz/profile/:cid/vault/:album/upload", auth, founder, (req, res) => {
    let fp = null; const done = (code, o) => { if (fp) fs.unlink(fp, () => {}); if (!res.headersSent) res.status(code).json(o); };
    try {
      const c = needPw(okC(req.params.cid)), type = str(req.headers["content-type"]).split(";")[0], name = decodeURIComponent(str(req.headers["x-file-name"] || "media")).replace(/[\\/]/g, "_").slice(0, 120);
      const kind = /^image\//.test(type) ? "image" : /^video\//.test(type) ? "video" : null; if (!kind) return done(400, { error: "Envoie une photo ou une vidéo" });
      const max = (kind === "video" ? 500 : 40) * 1024 * 1024, len = parseInt(req.headers["content-length"] || "0", 10); if (len > max) return done(400, { error: kind === "video" ? "Vidéo trop lourde (500 Mo au plus)" : "Photo trop lourde (40 Mo au plus)" });
      try { const st = fs.statfsSync(VTMP); if (st.bavail * st.bsize < (len || 0) + 50 * 1024 * 1024) return done(507, { error: "Disque du site plein : libère de la place avant d'envoyer" }); } catch (e) {}
      fp = path.join(VTMP, crypto.randomUUID() + (path.extname(name) || "").toLowerCase().replace(/[^.a-z0-9]/g, "").slice(0, 6)); const out = fs.createWriteStream(fp); let n = 0, dead = false;
      req.on("data", ch => { n += ch.length; if (n > max && !dead) { dead = true; req.destroy(); out.destroy(); done(400, { error: "Fichier trop lourd" }); } });
      req.on("aborted", () => { dead = true; out.destroy(); if (fp) fs.unlink(fp, () => {}); });
      req.pipe(out);
      out.on("error", () => { if (!dead) { dead = true; done(500, { error: "Le fichier n'a pas pu être enregistré" }); } });
      out.on("finish", async () => { if (dead) return;
        try { const f = new FormData();
          if (kind === "video") { const up = await upload(c.id, { path: fp, name, type }, "quickFiles"); f.append("videoFiles", JSON.stringify([{ Location: up.Location, isPrivate: false, Key: up.Key, ETag: up.ETag, Bucket: up.Bucket, filename: up.filename, size: up.size }])); }
          else f.append("quickFiles", new Blob([fs.readFileSync(fp)], { type }), name);
          await call(c.id, "POST", "/quick-files/upload/" + encodeURIComponent(req.params.album), f); vDrop(c.id);
          log(req.user.id, "a", `Coffre de **${c.label}** : média ajouté`, name); done(200, { ok: true, kind });
        } catch (e) { done(e.twizz ? 502 : 500, { error: str(e.message).slice(0, 300) }); } });
    } catch (e) { done(400, { error: e.message || "Erreur" }); }
  });

  const postOf = x => { const F = Array.isArray(x.files) ? x.files : [], f = F[0]; return { id: str(x._id || x.id), text: str(x.text), likes: +x.totalLike || 0, private: !!x.isPrivate, at: x.createdAt || null, thumb: thumbF(f), video: str(x.type) === "video" || isVid(f), count: F.length }; };
  app.get("/api/twizz/profile/:cid", auth, founder, wrap(async req => { const c = okC(req.params.cid), hit = PCACHE.get("me:" + c.id);
    if (!passOf(c)) throw fail(`Ce profil n'est pas encore relié : ajoute le mot de passe Twizz de ${c.label} dans Railway (variable ${c.username ? varName(c.username) : "TWIZZ_PW_…"})`);
    if (hit && !req.query.fresh && now() - hit.at < 120e3) return hit.out;
    const me = dataOf(await call(c.id, "GET", "/users/me")) || {}, st = me.stats || {};
    const feed = dataOf(await call(c.id, "GET", "/feeds/creators?page=1")) || {}, posts = listOf(feed).map(postOf).filter(p => p.id);
    let promos = []; try { promos = listOf(dataOf(await call(c.id, "GET", "/promotions/user"))).map(p => ({ id: str(p._id), code: str(p.code), discount: numO(p.discount), pct: str(p.discountType) !== "CURRENCY", on: str(p.promoOn), active: !!p.isActive, uses: +p.numberOfUses || 0, unlimited: str(p.expireTimeType) === "UNLIMITED", end: p.expiresOn || null })); } catch (e) {}
    let pres = []; try { pres = (await presStats(c.id)).filter(v => !DEAD.includes(v.status)); } catch (e) {}
    const lastAt = Math.max(0, ...posts.map(p => Date.parse(p.at) || 0)), lastFree = Math.max(0, ...posts.filter(p => !p.private).map(p => Date.parse(p.at) || 0)), days = t => (t ? Math.floor((now() - t) / 864e5) : null);
    const out = { id: c.id, name: str(me.name || c.label).trim(), username: str(me.username || c.username), bio: str(me.description), avatar: okU(me.avatarPath || me.avatar), cover: okU(me.coverPath), verified: !!me.verifiedAccount, instagram: str(me.instagram),
      price: numO(me.monthlyPrice), stats: { subscribers: +st.subscribers || 0, followers: +st.followers || 0, likes: +st.likes || 0, posts: +st.totalFeeds || numO(feed.total) || posts.length, collections: +st.totalCollections || 0 },
      posts, postsTotal: numO(feed.total) || posts.length, promos,
      health: [{ ok: !!str(me.description).trim(), t: "Une bio", s: str(me.description).trim() ? "en place" : "Le profil n'a pas de bio." }, { ok: !!okU(me.coverPath), t: "Une bannière", s: okU(me.coverPath) ? "en place" : "Le profil n'a pas d'image de bannière." },
        { ok: lastAt > 0 && days(lastAt) <= 2, t: "Des publications régulières", s: lastAt ? (days(lastAt) ? `dernière publication il y a ${days(lastAt)} jour${days(lastAt) > 1 ? "s" : ""}` : "dernière publication aujourd'hui") : "aucune publication" },
        { ok: lastFree > 0 && days(lastFree) <= 5, t: "Du contenu visible sans abonnement", s: lastFree ? (days(lastFree) ? `dernière publication gratuite il y a ${days(lastFree)} jour${days(lastFree) > 1 ? "s" : ""}` : "publication gratuite aujourd'hui") : "aucune publication gratuite récente" },
        { ok: pres.some(v => v.status === "APPROVED" || v.status === "ACTIVE"), t: "Une vidéo dans Découvrir", s: pres.length ? `${pres.filter(v => v.status === "APPROVED" || v.status === "ACTIVE").length} vidéo(s) en ligne` : "aucune vidéo de présentation en ligne" }],
      readAt: now() };
    PCACHE.set("me:" + c.id, { at: now(), out }); return out; }));
  app.get("/api/twizz/profile/:cid/collections", auth, founder, wrap(async req => { const c = okC(req.params.cid), hit = PCACHE.get("col:" + c.id);
    if (!passOf(c)) throw fail(`Ce profil n'est pas encore relié : ajoute le mot de passe Twizz de ${c.label} dans Railway (variable ${c.username ? varName(c.username) : "TWIZZ_PW_…"})`);
    let all; if (hit && !req.query.fresh && now() - hit.at < 120e3) all = hit.all; else { all = []; for (let p = 1; p <= 10; p++) { const L = listOf(dataOf(await call(c.id, "GET", "/collections/creators?page=" + p))); all.push(...L); if (L.length < 5) break; } PCACHE.set("col:" + c.id, { at: now(), all }); }
    const seen = new Set(), items = all.map(collOf).filter(x => x.id && !seen.has(x.id) && seen.add(x.id));
    const t = db.prepare("SELECT COUNT(*) n, COALESCE(SUM(net), 0) net FROM twizz_tx WHERE creator_id = ? AND at >= ? AND COALESCE(refund, 0) = 0 AND LOWER(type) LIKE '%collection%'").get(c.id, now() - 30 * 864e5);
    return { items, month: { sales: t.n, net: Math.round(t.net * 100) / 100 }, readAt: now() }; }));

  app.get("/api/pub", auth, mgr, wrap(async req => ({ auto: autoOn(), founder: req.user.rk === "founder", creators: creators().map(summary) })));
  app.post("/api/pub/auto", auth, founder, wrap(async req => { const on = !!(req.body && req.body.on); S.set("twizz_pub_auto", on);
    log(req.user.id, "a", `**${req.user.username}** a ${on ? "activé" : "coupé"} la publication automatique Twizz`, ""); return { auto: on }; }));
  // test de connexion : on se connecte au compte de la créatrice et on lit son profil (aucune écriture)
  // code de sécurité reçu par mail par la créatrice (nouvel appareil)
  app.post("/api/pub/:cid/code", auth, mgr, wrap(async req => { const c = okC(req.params.cid), ch = CHC(c.id), code = str((req.body || {}).code).replace(/\D/g, "");
    if (!ch) throw fail("Aucun code en attente : clique d'abord sur « Tester la connexion »"); if (code.length < 4) throw fail("Entre le code à 6 chiffres reçu par mail");
    const r = await raw(c.id, "POST", "/auth/login/verify-code", { challengeId: ch.id, code, rememberDevice: true, device: { userAgent: UA, platform: "MacIntel", language: "fr-FR", browser: "Chrome", os: "MacOS" } });
    const d = (r.json && (r.json.data || r.json)) || {}, tok = d.token || (SESS[c.id] && SESS[c.id].cookies && SESS[c.id].cookies.token), m = (r.json && r.json.message) || "";
    if (!tok) { if (/expired|challenge/.test(m) || r.status === 404 || r.status === 410) S.set("twizz_pub_ch:" + c.id, null);
      throw fail(m === "security-code-invalid" ? `Code incorrect${r.json.attemptsLeft != null ? ` (${r.json.attemptsLeft} essai(s) restant(s))` : ""}` : /expired|challenge/.test(m) ? "Code expiré : clique sur « Tester la connexion » pour en recevoir un nouveau" : "Twizz refuse le code" + (m ? " : " + m : ` (code ${r.status})`)); }
    SESS[c.id] = SESS[c.id] || { cookies: {} }; Object.assign(SESS[c.id], { token: tok, refreshToken: d.refreshToken || null, deviceId: d.deviceId || SESS[c.id].deviceId, at: now() }); saveSess();
    S.set("twizz_pub_ch:" + c.id, null); setStat(c.id, { ok: true, error: null, tested: now() }); return { ok: true }; }));
  app.post("/api/pub/:cid/resend", auth, mgr, wrap(async req => { const c = okC(req.params.cid), ch = CHC(c.id); if (!ch) throw fail("Aucun code en attente");
    const r = await raw(c.id, "POST", "/auth/login/resend-code", { challengeId: ch.id }), d = (r.json && (r.json.data || r.json)) || {};
    if (r.status >= 400) throw fail(r.json && r.json.message === "security-code-resend-too-early" ? "Attends encore un peu avant de redemander un code" : "Twizz n'a pas renvoyé le code");
    ch.exp = now() + (+d.codeExpiresIn || 600) * 1e3; S.set("twizz_pub_ch:" + c.id, ch); return { ok: true }; }));
  app.post("/api/pub/:cid/test", auth, mgr, wrap(async req => {
    const c = okC(req.params.cid);
    try { await reauth(c.id, true); const me = dataOf(await call(c.id, "GET", "/users/me")) || {};
      setStat(c.id, { ok: true, error: null, tested: now() }); return { ok: true, name: str(me.name || me.username || c.username), username: str(me.username || c.username) }; }
    catch (e) { setStat(c.id, { ok: false, error: str(e.message).slice(0, 300), tested: now() }); throw e; }
  }));
  app.post("/api/pub/:cid/rule", auth, mgr, wrap(async req => { const c = okC(req.params.cid), b = req.body || {}, R = ruleOf(c.id);
    const n = { on: typeof b.on === "boolean" ? b.on : R.on, times: b.times ? cleanTimes(b.times) : R.times, recycle: typeof b.recycle === "boolean" ? b.recycle : !!R.recycle }; S.set("twizz_pub_rule:" + c.id, n); return summary({ ...c, ...creators().find(x => x.id === c.id) }); }));
  app.post("/api/pub/:cid/pres-rule", auth, mgr, wrap(async req => { const c = okC(req.params.cid), b = req.body || {}, R = presRuleOf(c.id);
    S.set("twizz_pres_rule:" + c.id, { on: typeof b.on === "boolean" ? b.on : R.on }); return summary({ ...c, ...creators().find(x => x.id === c.id) }); }));

  // file de publications
  app.get("/api/pub/:cid/posts", auth, mgr, wrap(async req => { const c = okC(req.params.cid);
    const q = db.prepare("SELECT p.*, u.username by_name FROM twizz_posts p LEFT JOIN users u ON u.id = p.created_by WHERE p.creator_id = ? AND p.status IN ('queued','publishing','failed') ORDER BY CASE p.status WHEN 'failed' THEN 0 ELSE 1 END, p.pos").all(c.id).map(postRow);
    const done = db.prepare("SELECT p.*, u.username by_name FROM twizz_posts p LEFT JOIN users u ON u.id = COALESCE(p.published_by, p.created_by) WHERE p.creator_id = ? AND p.status = 'published' ORDER BY p.published_at DESC LIMIT 100").all(c.id).map(postRow);
    return { queue: q, history: done, summary: summary({ ...c, ...creators().find(x => x.id === c.id) }) }; }));
  app.post("/api/pub/:cid/posts", auth, mgr, wrap(async req => { const c = okC(req.params.cid), L = Array.isArray(req.body && req.body.files) ? req.body.files.slice(0, 50) : [];
    if (!L.length) throw fail("Choisis au moins un média du coffre");
    let pos = (db.prepare("SELECT MAX(pos) p FROM twizz_posts WHERE creator_id = ?").get(c.id).p || 0);
    const ins = db.prepare("INSERT INTO twizz_posts (creator_id, file, text, blurred, pos, idem, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)");
    L.forEach(f => { if (!f || !f.id || !["image", "video"].includes(f.kind)) return; pos += 1;
      ins.run(c.id, JSON.stringify({ id: str(f.id), kind: f.kind, thumb: str(f.thumb).slice(0, 1500), name: str(f.name).slice(0, 120), album: str(f.album).slice(0, 80) }), str(req.body.text).slice(0, 2000), req.body.blurred === false ? 0 : 1, pos, crypto.randomUUID(), req.user.id, now()); });
    return { ok: true }; }));
  app.post("/api/pub/posts/:id", auth, mgr, wrap(async req => { const id = parseInt(req.params.id, 10), p = db.prepare("SELECT * FROM twizz_posts WHERE id = ?").get(id), b = req.body || {};
    if (!p) throw fail("Publication introuvable"); if (p.status === "published" || p.status === "publishing") throw fail("Cette publication est déjà partie");
    if (b.remove) { db.prepare("DELETE FROM twizz_posts WHERE id = ?").run(id); try { const f = JSON.parse(p.file || "{}"); if (f.local) fs.unlinkSync(path.join(FEED_DIR, path.basename(f.local))); } catch (e) {} return { ok: true }; }
    if (typeof b.text === "string") db.prepare("UPDATE twizz_posts SET text = ? WHERE id = ?").run(b.text.slice(0, 2000), id);
    if (typeof b.blurred === "boolean") db.prepare("UPDATE twizz_posts SET blurred = ? WHERE id = ?").run(b.blurred ? 1 : 0, id);
    if (b.retry && p.status === "failed") db.prepare("UPDATE twizz_posts SET status = 'queued', error = NULL WHERE id = ?").run(id);
    if (b.move) { const L = db.prepare("SELECT id, pos FROM twizz_posts WHERE creator_id = ? AND status = 'queued' ORDER BY pos").all(p.creator_id), i = L.findIndex(x => x.id === id);
      if (i >= 0) { if (b.move === "top" && i > 0) db.prepare("UPDATE twizz_posts SET pos = ? WHERE id = ?").run(L[0].pos - 1, id);
        else if (b.move === "up" && i > 0) { db.prepare("UPDATE twizz_posts SET pos = ? WHERE id = ?").run(L[i - 1].pos, id); db.prepare("UPDATE twizz_posts SET pos = ? WHERE id = ?").run(L[i].pos, L[i - 1].id); }
        else if (b.move === "down" && i < L.length - 1) { db.prepare("UPDATE twizz_posts SET pos = ? WHERE id = ?").run(L[i + 1].pos, id); db.prepare("UPDATE twizz_posts SET pos = ? WHERE id = ?").run(L[i].pos, L[i + 1].id); } } }
    return { ok: true }; }));
  app.post("/api/pub/:cid/posts/upload", auth, mgr, (req, res) => {
    try {
      const c = okC(req.params.cid), type = str(req.headers["content-type"]).split(";")[0], name = decodeURIComponent(str(req.headers["x-file-name"] || "media")).replace(/[\\/]/g, "_").slice(0, 120);
      const kind = /^image\//.test(type) ? "image" : /^video\//.test(type) ? "video" : null; if (!kind) return res.status(400).json({ error: "Envoie une photo ou une vidéo" });
      const max = (kind === "video" ? 500 : 40) * 1024 * 1024, len = parseInt(req.headers["content-length"] || "0", 10); if (len > max) return res.status(400).json({ error: kind === "video" ? "Vidéo trop lourde (500 Mo au plus)" : "Photo trop lourde (40 Mo au plus)" });
      try { const st = fs.statfsSync(FEED_DIR); if (st.bavail * st.bsize < (len || 0) + 50 * 1024 * 1024) return res.status(507).json({ error: "Disque du site plein : libère de la place dans Réglages (sauvegardes) avant d'envoyer" }); } catch (e) {}
      const ext = (path.extname(name) || (kind === "video" ? ".mp4" : ".jpg")).toLowerCase().replace(/[^.a-z0-9]/g, "").slice(0, 6), fn = crypto.randomUUID() + ext, fp = path.join(FEED_DIR, fn), out = fs.createWriteStream(fp); let n = 0, aborted = false;
      req.on("data", ch => { n += ch.length; if (n > max && !aborted) { aborted = true; req.unpipe(out); out.destroy(); } });
      req.pipe(out);
      out.on("finish", () => { if (aborted) return; const pos = (db.prepare("SELECT MAX(pos) p FROM twizz_posts WHERE creator_id = ?").get(c.id).p || 0) + 1;
        const id = db.prepare("INSERT INTO twizz_posts (creator_id, file, text, blurred, pos, idem, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)")
          .run(c.id, JSON.stringify({ local: fn, kind, type, name, size: n }), str(req.headers["x-text"] ? decodeURIComponent(req.headers["x-text"]) : "").slice(0, 2000), req.headers["x-blurred"] === "0" ? 0 : 1, pos, crypto.randomUUID(), req.user.id, now()).lastInsertRowid;
        if (req.headers["x-hold"] === "1") db.prepare("UPDATE twizz_posts SET status = 'draft' WHERE id = ?").run(id);   // gardé de côté : Profils Twizz décide ensuite (maintenant ou à une date)
        db.prepare("UPDATE twizz_posts SET file = ? WHERE id = ?").run(JSON.stringify({ local: fn, kind, type, name, size: n, thumb: kind === "image" ? `/api/pub/posts/${id}/file` : "" }), id);
        res.json({ ok: true, id }); });
      const bad = msg => { try { fs.unlinkSync(fp); } catch (e) {} if (!res.headersSent) res.status(400).json({ error: msg }); };
      out.on("close", () => { if (aborted) bad("Fichier trop lourd"); });
      out.on("error", e => { aborted = true; req.unpipe(out); req.resume(); bad(/ENOSPC/.test(e.code || e.message) ? "Disque du site plein : le fichier n'a pas pu être enregistré" : "Écriture du fichier impossible : " + e.message); });
      req.on("aborted", () => bad("Envoi interrompu"));
    } catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.get("/api/pub/posts/:id/file", auth, mgr, (req, res) => { const p = postRow(db.prepare("SELECT * FROM twizz_posts WHERE id = ?").get(parseInt(req.params.id, 10)));
    if (!p || !p.file.local) return res.status(404).end(); const fp = path.join(FEED_DIR, path.basename(p.file.local)); if (!fs.existsSync(fp)) return res.status(404).end();
    res.setHeader("Content-Type", p.file.type || "application/octet-stream"); res.setHeader("Cache-Control", "private, max-age=86400"); fs.createReadStream(fp).pipe(res); });
  // supprimer TOUTES les publications du feed Twizz de la créatrice (en arrière-plan, une à une, au rythme d'un navigateur)
  app.post("/api/pub/:cid/feed/wipe", auth, founder, wrap(async req => { const c = okC(req.params.cid);
    if (WIPE[c.id] && WIPE[c.id].running) throw fail("Suppression déjà en cours");
    if (str((req.body || {}).confirm).trim().toUpperCase() !== "SUPPRIMER") throw fail("Écris SUPPRIMER pour confirmer");
    const W = WIPE[c.id] = { running: true, found: 0, done: 0, failed: 0, at: now(), error: null };
    (async () => { try {
        const ids = new Set(); for (let pg = 1; pg <= 60; pg++) { const L = dataOf(await call(c.id, "GET", "/feeds/creators?page=" + pg)); const A = Array.isArray(L) ? L : (L && (L.feeds || L.data || L.items)) || [];
          const before = ids.size; A.forEach(x => { const id = str(x && (x._id || x.id)); if (id) ids.add(id); }); if (!A.length || ids.size === before) break; await sleep(500 + Math.random() * 500); }
        W.found = ids.size;
        for (const id of ids) { try { await call(c.id, "DELETE", `/feeds/creators/${encodeURIComponent(id)}`); W.done++; } catch (e) { if (/code 404|not found|introuvable/i.test(e.message)) W.done++; else { W.failed++; W.error = str(e.message).slice(0, 200); } }
          db.prepare("UPDATE twizz_posts SET feed_id = NULL WHERE creator_id = ? AND feed_id = ?").run(c.id, id); await sleep(700 + Math.random() * 600); }
        log(req.user.id, "a", `Feed de **${c.label}** vidé`, `${W.done} publication(s) supprimée(s)${W.failed ? `, ${W.failed} en échec` : ""}`);
      } catch (e) { W.error = str(e.message).slice(0, 200); } finally { W.running = false; W.end = now(); } })();
    return { ok: true }; }));
  app.post("/api/pub/posts/:id/publish", auth, mgr, wrap(async req => publish(parseInt(req.params.id, 10), req.user.id, "manual")));
  app.post("/api/pub/posts/:id/recycle", auth, mgr, wrap(async req => recycle(parseInt(req.params.id, 10), req.user.id, "manual")));

  // vidéos de présentation : envoi du fichier depuis le téléphone ou l'ordinateur (gardé sur le serveur jusqu'à sa mise en ligne)
  app.post("/api/pub/:cid/pres/upload", auth, mgr, async (req, res) => {
    try {
      const c = okC(req.params.cid), type = str(req.headers["content-type"]).split(";")[0], name = decodeURIComponent(str(req.headers["x-file-name"] || "presentation.mp4")).replace(/[\\/]/g, "_").slice(0, 120);
      if (!/^video\//.test(type)) return res.status(400).json({ error: "Envoie une vidéo" });
      const max = 300 * 1024 * 1024, len = parseInt(req.headers["content-length"] || "0", 10); if (len > max) return res.status(400).json({ error: "Vidéo trop lourde (300 Mo au plus)" });
      const pos = (db.prepare("SELECT MAX(pos) p FROM twizz_pres WHERE creator_id = ?").get(c.id).p || 0) + 1;
      const id = db.prepare("INSERT INTO twizz_pres (creator_id, name, type, size, pos, status, created_by, created_at) VALUES (?,?,?,?,?,'uploading',?,?)").run(c.id, name, type, len || 0, pos, req.user.id, now()).lastInsertRowid;
      const fp = presFile({ id, name }), out = fs.createWriteStream(fp); let n = 0, aborted = false;
      req.on("data", ch => { n += ch.length; if (n > max && !aborted) { aborted = true; req.unpipe(out); out.destroy(); } });
      req.pipe(out);
      out.on("finish", () => { if (aborted) return; db.prepare("UPDATE twizz_pres SET status = 'queued', size = ? WHERE id = ?").run(n, id); res.json({ ok: true, id }); });
      const bad = msg => { try { fs.unlinkSync(fp); } catch (e) {} db.prepare("DELETE FROM twizz_pres WHERE id = ?").run(id); if (!res.headersSent) res.status(400).json({ error: msg }); };
      out.on("close", () => { if (aborted) bad("Vidéo trop lourde (300 Mo au plus)"); });
      out.on("error", e => { aborted = true; req.unpipe(out); req.resume(); bad(/ENOSPC/.test(e.code || e.message) ? "Disque du site plein : la vidéo n'a pas pu être enregistrée" : "Écriture de la vidéo impossible : " + e.message); });
      req.on("aborted", () => bad("Envoi interrompu"));
    } catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.get("/api/pub/pres/:id/file", auth, mgr, (req, res) => { const v = db.prepare("SELECT * FROM twizz_pres WHERE id = ?").get(parseInt(req.params.id, 10));
    if (!v || !fs.existsSync(presFile(v))) return res.status(404).end(); res.type(v.type || "video/mp4"); res.sendFile(presFile(v)); });
  app.get("/api/pub/:cid/pres", auth, mgr, wrap(async req => { const c = okC(req.params.cid);
    const queue = db.prepare("SELECT v.*, u.username by_name FROM twizz_pres v LEFT JOIN users u ON u.id = v.created_by WHERE v.creator_id = ? AND v.status IN ('queued','sending','failed','uploading') AND NOT (v.status = 'sending' AND v.sent_at IS NOT NULL) ORDER BY CASE v.status WHEN 'failed' THEN 0 ELSE 1 END, v.pos").all(c.id);
    const sent = db.prepare("SELECT v.*, u.username by_name FROM twizz_pres v LEFT JOIN users u ON u.id = COALESCE(v.sent_by, v.created_by) WHERE v.creator_id = ? AND v.status IN ('sent','sending') AND v.sent_at IS NOT NULL ORDER BY v.sent_at DESC LIMIT 200").all(c.id)
      .map(v => ({ ...v, file: fs.existsSync(presFile(v)) }));
    let stats = null, statsError = null;
    if (req.query.stats) { try { stats = await presStats(c.id, req.query.stats === "fresh"); } catch (e) { statsError = e.message; } }
    const nextId = queue.some(v => v.status === "queued") ? null : (sent.filter(v => v.file && !v.rejected && v.status === "sent").sort((a, b) => a.sent_at - b.sent_at)[0] || {}).id || null;
    return { queue, sent, nextId, nextAt: presNext(c.id), max: PRES_MAX, days: PRES_DAYS, stats, statsError, summary: summary({ ...c, ...creators().find(x => x.id === c.id) }) }; }));
  app.post("/api/pub/pres/:id", auth, mgr, wrap(async req => { const id = parseInt(req.params.id, 10), v = db.prepare("SELECT * FROM twizz_pres WHERE id = ?").get(id), b = req.body || {};
    if (!v) throw fail("Vidéo introuvable"); if (v.status === "sending" || busy.has("p" + id)) throw fail("Envoi en cours, réessaie dans un instant");
    if (b.remove) { try { fs.unlinkSync(presFile(v)); } catch (e) {} db.prepare("DELETE FROM twizz_pres WHERE id = ?").run(id); return { ok: true }; }
    if (b.retry && v.status === "failed") db.prepare("UPDATE twizz_pres SET status = 'queued', error = NULL WHERE id = ?").run(id);
    return { ok: true }; }));
  // retirer une vidéo de présentation du profil Twizz (depuis Profils Twizz) ; son fichier reste dans la banque du site
  app.delete("/api/twizz/profile/:cid/pres/:did", auth, founder, wrap(async req => { const c = needPw(okC(req.params.cid)), did = str(req.params.did);
    await call(c.id, "DELETE", `/discover/${encodeURIComponent(did)}`); db.prepare("UPDATE twizz_pres SET discover_id = NULL WHERE creator_id = ? AND discover_id = ?").run(c.id, did); PSTATS.delete(c.id);
    log(req.user.id, "a", `Vidéo de présentation retirée du profil de **${c.label}**`, ""); return { ok: true }; }));
  app.post("/api/pub/pres/:id/send", auth, mgr, wrap(async req => sendPres(parseInt(req.params.id, 10), req.user.id, "manual")));

  return { tick, call, upload, varName };
};
