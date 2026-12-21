// Messagerie Twizz sur le site. Fermée par défaut (fondateur seulement) ; le fondateur l'ouvre à l'équipe
// et choisit qui y a accès : lecture, ou lecture + envoi. Un chatter voit ses créatrices, même hors de son shift :
// celles de la Gestion, celles de son planning (30 jours avant, 14 jours après) et celle de son shift en cours. Rien n'est marqué comme lu automatiquement,
// et l'envoi est bloqué pour tout le monde tant que l'interrupteur « Envoi activé » est coupé.
module.exports = function mount(app, db, auth, admin, { twizz, ai, notify }) {
  const { call, S } = twizz;
  db.exec("CREATE TABLE IF NOT EXISTS twizz_fan_notes (creator_id TEXT, fan_id TEXT, text TEXT, user_id INTEGER, at INTEGER, PRIMARY KEY (creator_id, fan_id))");
  if (!db.prepare("PRAGMA table_info(twizz_sent)").all().some(x => x.name === "files")) db.exec("ALTER TABLE twizz_sent ADD COLUMN files TEXT");
  // promo envoyée depuis le site : type de remise (€ ou %) et valeur, pour l'afficher telle qu'elle a été choisie
  if (!db.prepare("PRAGMA table_info(twizz_sent)").all().some(x => x.name === "promo")) db.exec("ALTER TABLE twizz_sent ADD COLUMN promo TEXT");
  // envoyé par un script ou à la main (les médias offerts par un script ne sont pas signalés au manager)
  if (!db.prepare("PRAGMA table_info(twizz_sent)").all().some(x => x.name === "via")) db.exec("ALTER TABLE twizz_sent ADD COLUMN via TEXT");
  if (!db.prepare("PRAGMA table_info(twizz_sent)").all().some(x => x.name === "text")) db.exec("ALTER TABLE twizz_sent ADD COLUMN text TEXT");
  // scripts : messages tout prêts, pour toutes les créatrices (creator_id vide) ou une seule
  db.exec("CREATE TABLE IF NOT EXISTS twizz_scripts (id INTEGER PRIMARY KEY, creator_id TEXT, cat TEXT, title TEXT, body TEXT, uses INTEGER DEFAULT 0, user_id INTEGER, at INTEGER)");
  for (const [c, t] of [["updated_at", "INTEGER"], ["updated_by", "INTEGER"], ["source", "TEXT"], ["ext_id", "TEXT"], ["pinned", "INTEGER DEFAULT 0"], ["media", "TEXT"], ["price", "REAL"], ["steps", "TEXT"],
    // pour l'IA de secours : script utilisable par l'IA, sa description (quand le lancer), premier script des nouveaux fans, sortie après X h sans réponse
    ["ai", "INTEGER DEFAULT 0"], ["ai_desc", "TEXT"], ["ai_first", "INTEGER DEFAULT 0"], ["ai_timeout", "REAL"]])
    if (!db.prepare("PRAGMA table_info(twizz_scripts)").all().some(x => x.name === c)) db.exec(`ALTER TABLE twizz_scripts ADD COLUMN ${c} ${t}`);
  db.exec("CREATE TABLE IF NOT EXISTS twizz_script_uses (script_id INTEGER, user_id INTEGER, at INTEGER)");
  // où en est chaque fan dans le script qu'on lui déroule (une étape à la fois, envoyée par le chatter)
  // scripts mis en pause : on garde l'étape pour reprendre plus tard au même endroit (un par script et par fan)
  db.exec("CREATE TABLE IF NOT EXISTS twizz_script_paused (creator_id TEXT, fan_id TEXT, script_id INTEGER, step INTEGER, ppv_msg TEXT, ppv_step INTEGER, relanced INTEGER DEFAULT 0, user_id INTEGER, at INTEGER, PRIMARY KEY (creator_id, fan_id, script_id))");
  db.exec("CREATE TABLE IF NOT EXISTS twizz_script_runs (creator_id TEXT, fan_id TEXT, script_id INTEGER, step INTEGER, ppv_msg TEXT, ppv_step INTEGER, relanced INTEGER DEFAULT 0, user_id INTEGER, at INTEGER, PRIMARY KEY (creator_id, fan_id))");
  // fiche du fan : infos perso (posées par l'équipe ou repérées par l'IA), résumé de l'IA, étape corrigée à la main
  // messages de script reçus par un fan : quel script, quelle étape, quand, par qui (pour ne pas lui renvoyer le même)
  db.exec("CREATE TABLE IF NOT EXISTS twizz_script_sent (creator_id TEXT, fan_id TEXT, script_id INTEGER, step INTEGER, msg_id TEXT, user_id INTEGER, at INTEGER, PRIMARY KEY (creator_id, fan_id, script_id, step))");
  db.exec("CREATE TABLE IF NOT EXISTS twizz_fan_profile (creator_id TEXT, fan_id TEXT, field TEXT, value TEXT, source TEXT, user_id INTEGER, at INTEGER, PRIMARY KEY (creator_id, fan_id, field))");
  db.exec("CREATE TABLE IF NOT EXISTS twizz_fan_brief (creator_id TEXT, fan_id TEXT, conv_id TEXT, data TEXT, user_id INTEGER, at INTEGER, PRIMARY KEY (creator_id, fan_id))");
  db.exec("CREATE TABLE IF NOT EXISTS twizz_fan_stage (creator_id TEXT, fan_id TEXT, stage INTEGER, user_id INTEGER, at INTEGER, PRIMARY KEY (creator_id, fan_id))");
  // tags des fans : communs à l'agence, posés par l'équipe ou tout seuls par les règles du manager (rien n'est écrit chez Twizz)
  db.exec("CREATE TABLE IF NOT EXISTS twizz_tags (id INTEGER PRIMARY KEY, name TEXT, color TEXT, rule TEXT, thr REAL, active INTEGER DEFAULT 1, user_id INTEGER, at INTEGER)");
  db.exec("CREATE TABLE IF NOT EXISTS twizz_fan_tags (creator_id TEXT, fan_id TEXT, tag_id INTEGER, auto INTEGER DEFAULT 0, user_id INTEGER, at INTEGER, PRIMARY KEY (creator_id, fan_id, tag_id))");
  db.exec("CREATE TABLE IF NOT EXISTS twizz_tag_log (creator_id TEXT, fan_id TEXT, tag_id INTEGER, action TEXT, user_id INTEGER, at INTEGER)");
  // ce que l'on sait d'un fan, appris au fil des pages ouvertes (aucune requête Twizz en plus) : sert aux règles
  db.exec("CREATE TABLE IF NOT EXISTS twizz_fan_facts (creator_id TEXT, fan_id TEXT, name TEXT, spend REAL, buys INTEGER, vids INTEGER, first_at INTEGER, team_at INTEGER, fan_at INTEGER, at INTEGER, PRIMARY KEY (creator_id, fan_id))");
  // dernier aperçu de chaque conversation vue (liste, recherche) : permet d'afficher un fan tagué ou épinglé sans recharger toutes les pages Twizz
  db.exec("CREATE TABLE IF NOT EXISTS twizz_conv_snap (creator_id TEXT, conv_id TEXT, fan_id TEXT, data TEXT, at INTEGER, PRIMARY KEY (creator_id, conv_id))");
  db.exec("CREATE INDEX IF NOT EXISTS twizz_conv_snap_fan ON twizz_conv_snap (creator_id, fan_id)");
  // fans épinglés par l'équipe (par créatrice) : en haut de la liste et de la file « À traiter »
  // conversations ouvertes sur le site : le non lu s'efface pour toute l'équipe jusqu'au prochain message du fan (rien n'est marqué lu chez Twizz)
  db.exec("CREATE TABLE IF NOT EXISTS twizz_seen (creator_id TEXT, conv_id TEXT, last_at INTEGER, user_id INTEGER, at INTEGER, PRIMARY KEY (creator_id, conv_id))");
  db.exec("CREATE TABLE IF NOT EXISTS twizz_pins (creator_id TEXT, fan_id TEXT, conv_id TEXT, user_id INTEGER, at INTEGER, PRIMARY KEY (creator_id, fan_id))");
  // kind : 'pin' (épinglé, ou transféré par un manager : reste chez ce chatter pendant son shift) ou 'assign' (attribué : à lui, même hors shift)
  // rel_until : fan attribué sans réponse depuis 30 min pendant qu'un autre chatter est en shift → rendu à l'inbox partagée jusqu'à cette heure
  for (const c of ["kind TEXT", "by_id INTEGER", "rel_until INTEGER", "fan_name TEXT"]) { try { db.exec("ALTER TABLE twizz_pins ADD COLUMN " + c); } catch (e) {} }
  const RULES = { gp: ["Spender", "#3dff8a", 300, 1], vid: ["Vidéos", "#7db4ff", 50, 1], nv: ["Nouveau", "#5fd3a2", 7, 1], in: ["Inactif", "#ff8a8a", 7, 0] };
  for (const [k, [name, color, thr, on]] of Object.entries(RULES))
    if (!db.prepare("SELECT 1 FROM twizz_tags WHERE rule = ?").get(k)) db.prepare("INSERT INTO twizz_tags (name, color, rule, thr, active, at) VALUES (?,?,?,?,?,?)").run(name, color, k, thr, on, Date.now());
  db.prepare("UPDATE twizz_tags SET name = 'Spender', color = '#3dff8a' WHERE rule = 'gp' AND name = 'Gros payeur'").run();
  const ruleTags = () => db.prepare("SELECT * FROM twizz_tags WHERE rule IS NOT NULL").all();
  const known = (r, f) => r.rule === "gp" ? f.spend != null : r.rule === "vid" ? f.buys != null : r.rule === "nv" ? f.first_at != null : r.rule === "in" ? f.team_at != null || f.fan_at != null : false;
  const matches = (r, f, now) => r.rule === "gp" ? f.spend > r.thr
    : r.rule === "vid" ? f.buys >= 2 && f.vids * 100 / f.buys > r.thr
    : r.rule === "nv" ? now - f.first_at < r.thr * 864e5
    : r.rule === "in" ? !!f.team_at && (!f.fan_at || f.team_at > f.fan_at) && now - f.team_at >= r.thr * 864e5 : false;
  function applyRules(cid, fan, R) {
    const f = db.prepare("SELECT * FROM twizz_fan_facts WHERE creator_id = ? AND fan_id = ?").get(cid, fan); if (!f) return;
    const now = Date.now();
    for (const r of R || ruleTags()) {
      const has = db.prepare("SELECT auto FROM twizz_fan_tags WHERE creator_id = ? AND fan_id = ? AND tag_id = ?").get(cid, fan, r.id);
      if (!r.active) { if (has && has.auto) db.prepare("DELETE FROM twizz_fan_tags WHERE creator_id = ? AND fan_id = ? AND tag_id = ?").run(cid, fan, r.id); continue; }
      if (!known(r, f)) continue;
      const want = matches(r, f, now);
      if (want && !has) { db.prepare("INSERT INTO twizz_fan_tags (creator_id, fan_id, tag_id, auto, at) VALUES (?,?,?,1,?)").run(cid, fan, r.id, now); db.prepare("INSERT INTO twizz_tag_log (creator_id, fan_id, tag_id, action, at) VALUES (?,?,?,'auto+',?)").run(cid, fan, r.id, now); }
      else if (!want && has && has.auto) { db.prepare("DELETE FROM twizz_fan_tags WHERE creator_id = ? AND fan_id = ? AND tag_id = ?").run(cid, fan, r.id); db.prepare("INSERT INTO twizz_tag_log (creator_id, fan_id, tag_id, action, at) VALUES (?,?,?,'auto-',?)").run(cid, fan, r.id, now); }
    }
  }
  const applyAll = () => { const R = ruleTags(); db.exec("BEGIN"); try { db.prepare("SELECT creator_id, fan_id FROM twizz_fan_facts").all().forEach(x => applyRules(x.creator_id, x.fan_id, R)); db.exec("COMMIT"); } catch (e) { db.exec("ROLLBACK"); throw e; } };
  // n'écrit que ce qui change, puis repasse les règles sur ce fan
  function fact(cid, fan, p) {
    if (!cid || !fan) return; const cur = db.prepare("SELECT * FROM twizz_fan_facts WHERE creator_id = ? AND fan_id = ?").get(cid, fan) || {};
    const keys = ["name", "spend", "buys", "vids", "first_at", "team_at", "fan_at"], nx = {}; let ch = !cur.fan_id;
    keys.forEach(k => { nx[k] = p[k] !== undefined && p[k] !== null ? p[k] : cur[k] ?? null; if (nx[k] !== (cur[k] ?? null)) ch = true; });
    if (!ch) return;
    db.prepare("INSERT INTO twizz_fan_facts (creator_id, fan_id, name, spend, buys, vids, first_at, team_at, fan_at, at) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(creator_id, fan_id) DO UPDATE SET name = excluded.name, spend = excluded.spend, buys = excluded.buys, vids = excluded.vids, first_at = excluded.first_at, team_at = excluded.team_at, fan_at = excluded.fan_at, at = excluded.at")
      .run(cid, fan, nx.name, nx.spend, nx.buys, nx.vids, nx.first_at, nx.team_at, nx.fan_at, Date.now());
    applyRules(cid, fan);
  }
  const ts = v => { const t = v ? Date.parse(v) : NaN; return isFinite(t) ? t : null; };
  // début de la conversation : Twizz ne le donne pas ; on prend le plus vieux message, quand toutes les pages ont été lues (règle « Nouveau »)
  function firstSeen(cid, fan, list) { if (!cid || !fan || !list.length) return;
    const t = Math.min(...list.map(m => ts(m.at)).filter(x => x != null)); if (!isFinite(t)) return;
    const cur = db.prepare("SELECT first_at FROM twizz_fan_facts WHERE creator_id = ? AND fan_id = ?").get(cid, fan);
    fact(cid, fan, { first_at: cur && cur.first_at ? Math.min(cur.first_at, t) : t }); }
  const founder = (req, res, next) => req.user.rk === "founder" && !req.viewAs ? next() : res.status(403).json({ error: "Messagerie en test : réservée au fondateur" });
  // accès des chatters : le fondateur et les managers (un manager ne touche ni aux managers ni à l'envoi vers les fans)
  const teamAdm = (req, res, next) => !req.viewAs && (req.user.rk === "founder" || (req.user.rk === "manager" && levelOf(req.user.id, "manager") > 0)) ? next() : res.status(403).json({ error: "Réservé au fondateur et aux managers" });
  // ouverture à l'équipe : niveau 1 = lecture, 2 = lecture + envoi (posé par le fondateur, personne par personne)
  db.exec("CREATE TABLE IF NOT EXISTS twizz_inbox_access (user_id INTEGER PRIMARY KEY, level INTEGER NOT NULL DEFAULT 0, by INTEGER, at INTEGER)");
  const openOn = () => !!S.get("twizz_inbox_open", false);
  // managers : accès d'office (envoi), sauf si le fondateur l'a réglé autrement ; chatters : rien tant que le fondateur ne leur donne pas accès
  const levelOf = (uid, rk) => { const r = db.prepare("SELECT level FROM twizz_inbox_access WHERE user_id = ?").get(uid); return r ? r.level || 0 : rk === "manager" ? 2 : 0; };
  // créatrices d'un chatter, même hors de son shift (pour parler à ses fans perso…) : ses créatrices habituelles (Gestion),
  // celles de son planning des 30 derniers jours et des 14 prochains, et celle(s) de son shift en cours (renfort compris)
  const scopeOf = uid => { const mids = new Set(), day = d => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
    try { db.prepare("SELECT model_id FROM user_models WHERE user_id = ?").all(uid).forEach(r => mids.add(r.model_id)); } catch (e) {}
    try { db.prepare("SELECT DISTINCT model_id FROM shifts WHERE user_id = ? AND date BETWEEN ? AND ?").all(uid, day(-30), day(14)).forEach(r => mids.add(r.model_id)); } catch (e) {}
    try { db.prepare("SELECT model_id FROM clocks WHERE user_id = ? AND end_at IS NULL").all(uid).forEach(r => mids.add(r.model_id)); } catch (e) {}
    return new Set(mapped().filter(c => mids.has(c.model_id)).map(c => c.id)); };
  function accessOf(req) {
    const u = req.user; if (!u) return null;
    if (u.rk === "founder" && !req.viewAs) return { all: true, send: true, founder: true };
    // chatter en formation : la messagerie s'ouvre seulement pendant son shift accompagné, sur sa part des fans de la créatrice
    if (u.stage === "formation") { const sp = app.locals.supAccess && app.locals.supAccess(u.id); if (!sp) return null;
      return { all: false, cids: new Set([sp.cid]), send: !req.viewAs, founder: false, manager: false, sup: sp }; }
    if (!["manager", "chatter", "tl"].includes(u.rk) || (u.rk !== "manager" && !openOn())) return null;   // les managers n'attendent pas l'ouverture aux chatters
    const lv = levelOf(u.id, u.rk); if (!lv) return null;
    // vue « en tant que » du fondateur : il voit ce que voit la personne, sans pouvoir envoyer
    return { all: u.rk === "manager", cids: u.rk === "manager" ? null : scopeOf(u.id), send: lv >= 2 && !req.viewAs, founder: false, manager: u.rk === "manager" };
  }
  const inbox = (req, res, next) => { const a = accessOf(req);
    if (!a && req.user.stage === "formation") return res.status(403).json({ error: "La messagerie s'ouvre pendant ton shift accompagné", sup: true });
    if (!a) return res.status(403).json({ error: openOn() ? `Tu n'as pas encore accès à la messagerie : demande ${req.user.rk === "manager" ? "au fondateur" : "à ton manager"}` : "Messagerie en test : réservée au fondateur" });
    if (req.params.cid && !a.all && !a.cids.has(req.params.cid)) return res.status(403).json({ error: "Cette créatrice ne fait pas partie des tiennes" });
    // shift accompagné : le chatter en formation ne répond qu'aux fans de son inbox, et les autres chatters ne touchent pas aux siens (les managers peuvent tout lire)
    const cv = str(req.params.conv || (req.body && req.body.conversationId) || ""), cr = req.params.cid || (a.sup && a.sup.cid);
    req.acc = a;
    if (cv && cr && !a.founder && !a.manager) { const fan = fanOfConv(cr, cv);
      if (fan && !seeOf(cr, req)(fan, cv)) { const S = shareOf(cr), as = S.assigned(fan), o = S.owner(cv, fan);
        return res.status(403).json({ error: as != null ? `Ce fan est attribué à ${userName(as)}` : o != null && S.sup.has(o) ? "Ce fan est dans l'inbox du chatter en formation" : !S.ids.has(req.user.id) ? "Hors shift, tu peux seulement écrire à tes fans attribués" : "Ce fan est dans l'inbox d'un autre chatter" }); } }
    next(); };
  // coffre et scripts : les managers y ont toujours accès (page Scripts), les autres selon leur accès à la messagerie
  const mgrOrInbox = (req, res, next) => req.user.role === "admin" && req.user.rk !== "assistant" && !req.viewAs ? (req.acc = accessOf(req) || { all: true, send: false }, next()) : inbox(req, res, next);
  // shift accompagné arrêté par un manager : la messagerie du chatter en formation se referme tout de suite et ses fans sont redistribués
  app.locals.supStopped = (uid, cid) => { try { if (cid) SHARE.delete(String(cid)); else SHARE.clear(); push("sup-stop", { to: uid }); } catch (e) {} };
  app.locals.inboxOf = req => { try { return !!accessOf(req); } catch (e) { return false; } };
  // qui est sur quelle conversation (en mémoire, signalé par la page toutes les 20 s) : évite que deux personnes répondent au même fan
  const HERE = new Map();
  const hereOf = (conv, me) => { const L = HERE.get(conv); if (!L) return []; const t = Date.now() - 45e3;
    return [...L.entries()].filter(([uid, x]) => x.at > t && uid !== me).map(([uid, x]) => ({ id: uid, name: x.name, typing: x.typing && x.typingAt > Date.now() - 15e3 })); };
  // managers (fondateur compris) : bibliothèque de scripts, et lecture du coffre pour y joindre des médias
  const mgr = (req, res, next) => req.user.role === "admin" && req.user.rk !== "assistant" && !req.viewAs ? next() : res.status(403).json({ error: "Réservé aux managers" });
  // petit cache mémoire : une conversation déjà ouverte se réaffiche tout de suite (vidé par le temps réel et les envois)
  const CACHE = new Map();
  // une même lecture demandée par plusieurs personnes en même temps ne part qu'une fois chez Twizz (10 pages ouvertes sur la même créatrice = 1 appel, pas 10)
  const FLY = new Map();
  const once = (path, run) => { const f = FLY.get(path); if (f) return f.p; const p = run().finally(() => { if ((FLY.get(path) || {}).p === p) FLY.delete(path); }); FLY.set(path, { p, at: Date.now() }); return p; };
  const G = (path, ttl = 0) => { const c = ttl && CACHE.get(path); if (c && Date.now() - c.at < ttl) return Promise.resolve(c.data);
    return once(path, () => call("GET", path, null, true).then(d => { if (ttl) CACHE.set(path, { at: Date.now(), data: d }); if (CACHE.size > 400) CACHE.delete(CACHE.keys().next().value); return d; })); };
  // pages profondes du fil (cache à part : un envoi ne les fait pas relire, la page 1 fraîche passe devant)
  const DEEP = new Map();
  const GD = (path, ttl) => { const c = DEEP.get(path); if (c && Date.now() - c.at < ttl) return Promise.resolve(c.data);
    return once("deep:" + path, () => call("GET", path, null, true).then(d => { DEEP.set(path, { at: Date.now(), data: d }); if (DEEP.size > 100) DEEP.delete(DEEP.keys().next().value); return d; })); };
  // même chose, sans se presser (pages anciennes lues en tâche de fond, comme quelqu'un qui fait défiler)
  const GS = (path, ttl = 0) => { const c = ttl && CACHE.get(path); if (c && Date.now() - c.at < ttl) return Promise.resolve(c.data);
    return call("GET", path, null, false).then(d => { if (ttl) CACHE.set(path, { at: Date.now(), data: d }); if (CACHE.size > 400) CACHE.delete(CACHE.keys().next().value); return d; }); };
  const drop = (...needles) => { for (const k of [...CACHE.keys()]) if (!needles.length || needles.some(n => n && k.includes(n))) CACHE.delete(k);
    // une lecture partie depuis plus de 400 ms peut dater d'avant le changement : la suivante repart chez Twizz
    for (const [k, f] of FLY) if (Date.now() - f.at > 400 && (!needles.length || needles.some(n => n && k.includes(n)))) FLY.delete(k); };
  const enc = encodeURIComponent;
  const arr = j => { const d = j && (j.data !== undefined ? j.data : j); if (Array.isArray(d)) return d; if (d && Array.isArray(d.data)) return d.data;
    for (const k of ["conversations", "items", "results", "albums", "files", "list"]) if (d && Array.isArray(d[k])) return d[k]; return []; };
  const str = v => (v == null ? "" : String(v));
  // miniatures Twizz : liste [{ type: "BLURRED" | "CLEAR", absolutePath }] (adresses signées), ou anciens formats
  // vignette d'un média : comme l'appli Twizz (thumbnailUrl d'abord), et seulement une vraie adresse (pas un chemin interne)
  const okUrl = u => /^(https?:\/\/|data:image\/)/i.test(u) ? u : "";
  const thumbOf = x => { if (!x) return ""; if (okUrl(str(x.thumbnailUrl))) return str(x.thumbnailUrl); const t = x.thumbnails;
    if (Array.isArray(t) && t.length) { const u = y => y && okUrl(str(y.absolutePath || y.url)), c = t.find(y => y && y.type === "CLEAR" && u(y)) || t.find(y => y && y.type === "CLEAR_MEDIUM" && u(y)) || t.find(u); if (c) return u(c); }
    if (t && typeof t === "object" && !Array.isArray(t)) { const v = [t.small, t.medium, t.large].map(str).find(okUrl); if (v) return v; }
    return [x.thumbnail, x.thumbUrl].map(str).find(okUrl) || ""; };
  // photo, vidéo ou vocal (les vocaux n'ont pas d'image)
  const kindOf = f => { const ty = str(f.mimeType || f.type || f.fileType || ""), u = str(f.url || f.Location || "").split("?")[0];
    return /video/i.test(ty) || /\.(mp4|mov|webm|m3u8)$/i.test(u) ? "video" : /audio/i.test(ty) || f.isAudio || /\.(mp3|m4a|wav|ogg|aac)$/i.test(u) ? "audio" : "image"; };
  // un même fichier n'a pas toujours le même identifiant côté coffre et côté message : on garde tous ses repères
  const pathOf = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) && x.pathname.length > 8 ? x.pathname : ""; } catch (e) { return ""; } };
  const keysOf = x => [x && x.fileId, x && x._id, x && x.id, x && x.quickFileId, pathOf(str(x && x.url))].map(str).filter(k => k && k !== "/");
  const wrap = fn => async (req, res) => { try { res.json(await fn(req)); } catch (e) { res.status(e.twizz ? 502 : e.status || 500).json({ error: e.message }); } };
  const bad = msg => { const e = new Error(msg); e.status = 400; return e; };
  const mapped = () => db.prepare("SELECT t.twizz_id id, t.label, t.note, t.model_id, m.name model FROM twizz_creators t LEFT JOIN models m ON m.id = t.model_id WHERE COALESCE(t.hidden, 0) = 0 ORDER BY t.label").all();
  // qui a envoyé chaque message depuis le site (les messages envoyés directement sur Twizz n'ont pas d'auteur connu)
  const authors = ids => { const out = {}; const L = ids.filter(Boolean); if (!L.length) return out;
    db.prepare(`SELECT s.msg_id, u.username, s.via FROM twizz_sent s LEFT JOIN users u ON u.id = s.user_id WHERE s.msg_id IN (${L.map(() => "?").join(",")})`).all(...L).forEach(r => { const n = r.via === "ia" ? "🤖 IA" : r.username; if (n) out[r.msg_id] = n; }); return out; };
  // l'identifiant renvoyé par Twizz à l'envoi d'un texte ne correspond pas toujours au message : on retrouve alors l'auteur par la conversation, le texte et l'heure (2 min)
  function byText(conv, L) {
    const miss = L.filter(m => !m.fromFan && !m.by && m.type === "TEXT" && m.text); if (!miss.length) return;
    const R = db.prepare("SELECT s.msg_id, s.text, s.via, s.at, u.username FROM twizz_sent s LEFT JOIN users u ON u.id = s.user_id WHERE s.conv_id = ? AND s.text IS NOT NULL AND s.at > ?").all(conv, Math.min(...miss.map(m => Date.parse(m.at) || 0)) - 180e3);
    const used = new Set(), norm = t => str(t).replace(/\s+/g, " ").trim();
    miss.forEach(m => { const t = Date.parse(m.at) || 0, r = R.find(x => !used.has(x) && norm(x.text) === norm(m.text) && Math.abs(x.at - t) < 120e3); if (r) { used.add(r); m.by = r.via === "ia" ? "🤖 IA" : r.username || null; } });
  }
  const sentId = j => { const d = (j && j.data) || j || {}; return str((d.message && d.message._id) || (d.newMessage && d.newMessage._id) || d._id || (j && j._id) || ""); };
  const creatorOk = cid => { if (!db.prepare("SELECT 1 FROM twizz_creators WHERE twizz_id = ?").get(cid)) throw bad("Créatrice inconnue : teste d'abord la connexion Twizz"); return cid; };
  const sendOn = () => !!S.get("twizz_inbox_send", false);
  const mustSend = req => { if (!sendOn()) throw bad(req && req.acc && !req.acc.founder ? "L'envoi est coupé pour le moment par le fondateur" : "L'envoi est coupé : active « Envoi activé » en haut de la messagerie");
    if (req && req.acc && !req.acc.send) throw bad(`Tu peux lire la messagerie, mais pas encore envoyer : demande ${req.acc.manager ? "au fondateur" : "à ton manager"}`); };

  /* ---------- mise en forme (tolérante : le format Twizz n'est pas documenté) ---------- */
  const person = p => { p = p || {}; const full = [p.firstName, p.lastName].filter(Boolean).join(" ").trim();
    return { id: str(p.userId || p._id || p.id), name: str(p.name || full || p.username || "Fan"), username: str(p.username || ""), avatar: str(p.avatar || p.avatarPath || p.avatarUrl || "") }; };
  // non lus : Twizz ne documente pas le nom du champ ; on essaie les noms connus, puis « dernier message du fan pas encore lu »
  const UNREAD_KEYS = ["unreadCount", "unread", "unreadMessages", "unreadMessagesCount", "unread_count", "unreadMessageCount", "countUnread", "nbUnread", "creatorUnreadCount", "unreadCountCreator", "unreadByCreator", "newMessages", "newMessagesCount"];
  // qui a envoyé un message : Twizz donne « senderId » dans les messages, mais « sentBy » dans le dernier message de la liste
  const senderOf = m => { m = m || {}; const s = m.senderId || m.sentBy || m.sender; return str(s && typeof s === "object" ? s._id || s.id || s.userId : s); };
  const byFan = (m, fanId) => { const s = senderOf(m); return !!s && (s === fanId || /^(fan|user|subscriber|client|follower)$/i.test(s)); };
  function unreadOf(c, cid, fanId, last) {
    for (const k of UNREAD_KEYS) { const v = c[k]; if (typeof v === "number") return v; if (v && typeof v === "object" && typeof v[cid] === "number") return v[cid]; }
    // le vrai Twizz : « hasNewMessages » sur la conversation (vrai tant que la créatrice n'a pas lu)
    for (const k of ["hasNewMessages", "hasUnread", "hasUnreadMessages", "isUnread", "unreadByCreator"]) if (typeof c[k] === "boolean") return c[k] ? 1 : 0;
    const fromFan = byFan(last, fanId);
    for (const k of ["isRead", "read", "seen", "isSeen", "readByCreator"]) if (typeof last[k] === "boolean") return fromFan && !last[k] ? 1 : 0;
    for (const k of ["isRead", "read", "seen", "isSeen"]) if (typeof c[k] === "boolean") return fromFan && !c[k] ? 1 : 0;
    for (const [k, v] of Object.entries(c)) if (/unread|nonlu|notread|unseen/i.test(k) && typeof v === "number") return v;
    return 0;
  }
  function conv(c, cid) {
    const fanRaw = c.interlocutor || c.fan || c.user || (Array.isArray(c.participants) ? c.participants.find(x => str(x._id || x.userId) !== cid) : null) || {};
    const fan = person(fanRaw), last = c.lastMessage || c.last_message || {}, fromFan = !!fan.id && byFan(last, fan.id);
    // dernier message envoyé par l'équipe (chatter ou IA) : rien à lire sur le site, même si Twizz la garde « non lue » (elle n'a pas été ouverte sur Twizz)
    return { id: str(c._id || c.id), fan, last: { id: str(last._id || ""), text: str(last.text || ""), type: str(last.type || (last.isAudio ? "AUDIO" : "")), at: last.createdAt || c.updatedAt || c.createdAt || null, fromFan },
      unread: !fromFan && fan.id && senderOf(last) ? 0 : unreadOf(c, cid, fan.id, last), type: str(c.type || ""), since: c.createdAt || null, online: c.isOnline === true, subscribed: typeof c.isFanSubscribed === "boolean" ? c.isFanSubscribed : null, tags: (c.tags || []).map(t => str(t.name || t.label || t)).filter(Boolean) };
  }
  function msg(m, fanId) {
    // promo Twizz : active si elle n'a pas de fin ou si sa fin n'est pas passée (sinon le prix redevient le prix normal), comme dans l'appli Twizz
    const p = m.mediaPushPrice || {}, exp = Date.parse(p.expiresOn) || 0, unl = str(p.expireTimeType) === "UNLIMITED", act = !!p.promo && (unl || exp > Date.now());
    const full = p.price ?? p.resultPrice ?? null, price = full == null ? null : act || (p.promo && str(m.status) === "accepted") ? +(p.resultPrice ?? full) : +full;
    return { id: str(m._id), fromFan: !!fanId && str(m.senderId) === fanId, sender: str(m.senderId), type: str(m.type), text: str(m.text), status: str(m.status), at: m.createdAt,
      read: !!m.isRead, price, promo: p.promo && full != null ? { active: act, full: +full, end: exp && !unl ? new Date(exp).toISOString() : null, unlimited: unl, kind: p.discountType === "PERCENTAGE" ? "pct" : p.discountType === "CURRENCY" ? "eur" : null, value: isFinite(+p.discount) && +p.discount > 0 ? +p.discount : null } : null, mediaPushId: str(m.mediaPushId || ""),
      medias: (m.medias || []).map(x => ({ url: str(x.url), thumb: thumbOf(x), audio: !!x.isAudio, private: !!x.isPrivate, video: /video/i.test(str(x.type || x.mimeType)) || /\.(mp4|mov|webm|m3u8)$/i.test(pathOf(str(x.url))), keys: keysOf(x) })) };
  }
  const file = f => { const kind = kindOf(f), url = str(f.url || f.Location || f.path || "");
    return { id: str(f._id || f.id || f.fileId), url, kind, thumb: thumbOf(f) || (kind === "image" ? okUrl(str(f.absolutePath || url)) : ""),
      type: str(f.type || f.mimeType || f.fileType || ""), name: str(f.originalFileName || f.name || f.filename || ""), title: kind === "audio" ? str(f.title || "").slice(0, 40) : "", keys: keysOf(f) }; };

  /* ---------- temps réel : socket Twizz -> flux vers la page ---------- */
  const SUBS = new Set(); let sock = null, live = false, idleT = null;
  const push = (ev, data) => SUBS.forEach(r => { try { r.write(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`); } catch (e) {} });
  // cherche un identifiant de conversation / de créatrice dans un événement, quelle que soit sa forme
  const findId = (o, keys, d = 0) => { if (!o || typeof o !== "object" || d > 4) return ""; for (const k of keys) if (typeof o[k] === "string" && o[k]) return o[k];
    for (const v of Object.values(o)) { const r = findId(v, keys, d + 1); if (r) return r; } return ""; };
  async function connect() {
    if (sock) return; let io; try { io = require("socket.io-client").io; } catch (e) { return; }
    try { await twizz.ensureAuth(); } catch (e) { return; }
    sock = io(process.env.TWIZZ_BASE || "https://api.twizz.com", { transports: ["websocket"], auth: { token: twizz.token(), userId: twizz.accountId() },
      extraHeaders: { Origin: "https://business.twizz.com", "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36" },
      reconnectionDelay: 3000, reconnectionDelayMax: 30000 });
    sock.on("connect", () => { live = true; push("live", { on: true }); });
    sock.on("disconnect", () => { live = false; push("live", { on: false }); });
    let authTries = 0;
    sock.on("connect", () => { authTries = 0; });
    sock.on("connect_error", async e => { live = false; push("live", { on: false });
      const m = String(e && e.message); if (authTries < 3) console.error("Twizz temps réel :", m);
      // badge refusé : on le renouvelle et on relance (socket.io ne réessaie pas seul dans ce cas)
      if (/auth|token|jwt|unauthor|forbidden/i.test(m) && authTries++ < 3) { try { await twizz.reauth(); sock.auth = { token: twizz.token(), userId: twizz.accountId() }; setTimeout(() => sock && sock.connect(), 1500); } catch (er) {} } });
    sock.onAny(async (ev, ...args) => {
      if (/token_exp/.test(ev)) { try { await twizz.reauth(); sock.auth = { token: twizz.token(), userId: twizz.accountId() }; sock.disconnect().connect(); } catch (e) {} return; }
      const conv = findId(args[0], ["conversationId", "conversation_id"]) || (args[0] && args[0].conversation && str(args[0].conversation._id)) || "";
      const creator = findId(args[0], ["creatorId", "creator_id"]);
      drop(conv || "find-all-messages", "/conversations/user/");
      push("tw", { ev, conv, creator });
    });
  }
  function disconnectSoon() { clearTimeout(idleT); idleT = setTimeout(() => { if (!SUBS.size && sock) { try { sock.close(); } catch (e) {} sock = null; live = false; } }, 120e3); }
  app.get("/api/twizz/inbox/stream", auth, inbox, (req, res) => {
    res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" }); res.flushHeaders?.();
    res.write("retry: 3000\n\n"); SUBS.add(res); clearTimeout(idleT); connect().catch(() => {});
    res.write(`event: live\ndata: ${JSON.stringify({ on: live })}\n\n`);
    const ka = setInterval(() => { try { res.write(": ping\n\n"); } catch (e) {} }, 25e3);
    req.on("close", () => { clearInterval(ka); SUBS.delete(res); if (!SUBS.size) disconnectSoon(); });
  });

  /* ---------- lecture ---------- */
  app.get("/api/twizz/inbox/debug/conversation", auth, founder, wrap(async req => {
    const c0 = mapped()[0]; if (!c0) throw bad("Aucune créatrice");
    const j = await G(`/conversations/user/${enc(c0.id)}?page=1&type=GENERAL&creatorId=${enc(c0.id)}`, 60e3), x = arr(j)[0] || {};
    const shape = (o, d = 0) => !o || typeof o !== "object" || d > 2 ? (typeof o === "string" ? "texte" : o) : Array.isArray(o) ? [shape(o[0], d + 1)] : Object.fromEntries(Object.entries(o).map(([k, v]) => [k, shape(v, d + 1)]));
    const L = arr(j).slice(0, 20), fanOf = c => person(c.interlocutor || c.fan || c.user || {}).id;
    const who = c => { const s = senderOf(c.lastMessage || {}); return !s ? "vide" : s === fanOf(c) ? "le fan" : s === c0.id ? "la créatrice" : /^[0-9a-f]{20,}$/i.test(s) ? "un autre compte" : s.length <= 16 ? "« " + s + " »" : "autre"; };
    const kind = v => v === null ? "vide" : Array.isArray(v) ? "liste" : typeof v === "number" ? "nombre" : typeof v === "boolean" ? "vrai/faux" : typeof v === "object" ? "objet" : "texte";
    const keysOf2 = o => { const d = o && (o.data ?? o); return d && typeof d === "object" && !Array.isArray(d) ? Object.fromEntries(Object.entries(d).map(([k, v]) => [k, kind(v)])) : kind(d); };
    const fid = L.map(fanOf).find(Boolean); let fanStats = null, recentShape = null;
    if (fid) { fanStats = keysOf2(await G(`/business/get-fan-purchase-stats/${enc(fid)}?creatorId=${enc(c0.id)}`, 120e3).catch(e => ({ erreur: e.message })));
      const rr = arr(await G(`/creator-fan-tags/recent-purchase?fanId=${enc(fid)}&creatorId=${enc(c0.id)}`, 120e3).catch(() => null)); recentShape = rr.length ? keysOf2(rr[0]) : "aucun achat"; }
    const subs = L.map(c => c.isFanSubscribed), cnt = v => subs.filter(x => x === v).length;
    return { conversation: shape(x), unreadDetected: conv(x, c0.id).unread, fanStats, recentShape, abonnement: { vrai: cnt(true), faux: cnt(false), vide: subs.length - cnt(true) - cnt(false) }, page1: { conversations: L.length, nonLues: L.filter(c => conv(c, c0.id).unread > 0).length, dernierMessagePar: L.map(who), attendent: L.filter(c => conv(c, c0.id).last.fromFan).length } };
  }));
  app.get("/api/twizz/inbox/state", auth, inbox, (req, res) => { const a = req.acc;
    res.json({ send: sendOn(), canSend: a.send, founder: a.founder, manager: !!(a.founder || a.manager), open: openOn(),
      creators: a.all ? mapped() : mapped().filter(c => a.cids.has(c.id)), configured: twizz.configured() }); });
  /* ---------- aperçus de conversations, épingles, inbox ---------- */
  function snapSave(cid, items) { const st = db.prepare("INSERT INTO twizz_conv_snap (creator_id, conv_id, fan_id, data, at) VALUES (?,?,?,?,?) ON CONFLICT(creator_id, conv_id) DO UPDATE SET fan_id = excluded.fan_id, data = excluded.data, at = excluded.at");
    items.forEach(c => { if (c.id && c.fan && c.fan.id) { const { here, ...d } = c; st.run(cid, c.id, c.fan.id, JSON.stringify(d), Date.now()); } }); }
  // recherche d'un fan par son nom : Twizz exige maintenant la page (sinon erreur « $skip: NaN ») ; si Twizz échoue encore, la recherche se fait dans les conversations que le site a déjà vues
  async function searchConvs(cid, q, ttl = 10e3) { try { const j = await G(`/conversations/user/${enc(cid)}/search?search=${enc(q)}&page=1&limit=20&creatorId=${enc(cid)}`, ttl); const L = arr(j); if (L.length) return L.map(c => conv(c, cid)); } catch (e) {}
    const n = String(q).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim(); if (!n) return [];
    const R = db.prepare("SELECT data FROM twizz_conv_snap WHERE creator_id = ? AND at > ? ORDER BY at DESC LIMIT 3000").all(cid, Date.now() - 60 * 864e5), out = [];
    for (const r of R) { let c = null; try { c = JSON.parse(r.data); } catch (e) {} if (!c || !c.fan) continue; const nm = String(c.fan.name || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      if (nm.includes(n) || String(c.fan.username || "").toLowerCase().includes(n)) out.push(c); if (out.length >= 20) break; }
    return out; }
  const snapOf = (cid, fan) => { const r = db.prepare("SELECT data FROM twizz_conv_snap WHERE creator_id = ? AND fan_id = ? ORDER BY at DESC LIMIT 1").get(cid, fan); try { return r ? JSON.parse(r.data) : null; } catch (e) { return null; } };
  // conversations de fans précis (tagués, épinglés) : depuis les aperçus ; sinon une recherche Twizz par pseudo (4 au plus par appel)
  app.get("/api/twizz/inbox/:cid/snaps", auth, inbox, wrap(async req => {
    const cid = creatorOk(req.params.cid), fans = [...new Set(String(req.query.fans || "").split(",").map(str).filter(Boolean))].slice(0, 60), out = []; let tries = 0;
    for (const f of fans) { let c = snapOf(cid, f);
      if (!c && tries < 4) { const nm = (db.prepare("SELECT name FROM twizz_fan_facts WHERE creator_id = ? AND fan_id = ?").get(cid, f) || {}).name || (fans.length === 1 ? str(req.query.name).trim() : "");   // un seul fan demandé (lien d'une notification d'achat) : son pseudo peut venir du lien
        if (nm) { tries++; try { const L = await searchConvs(cid, nm.slice(0, 40), 60e3); snapSave(cid, L); c = L.find(x => x.fan.id === f) || null; } catch (e) {} } }
      if (c) { const h = hereOf(c.id, req.user.id); if (h.length) c.here = h.map(x => x.name); out.push(c); } }
    return { items: out };
  }));
  const pinsOf = cid => db.prepare("SELECT p.fan_id fan, p.conv_id conv, p.at, p.user_id uid, u.username by, COALESCE(p.kind, 'pin') kind, p.rel_until rel, p.fan_name name, b.username giver FROM twizz_pins p LEFT JOIN users u ON u.id = p.user_id LEFT JOIN users b ON b.id = p.by_id WHERE p.creator_id = ? ORDER BY p.at").all(cid);
  // épinglés : chacun ne voit que ceux qu'il a le droit de voir (les managers voient tout)
  const pinsFor = (cid, req) => { const a = req.acc || {}, P = pinsOf(cid); if (a.founder || a.manager) return P; const see = seeOf(cid, req); return P.filter(p => see(p.fan, p.conv)); };
  app.get("/api/twizz/inbox/:cid/pins", auth, inbox, wrap(async req => ({ pins: pinsFor(creatorOk(req.params.cid), req) })));
  app.post("/api/twizz/inbox/:cid/pin/:fan", auth, inbox, wrap(async req => {
    const cid = creatorOk(req.params.cid), fan = str(req.params.fan).slice(0, 64), a = req.acc || {};
    const cur = db.prepare("SELECT kind, user_id FROM twizz_pins WHERE creator_id = ? AND fan_id = ?").get(cid, fan);
    if (cur && cur.kind === "assign" && !a.founder && !a.manager) { const e = new Error("Ce fan est attribué par un manager : lui seul peut changer ça"); e.status = 403; throw e; }
    if (req.body?.on) db.prepare("INSERT INTO twizz_pins (creator_id, fan_id, conv_id, user_id, at) VALUES (?,?,?,?,?) ON CONFLICT(creator_id, fan_id) DO UPDATE SET conv_id = excluded.conv_id, user_id = excluded.user_id, at = excluded.at, kind = 'pin', by_id = NULL, rel_until = NULL").run(cid, fan, str(req.body.conv).slice(0, 64), req.user.id, Date.now());
    else db.prepare("DELETE FROM twizz_pins WHERE creator_id = ? AND fan_id = ?").run(cid, fan);
    push("pin", { creator: cid, fan }); SHARE.delete(String(cid)); return { pins: pinsFor(cid, req) };
  }));
  // inbox : les chatters en shift sur la créatrice (renfort compris) se partagent les fans moitié-moitié
  app.get("/api/twizz/inbox/:cid/split", auth, inbox, wrap(async req => {
    const users = shareUsers(creatorOk(req.params.cid));
    // un fan à qui un chatter de l'inbox a écrit il y a moins de 3 h reste chez lui (pas de changement en cours de discussion)
    const ids = new Set(users.map(u => u.id)), sticky = {};
    db.prepare("SELECT conv_id, user_id, MAX(at) at FROM twizz_sent WHERE creator_id = ? AND at > ? GROUP BY conv_id").all(req.params.cid, Date.now() - 3 * 3600e3)
      .forEach(r => { if (ids.has(r.user_id)) sticky[r.conv_id] = r.user_id; });
    return { users, me: req.user.id, sticky };
  }));
  // équipe : qui a accès à la messagerie (fondateur)
  const teamOut = () => { const M = mapped(), um = {}; try { db.prepare("SELECT user_id, model_id FROM user_models").all().forEach(r => (um[r.user_id] = um[r.user_id] || []).push(r.model_id)); } catch (e) {}
    const lv = {}; db.prepare("SELECT user_id, level FROM twizz_inbox_access").all().forEach(r => lv[r.user_id] = r.level);
    const users = db.prepare("SELECT id, username, role, grade FROM users WHERE active = 1 AND role IN ('admin', 'chatter') ORDER BY role, username").all()
      .filter(u => !(u.role === "admin" && (u.grade === "founder" || u.grade === "assistant")))
      .map(u => ({ id: u.id, username: u.username, manager: u.role === "admin", tl: u.grade === "tl", level: lv[u.id] ?? (u.role === "admin" ? 2 : 0),
        creators: u.role === "admin" ? M.map(c => c.label) : M.filter(c => (um[u.id] || []).includes(c.model_id)).map(c => c.label) }));
    return { open: openOn(), send: sendOn(), users }; };
  app.get("/api/twizz/inbox/team", auth, teamAdm, (req, res) => res.json({ ...teamOut(), founder: req.user.rk === "founder" }));
  app.post("/api/twizz/inbox/team", auth, teamAdm, (req, res) => { const b = req.body || {}, fd = req.user.rk === "founder";
    const uid = parseInt(b.user_id, 10);
    if (uid && !fd) { const t = db.prepare("SELECT role FROM users WHERE id = ?").get(uid); if (!t || t.role !== "chatter") return res.status(403).json({ error: "Seul le fondateur règle l'accès des managers" }); }
    if (typeof b.open === "boolean") S.set("twizz_inbox_open", b.open);
    if (uid && [0, 1, 2].includes(+b.level)) db.prepare("INSERT INTO twizz_inbox_access (user_id, level, by, at) VALUES (?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET level = excluded.level, by = excluded.by, at = excluded.at").run(uid, +b.level, req.user.id, Date.now());
    res.json({ ...teamOut(), founder: fd }); });
  // présence sur une conversation : la page le signale toutes les 20 s (et quand on écrit) ; renvoie qui d'autre est dessus
  app.post("/api/twizz/inbox/:cid/here/:conv", auth, inbox, (req, res) => { const conv = str(req.params.conv).slice(0, 64), me = req.user.id;
    if (req.body?.leave) { const L = HERE.get(conv); if (L) { L.delete(me); if (!L.size) HERE.delete(conv); } return res.json({ others: [] }); }
    const L = HERE.get(conv) || new Map(), prev = L.get(me) || {}; const typing = !!req.body?.typing;
    L.set(me, { name: req.user.username, at: Date.now(), typing: typing || prev.typing, typingAt: typing ? Date.now() : prev.typingAt || 0 }); HERE.set(conv, L);
    if (HERE.size > 2000) HERE.delete(HERE.keys().next().value);
    res.json({ others: hereOf(conv, me) }); });
  app.post("/api/twizz/inbox/state", auth, founder, (req, res) => { if (typeof req.body?.send === "boolean") S.set("twizz_inbox_send", req.body.send); res.json({ send: sendOn() }); });
  // non lus d'une créatrice : nombre de conversations non lues, lu dans sa liste (même requête et même cache que la liste)
  const applySeen = (cid, items) => { const S2 = new Map(db.prepare("SELECT conv_id, last_at FROM twizz_seen WHERE creator_id = ?").all(cid).map(r => [r.conv_id, r.last_at]));
    items.forEach(c => { const t = S2.get(c.id); if (c.unread > 0 && t && t >= (ts(c.last.at) || 0)) c.unread = 0; }); return items; };
  app.post("/api/twizz/inbox/:cid/seen/:conv", auth, inbox, wrap(async req => { const cid = creatorOk(req.params.cid), conv = str(req.params.conv).slice(0, 64), t = ts(req.body?.last_at) || Date.now();
    db.prepare("INSERT INTO twizz_seen (creator_id, conv_id, last_at, user_id, at) VALUES (?,?,?,?,?) ON CONFLICT(creator_id, conv_id) DO UPDATE SET last_at = MAX(last_at, excluded.last_at), user_id = excluded.user_id, at = excluded.at").run(cid, conv, t, req.user.id, Date.now());
    // ouverte par un chatter : lue aussi chez Twizz (une requête, seulement si l'envoi est permis pour lui ; la messagerie n'appelle ceci que pour une conversation non lue)
    let twizz = false; if (sendOn() && !req.viewAs && !(req.acc && !req.acc.send)) twizz = await readConv(cid, conv, true);
    return { ok: true, twizz }; }));
  // pastille de la créatrice : quand la 1re page est pleine de non lus, on compte aussi les suivantes
  // (mêmes pages que le fil, gardées à part 90 s ; 6 pages au plus) : plus de plafond à 15
  // toutes les conversations non lues (filtre « Non lus » du CRM Twizz) : lues jusqu'au bout, 10 pages au plus ; la 1re gardée 20 s, les suivantes 60 s
  async function unreadConvs(cid, fresh) {
    const P = p => `/conversations/user/Unread/${enc(cid)}?page=${p}&type=GENERAL&creatorId=${enc(cid)}`; if (fresh) drop(P(1));
    const out = [], ids = new Set(); let pages = 1;
    for (let p = 1; p <= Math.min(pages, 10); p++) {
      const j = p === 1 ? await G(P(1), 20e3) : await GD(P(p), 60e3), d = j && j.data, L = arr(j); pages = (d && d.totalPages) || (L.length >= 10 ? p + 1 : p);
      if (!L.length) break; L.forEach(c => { const x = conv(c, cid); if (x.id && !ids.has(x.id)) { ids.add(x.id); out.push(x); } });
      if (p < pages) await new Promise(r => setTimeout(r, 300)); }
    return out;
  }
  // pastille de la créatrice : nombre de conversations non lues (toutes, pas seulement la 1re page)
  app.get("/api/twizz/inbox/:cid/unread", auth, inbox, wrap(async req => { const cid = creatorOk(req.params.cid);
    const see = req.acc && !req.acc.founder && !req.acc.manager ? seeOf(cid, req) : null;
    return { count: applySeen(cid, await unreadConvs(cid)).filter(c => c.unread > 0 && (!see || !c.fan || !c.fan.id || see(c.fan.id, c.id))).length }; }));
  app.get("/api/twizz/inbox/:cid/unread-list", auth, inbox, wrap(async req => { const cid = creatorOk(req.params.cid);
    let items = decorate(cid, applySeen(cid, await unreadConvs(cid, req.query.fresh === "1")), req); const tri = triOf(cid, req); if (tri) items = items.filter(c => !c.fan.id || tri(c.fan.id));
    if (req.acc && !req.acc.founder && !req.acc.manager) { const see = seeOf(cid, req); items = items.filter(c => !c.fan.id || see(c.fan.id, c.id)); }
    return { items }; }));
  // tri des fans : pour savoir si un fan a déjà payé (médias, médias push, collections), le site demande à Twizz ce qu'il a dépensé. Un fan à la fois, 1,5 s entre deux demandes, une seule fois par fan et par heure
  const SPQ = [], SPSEEN = new Map(); let spBusy = false;
  async function spRun() { spBusy = true; try { while (SPQ.length) { const [cid, fan] = SPQ.shift();
        try { const j = await G(`/business/get-fan-purchase-stats/${enc(fan)}?creatorId=${enc(cid)}`, 600e3), d = (j && (j.data ?? j)) || {}, k = Object.keys(d).find(k => /totalSpent|spent/i.test(k)); if (k) fact(cid, fan, { spend: +d[k] || 0 }); } catch (e) {}
        await new Promise(r => setTimeout(r, 1500)); } } finally { spBusy = false; } }
  app.locals.spendLater = (cid, fan) => { const k = cid + ":" + fan, t = SPSEEN.get(k); if ((t && Date.now() - t < 3600e3) || SPQ.length >= 400) return; SPSEEN.set(k, Date.now()); if (SPSEEN.size > 5000) SPSEEN.clear(); SPQ.push([cid, fan]); if (!spBusy) spRun(); };
  // l'IA fait le tri : ce chatter ne voit que les fans qualifiés (voir twizz-ai.js, app.locals.triInbox) ; null = rien n'est caché
  // un manager ou le fondateur peut afficher la messagerie telle que la voient les chatters (?vue=chatters)
  // supprimer un message envoyé par l'équipe, tant que le fan ne l'a pas lu (même règle que l'appli Twizz) ; les managers sont prévenus et voient le message supprimé
  db.exec("CREATE TABLE IF NOT EXISTS twizz_deleted (id INTEGER PRIMARY KEY, creator_id TEXT, conv_id TEXT, fan_id TEXT, fan_name TEXT, msg_id TEXT, type TEXT, text TEXT, price REAL, medias TEXT, sent_at INTEGER, user_id INTEGER, at INTEGER)");
  const J = (v, d) => { try { const x = JSON.parse(v); return x == null ? d : x; } catch (e) { return d; } };
  app.post("/api/twizz/inbox/:cid/delete-msg", auth, inbox, wrap(async req => { const cid = creatorOk(req.params.cid), b = req.body || {}, id = str(b.messageId), conv = str(b.conv), fan = str(b.fan);
    if (req.viewAs) throw bad("Pas en vue « en tant que »"); if (!id || !conv) throw bad("Message inconnu");
    const path = `/messages/find-all-messages?conversationId=${enc(conv)}&creatorId=${enc(cid)}&page=1`; drop(path);
    const m = ((await G(path, 0)) || {}).data, it = ((m && m.data) || []).map(x => msg(x, fan)).find(x => x.id === id);
    if (!it) throw bad("Message introuvable : il est peut-être trop ancien");
    if (it.fromFan) throw bad("On ne peut supprimer que les messages de l'équipe");
    if (it.read) throw bad("Le fan a déjà lu ce message : Twizz ne permet plus de le supprimer");
    await call("PATCH", "/messages/delete-message", { messageId: id, creatorId: cid }, true);
    const name = str(b.name).slice(0, 80);
    db.prepare("INSERT INTO twizz_deleted (creator_id, conv_id, fan_id, fan_name, msg_id, type, text, price, medias, sent_at, user_id, at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
      .run(cid, conv, fan, name, id, it.type, it.text, it.price, JSON.stringify((it.medias || []).map(x => ({ thumb: x.thumb, video: x.video, private: x.private }))), Date.parse(it.at) || Date.now(), req.user.id, Date.now());
    drop(path, conv, `/conversations/user/${enc(cid)}`);
    try { const mg = db.prepare("SELECT id FROM users WHERE active = 1 AND deleted_at IS NULL AND role = 'admin' AND COALESCE(grade, '') <> 'assistant' AND id <> ?").all(req.user.id).map(r => r.id);
      const what = it.text ? "« " + it.text.slice(0, 120) + " »" : it.medias.length ? (it.price > 0 ? `un média à ${it.price} €` : "un média") : "un message";
      const q = new URLSearchParams({ cr: cid, conv, fan, name: name || "Fan" });
      if (notify && mg.length) notify.pushMany(mg, null, { title: `🗑 ${req.user.username} a supprimé un message`, body: `${name || "Un fan"} : ${what}`, url: "/messagerie?" + q, tag: "del-" + id }); } catch (e) {}
    return { ok: true }; }));
  const mgrView = req => !!req.user && !["chatter", "tl"].includes(req.user.rk);
  // partage de l'inbox d'une créatrice entre les chatters en shift dessus et les chatters en formation en shift accompagné
  // (même règle que la messagerie : fan épinglé → chez celui qui l'a épinglé ; écrit il y a moins de 3 h → chez celui qui a écrit ; sinon moitié-moitié)
  const hsh = v => { let h = 7; for (const ch of String(v)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };
  function shareUsers(cid) { const c = db.prepare("SELECT model_id FROM twizz_creators WHERE twizz_id = ?").get(cid);
    const U = !c || !c.model_id ? [] : app.locals.shiftNow ? app.locals.shiftNow(c.model_id).map(u => ({ id: u.id, name: u.name }))
      : db.prepare("SELECT DISTINCT u.id, u.username name FROM clocks k JOIN users u ON u.id = k.user_id WHERE k.model_id = ? AND k.end_at IS NULL").all(c.model_id);
    try { (app.locals.supLive ? app.locals.supLive(cid) : []).forEach(s => { const x = U.find(u => u.id === s.id); if (x) x.sup = true; else U.push({ id: s.id, name: s.name, sup: true }); }); } catch (e) {}
    return U.sort((a, b) => a.id - b.id); }
  const SHARE = new Map();
  function shareOf(cid) { const k = String(cid), hit = SHARE.get(k); if (hit && Date.now() - hit.at < 15e3) return hit;
    const U = shareUsers(cid), ids = new Set(U.map(u => u.id)), sup = new Set(U.filter(u => u.sup).map(u => u.id)), sticky = {}, pins = {}, t = Date.now();
    db.prepare("SELECT conv_id, user_id, MAX(at) at FROM twizz_sent WHERE creator_id = ? AND at > ? AND user_id IS NOT NULL GROUP BY conv_id").all(cid, t - 3 * 3600e3).forEach(r => { if (ids.has(r.user_id)) sticky[r.conv_id] = r.user_id; });
    try { db.prepare("SELECT fan_id, conv_id, user_id, COALESCE(kind, 'pin') kind, rel_until, at, fan_name FROM twizz_pins WHERE creator_id = ?").all(cid).forEach(r => { pins[r.fan_id] = r; }); } catch (e) {}
    // fan attribué (et pas rendu à l'inbox partagée) : à son chatter, en shift ou pas
    const assigned = fan => { const p = fan && pins[fan]; return p && p.kind === "assign" && !(p.rel_until > Date.now()) ? p.user_id : null; };
    const S = { at: t, users: U, ids, sup, pins, assigned, name: id => (U.find(u => u.id === id) || {}).name || "",
      owner: (conv, fan) => { const as = assigned(fan); if (as != null) return as;
        const p = fan && pins[fan]; if (p && p.kind !== "assign" && ids.has(p.user_id)) return p.user_id;
        if (!U.length) return null; if (conv && sticky[conv] != null) return sticky[conv]; return U[hsh(fan || conv) % U.length].id; } };
    SHARE.set(k, S); return S; }
  // ce qu'un compte a le droit de voir et d'ouvrir sur une créatrice :
  // managers et fondateur : tout ; chatter en formation : son inbox ; chatter : ses fans attribués toujours, et pendant son shift
  // les autres fans de l'inbox partagée, sauf ceux attribués à quelqu'un d'autre ou dans l'inbox d'un chatter en formation
  function seeOf(cid, req) { const a = req.acc || {}, me = req.user.id; if (a.founder || a.manager) return () => true;
    const S = shareOf(cid);
    if (a.sup) return (fan, conv) => S.owner(conv, fan) === me;
    const on = S.ids.has(me);
    // en shift : seulement SA part de l'inbox (plus les fans qui lui sont attribués) ; la part des autres chatters n'est visible que des managers
    return (fan, conv) => { const as = S.assigned(fan); if (as != null) return as === me; if (!on) return false; const o = S.owner(conv, fan); return o == null || o === me; }; }
  const fanOfConv = (cid, conv) => (db.prepare("SELECT fan_id FROM twizz_conv_snap WHERE creator_id = ? AND conv_id = ?").get(cid, conv) || {}).fan_id || null;
  app.locals.supOwner = (cid, conv, fan) => { const S = shareOf(cid); if (!S.sup.size) return null; const o = S.owner(conv, fan); return S.sup.has(o) ? o : null; };
  // l'IA de secours laisse les fans attribués (tant qu'ils ne sont pas rendus) et ceux des chatters en formation
  app.locals.fanTaken = (cid, conv, fan) => { const S = shareOf(cid); if (S.assigned(fan) != null) return true; if (!S.sup.size) return false; return S.sup.has(S.owner(conv, fan)); };
  const triBase = (cid, req) => { try { if (!app.locals.triInbox) return null; if (req.query.vue === "chatters" && mgrView(req)) return app.locals.triInbox(cid, { ...req.user, rk: "chatter" }); return app.locals.triInbox(cid, req.user); } catch (e) { return null; } };
  // shifts accompagnés : le chatter en formation a sa propre inbox, avec sa part des fans (même partage que les chatters en shift sur la créatrice) ;
  // les autres chatters ne voient pas ses fans pendant le shift ; les managers voient tout, ses fans marqués
  const triOf = (cid, req) => { const a = req.acc || {};
    if (a.sup) return null;
    return triBase(cid, req); };
  const supMark = (cid, items) => { const S = shareOf(cid); items.forEach(c => { const f = c.fan && c.fan.id, as = S.assigned(f); if (as != null) { c.assigned = userName(as); return; }
    if (!S.sup.size) return; const o = S.owner(c.id, f); if (S.sup.has(o)) { c.sup = true; c.supBy = S.name(o); } }); return items; };
  // fans attribués à ce chatter qui ne sont pas dans les pages lues : repris de la dernière version vue par le site
  function fillMine(cid, req, items) { const S = shareOf(cid), me = req.user.id, have = new Set(items.map(c => c.fan && c.fan.id));
    Object.values(S.pins).forEach(p => { if (S.assigned(p.fan_id) !== me || have.has(p.fan_id)) return;
      const sn = snapOf(cid, p.fan_id); items.push(sn && sn.fan ? { ...sn, id: sn.id || p.conv_id } : { id: p.conv_id, fan: { id: p.fan_id, name: p.fan_name || "Fan" }, last: { id: "", text: "", type: "", at: null, fromFan: false }, unread: 0, type: "GENERAL", since: null, online: false, subscribed: null, tags: [] }); });
    return items; }
  // fan attribué qui attend depuis 30 min sans réponse de son chatter, pendant qu'un autre chatter est en shift : rendu à l'inbox partagée pour 3 h
  function releaseCheck(cid, items) { const S = shareOf(cid), t = Date.now(); let n = 0;
    items.forEach(c => { const f = c.fan && c.fan.id, as = S.assigned(f); if (as == null || !c.last || !c.last.fromFan) return;
      const p = S.pins[f], from = Math.max(Date.parse(c.last.at) || 0, (p && p.at) || 0); if (!from || t - from < 30 * 60e3) return;
      if (!S.users.some(u => u.id !== as)) return;
      db.prepare("UPDATE twizz_pins SET rel_until = ? WHERE creator_id = ? AND fan_id = ?").run(t + 3 * 3600e3, cid, f); n++;
      const who = userName(as), name = (c.fan && c.fan.name) || "Un fan", url = "/messagerie?" + new URLSearchParams({ cr: cid, conv: c.id, fan: f, name });
      try { const mg = db.prepare("SELECT id FROM users WHERE active = 1 AND deleted_at IS NULL AND role = 'admin' AND COALESCE(grade, '') <> 'assistant'").all().map(r => r.id);
        if (notify) { notify.pushMany(mg, null, { title: `⏱ ${name} rendu à l'inbox partagée`, body: `Attribué à ${who}, sans réponse depuis 30 min : les chatters en shift le prennent`, url, tag: "rel-" + f });
          notify.push(as, null, { title: `⏱ ${name} est reparti dans l'inbox partagée`, body: "Il attendait depuis 30 min : un chatter en shift le prend. Il te revient dans 3 h.", url: "/messagerie", tag: "rel-" + f }); } } catch (e) {} });
    if (n) { SHARE.delete(String(cid)); push("pin", { creator: cid }); } }
  // managers : transférer un fan dans l'inbox d'un chatter (pendant son shift) ou le lui attribuer (même hors shift)
  const mgrOnly = req => { const a = req.acc || {}; if (!a.founder && !a.manager) { const e = new Error("Réservé aux managers"); e.status = 403; throw e; } };
  function crewOf(cid) { const S = shareOf(cid), on = new Set(S.users.map(u => u.id)), out = [];
    db.prepare("SELECT id, username, stage FROM users WHERE active = 1 AND deleted_at IS NULL AND role <> 'admin' ORDER BY username COLLATE NOCASE").all().forEach(u => {
      if (u.stage === "formation" && !on.has(u.id)) return;
      if (on.has(u.id) || scopeOf(u.id).has(cid)) out.push({ id: u.id, name: u.username, on: on.has(u.id), trainee: u.stage === "formation" }); });
    return out.sort((a, b) => b.on - a.on); }
  app.get("/api/twizz/inbox/:cid/crew", auth, inbox, wrap(async req => { mgrOnly(req); return { crew: crewOf(creatorOk(req.params.cid)) }; }));
  app.post("/api/twizz/inbox/:cid/give/:fan", auth, inbox, wrap(async req => { mgrOnly(req);
    const cid = creatorOk(req.params.cid), fan = str(req.params.fan).slice(0, 64), b = req.body || {}, conv = str(b.conv).slice(0, 64), name = str(b.name).slice(0, 80) || "Un fan";
    if (b.off) { db.prepare("DELETE FROM twizz_pins WHERE creator_id = ? AND fan_id = ?").run(cid, fan); SHARE.delete(String(cid)); push("pin", { creator: cid, fan }); return { pins: pinsOf(cid) }; }
    const kind = b.kind === "assign" ? "assign" : "pin", to = crewOf(cid).find(u => u.id === +b.to);
    if (!to) throw bad("Ce chatter ne travaille pas sur cette créatrice");
    if (kind === "pin" && !to.on) throw bad(`${to.name} n'est pas en shift : attribue-lui le fan pour qu'il puisse lui répondre hors shift`);
    db.prepare("INSERT INTO twizz_pins (creator_id, fan_id, conv_id, user_id, at, kind, by_id, rel_until, fan_name) VALUES (?,?,?,?,?,?,?,NULL,?) ON CONFLICT(creator_id, fan_id) DO UPDATE SET conv_id = excluded.conv_id, user_id = excluded.user_id, at = excluded.at, kind = excluded.kind, by_id = excluded.by_id, rel_until = NULL, fan_name = excluded.fan_name")
      .run(cid, fan, conv, to.id, Date.now(), kind, req.user.id, name);
    SHARE.delete(String(cid)); push("pin", { creator: cid, fan }); push("give", { to: to.id, creator: cid, fan, conv, name, kind, by: req.user.username });
    const wait = b.wait ? ` : il attend depuis ${b.wait}` : "", url = "/messagerie?" + new URLSearchParams({ cr: cid, conv, fan, name });
    try { if (notify) notify.push(to.id, null, { title: kind === "assign" ? `⭐ ${name} t'est attribué` : `↪ ${name} est dans ton inbox`, body: kind === "assign" ? `${req.user.username} te le confie : tu peux lui écrire même hors shift` : `${req.user.username} te l'a transféré${wait}`, url, tag: "give-" + fan, urgent: kind === "pin" }); } catch (e) {}
    return { pins: pinsOf(cid), to: to.name };
  }));
  // ---------- messages du manager à l'écran d'un chatter en shift (conseil discret, ou important à confirmer) ----------
  db.exec("CREATE TABLE IF NOT EXISTS coach_msgs (id INTEGER PRIMARY KEY, to_id INTEGER NOT NULL, by_id INTEGER NOT NULL, text TEXT NOT NULL, level TEXT NOT NULL DEFAULT 'tip', cid TEXT, conv TEXT, fan TEXT, fan_name TEXT, at INTEGER NOT NULL, seen_at INTEGER, ack_at INTEGER)");
  try { db.exec("CREATE INDEX IF NOT EXISTS coach_to ON coach_msgs(to_id, at)"); } catch (e) {}
  const coachRow = r => ({ id: r.id, text: r.text, level: r.level, cid: r.cid, conv: r.conv, fan: r.fan, name: r.fan_name, at: r.at, seen: r.seen_at, ack: r.ack_at, by: r.by_name, to: r.to_name, toId: r.to_id });
  const COACH_SQL = "SELECT m.*, b.username by_name, t.username to_name FROM coach_msgs m LEFT JOIN users b ON b.id = m.by_id LEFT JOIN users t ON t.id = m.to_id";
  const mgrOf = req => { const a = accessOf(req); return a && (a.founder || a.manager) ? a : null; };
  app.post("/api/twizz/coach", auth, wrap(async req => { if (!mgrOf(req)) { const e = new Error("Réservé aux managers"); e.status = 403; throw e; }
    const b = req.body || {}, text = str(b.text).trim().slice(0, 500), level = b.level === "important" ? "important" : "tip";
    const to = db.prepare("SELECT id, username FROM users WHERE id = ? AND active = 1 AND deleted_at IS NULL").get(+b.to);
    if (!to) throw bad("Chatter introuvable"); if (!text) throw bad("Écris ton message");
    const cid = b.cid ? creatorOk(str(b.cid)) : null;
    const id = db.prepare("INSERT INTO coach_msgs (to_id, by_id, text, level, cid, conv, fan, fan_name, at) VALUES (?,?,?,?,?,?,?,?,?)").run(to.id, req.user.id, text, level, cid, b.conv ? str(b.conv).slice(0, 64) : null, b.fan ? str(b.fan).slice(0, 64) : null, b.name ? str(b.name).slice(0, 80) : null, Date.now()).lastInsertRowid;
    push("coach", { to: to.id, id });   // le texte ne passe pas dans le flux commun : le chatter va le chercher
    try { if (notify) notify.push(to.id, null, { title: level === "important" ? `📣 Message important de ${req.user.username}` : `💬 ${req.user.username}`, body: text.slice(0, 140), url: "/messagerie", tag: "coach-" + id, urgent: level === "important" }); } catch (e) {}
    return { ok: true, msg: coachRow(db.prepare(COACH_SQL + " WHERE m.id = ?").get(id)) }; }));
  app.get("/api/twizz/coach/mine", auth, wrap(async req => ({ msgs: db.prepare(COACH_SQL + " WHERE m.to_id = ? AND m.at > ? ORDER BY m.at DESC LIMIT 20").all(req.user.id, Date.now() - 7 * 864e5).map(coachRow) })));
  app.post("/api/twizz/coach/:id/seen", auth, wrap(async req => { const r = db.prepare("SELECT * FROM coach_msgs WHERE id = ? AND to_id = ?").get(+req.params.id, req.user.id); if (!r) throw bad("Message introuvable");
    const t = Date.now(); db.prepare("UPDATE coach_msgs SET seen_at = COALESCE(seen_at, ?), ack_at = CASE WHEN ? THEN COALESCE(ack_at, ?) ELSE ack_at END WHERE id = ?").run(t, req.body && req.body.ack ? 1 : 0, t, r.id);
    push("coach-seen", { id: r.id, by: r.by_id }); return { ok: true }; }));
  app.get("/api/twizz/coach/sent", auth, wrap(async req => { if (!mgrOf(req)) { const e = new Error("Réservé aux managers"); e.status = 403; throw e; }
    const to = +req.query.to || 0; return { msgs: db.prepare(COACH_SQL + (to ? " WHERE m.to_id = ?" : " WHERE 1 = ?") + " AND m.at > ? ORDER BY m.at DESC LIMIT 15").all(to || 1, Date.now() - 3 * 864e5).map(coachRow) }; }));
  // chatters en shift en ce moment, toutes créatrices (pour choisir à qui écrire)
  app.get("/api/twizz/coach/crew", auth, wrap(async req => { if (!mgrOf(req)) { const e = new Error("Réservé aux managers"); e.status = 403; throw e; }
    const seen = new Map(); mapped().forEach(c => shareUsers(c.id).forEach(u => { const x = seen.get(u.id) || { id: u.id, name: u.name, trainee: !!u.sup, on: [] }; x.on.push(c.label || c.id); seen.set(u.id, x); }));
    return { crew: [...seen.values()].sort((a, b) => a.name.localeCompare(b.name)) }; }));
  const userName = id => (db.prepare("SELECT username FROM users WHERE id = ?").get(id) || {}).username || "un chatter";
  const triAvail = (cid, req) => { try { return mgrView(req) && !!app.locals.triInbox && !!app.locals.triInbox(cid, { ...req.user, rk: "chatter" }); } catch (e) { return false; } };
  // auteur du dernier message, faits du fan, aperçus, qui est dessus : pour toute liste de conversations
  function decorate(cid, items, req) {
    const by = authors(items.filter(c => !c.last.fromFan).map(c => c.last.id));
    const near = db.prepare("SELECT u.username name, s.via, s.at FROM twizz_sent s LEFT JOIN users u ON u.id = s.user_id WHERE s.conv_id = ? ORDER BY s.at DESC LIMIT 1");
    items.forEach(c => { if (c.last.fromFan) return; c.last.by = by[c.last.id] || null;
      if (!c.last.by && c.last.at) { const r = near.get(c.id); if (r && Math.abs(r.at - Date.parse(c.last.at)) < 120e3) c.last.by = r.via === "ia" ? "🤖 IA" : r.name || null; } });
    try { items.forEach(c => c.fan.id && fact(cid, c.fan.id, { name: c.fan.name, first_at: ts(c.since), [c.last.fromFan ? "fan_at" : "team_at"]: ts(c.last.at) })); } catch (e) {}
    try { snapSave(cid, items); } catch (e) {}
    items.forEach(c => { const h = hereOf(c.id, req.user.id); if (h.length) c.here = h.map(x => x.name); });
    return items;
  }
  /* ---------- Bulletin de l'agence de chatting : chaque matin, l'IA relit un échantillon des conversations de la veille ---------- */
  db.exec("CREATE TABLE IF NOT EXISTS agency_reports (day TEXT NOT NULL, creator_id TEXT NOT NULL, model_id INTEGER, data TEXT, at INTEGER, PRIMARY KEY (day, creator_id))");
  const BX = { run: false, last: 0, errs: [] };
  const dayOf = ms => new Date(ms).toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
  const hm = ms => new Date(ms).toLocaleTimeString("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" });
  async function sampleOf(cid, n) {
    const P = `/conversations/user/${enc(cid)}?page=1&type=GENERAL&creatorId=${enc(cid)}`, since = Date.now() - 26 * 3600e3;
    const cs = arr(await G(P, 60e3)).map(c => conv(c, cid)).filter(c => c.fan.id && Date.parse(c.last.at) > since).slice(0, n), out = [];
    for (const c of cs) { await new Promise(r => setTimeout(r, 400));
      const j = await G(`/messages/find-all-messages?conversationId=${enc(c.id)}&creatorId=${enc(cid)}&page=1`, 60e3).catch(() => null);
      const L = arr(j).map(m => msg(m, c.fan.id)).filter(m => m.at).sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(-30);
      if (L.length) out.push({ c, L }); }
    return out;
  }
  function metricsOf(S) {
    let waits = [], unanswered = 0, offers = 0, opened = 0;
    S.forEach(({ L }) => { L.forEach((m, i) => { if (m.fromFan && (i === 0 || !L[i - 1].fromFan)) { const nx = L.slice(i + 1).find(x => !x.fromFan); if (nx) waits.push((Date.parse(nx.at) - Date.parse(m.at)) / 60e3); }
        if (!m.fromFan && m.price > 0) { offers++; if (/accept/i.test(m.status)) opened++; } });
      const last = L[L.length - 1]; if (last && last.fromFan && Date.now() - Date.parse(last.at) > 2 * 3600e3) unanswered++; });
    waits.sort((a, b) => a - b); const med = waits.length ? waits[Math.floor(waits.length / 2)] : null;
    return { convs: S.length, delayMin: med == null ? null : Math.round(med), unanswered, offers, opened };
  }
  async function gradeOf(name, S, M) {
    const key = String(process.env.XAI_API_KEY || "").trim(); if (!key) throw new Error("Clé xAI absente");
    const tr = S.map(({ c, L }, k) => `### Conversation ${k + 1} — fan « ${c.fan.name} »\n` + L.map(m => `[${hm(Date.parse(m.at))}] ${m.fromFan ? "FAN" : "MODÈLE"} : ${m.price > 0 ? `(média payant ${m.price} €${/accept/i.test(m.status) ? ", acheté" : ""}) ` : ""}${String(m.text || (m.medias && m.medias.length ? "[média]" : "")).slice(0, 220)}`).join("\n")).join("\n\n");
    const sys = `Tu contrôles la qualité du travail d'une agence de chatting qui répond aux fans au nom de la créatrice « ${name} » sur une plateforme de contenus pour adultes. Tu ne rédiges aucun message pour les fans : tu notes le travail de l'agence, en français, de façon concrète et brève. Critères notés sur 10 : rapidité (délais de réponse, fans laissés sans réponse), ton (naturel, crédible, cohérent, pas de copier-coller), vente (médias proposés au bon moment, prix, relances après un refus), relances (fans actifs relancés), règles (aucune promesse de rencontre réelle, aucune donnée personnelle, aucun contenu interdit, rien sur des mineurs). Signale au plus 3 conversations à revoir, avec une citation courte (moins de 12 mots) d'un message de la MODÈLE et la raison ; tu peux aussi signaler une conversation exemplaire. Réponds uniquement avec la fonction.`;
    const tool = { type: "function", function: { name: "bulletin", parameters: { type: "object", required: ["score", "verdict", "criteres", "conversations"], properties: {
      score: { type: "number" }, verdict: { type: "string" }, resume: { type: "string" },
      criteres: { type: "array", items: { type: "object", required: ["nom", "note", "commentaire"], properties: { nom: { type: "string", enum: ["Rapidité", "Ton", "Vente", "Relances", "Règles"] }, note: { type: "number" }, commentaire: { type: "string" } } } },
      conversations: { type: "array", items: { type: "object", required: ["fan", "etiquette", "citation", "raison"], properties: { fan: { type: "string" }, etiquette: { type: "string" }, citation: { type: "string" }, raison: { type: "string" }, bien: { type: "boolean" } } } } } } } };
    const body = { model: process.env.XAI_REPORT_MODEL || "grok-4-1-fast-non-reasoning", temperature: 0.3, max_tokens: 1400, tools: [tool], tool_choice: { type: "function", function: { name: "bulletin" } },
      messages: [{ role: "system", content: sys }, { role: "user", content: `Chiffres mesurés sur ${M.convs} conversations des dernières 24 h : délai médian de réponse ${M.delayMin == null ? "inconnu" : M.delayMin + " min"}, ${M.unanswered} fan(s) sans réponse depuis plus de 2 h, ${M.offers} média(s) payant(s) proposé(s), ${M.opened} acheté(s).\n\n${tr}` }] };
    const r = await fetch(String(process.env.XAI_BASE || "https://api.x.ai/v1").replace(/\/+$/, "") + "/chat/completions", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(90000) });
    const j = await r.json().catch(() => null); if (!r.ok || !j) throw new Error("Grok : " + String((j && j.error && (j.error.message || j.error)) || r.status).slice(0, 160));
    const tc = (((j.choices || [])[0] || {}).message || {}).tool_calls || []; const a = tc[0] && JSON.parse(tc[0].function.arguments || "{}"); if (!a || a.score == null) throw new Error("Bulletin illisible");
    const cl = x => Math.max(0, Math.min(10, Math.round(+x * 10) / 10));
    return { score: cl(a.score), verdict: String(a.verdict || "").slice(0, 60), resume: String(a.resume || "").slice(0, 220),
      criteres: (a.criteres || []).slice(0, 5).map(c => ({ nom: String(c.nom), note: cl(c.note), commentaire: String(c.commentaire || "").slice(0, 220) })),
      conversations: (a.conversations || []).slice(0, 4).map(c => ({ fan: String(c.fan || "").slice(0, 40), etiquette: String(c.etiquette || "").slice(0, 30).toUpperCase(), citation: String(c.citation || "").slice(0, 90), raison: String(c.raison || "").slice(0, 200), bien: !!c.bien })) };
  }
  async function runBulletin() {
    if (BX.run) return { busy: true }; BX.run = true; BX.errs = []; const day = dayOf(Date.now()), done = [];
    try { for (const cr of mapped().filter(c => c.model_id)) {
        try { const S = await sampleOf(cr.id, 12), M = metricsOf(S);
          const g = S.length ? await gradeOf(cr.model || cr.label, S, M) : { score: null, verdict: "Pas d'activité", resume: "Aucune conversation dans les dernières 24 h.", criteres: [], conversations: [] };
          db.prepare("INSERT INTO agency_reports (day, creator_id, model_id, data, at) VALUES (?,?,?,?,?) ON CONFLICT(day, creator_id) DO UPDATE SET data = excluded.data, at = excluded.at, model_id = excluded.model_id")
            .run(day, cr.id, cr.model_id, JSON.stringify({ ...g, metrics: M, model: cr.model || cr.label }), Date.now()); done.push(cr.model || cr.label);
        } catch (e) { console.error("bulletin agence", cr.label, e.message); BX.errs.push(`${cr.model || cr.label} : ${String(e.message).slice(0, 160)}`); } } }
    finally { BX.run = false; BX.last = Date.now(); }
    return { ok: true, done };
  }
  const founderOnly = (req, res, next) => ((req.realUser || req.user).rk === "founder" ? next() : res.status(403).json({ error: "Réservé au fondateur" }));
  app.get("/api/admin/agence/bulletin", auth, admin, (req, res) => {
    const rows = db.prepare("SELECT day, creator_id, model_id, data, at FROM agency_reports WHERE day >= ? ORDER BY day").all(dayOf(Date.now() - 8 * 864e5));
    res.json({ running: BX.run, errors: BX.errs, creators: mapped().filter(c => c.model_id).length, items: rows.map(r => ({ day: r.day, creator: r.creator_id, model_id: r.model_id, at: r.at, ...JSON.parse(r.data || "{}") })) });
  });
  app.post("/api/admin/agence/bulletin/run", auth, admin, founderOnly, (req, res) => { if (BX.run) return res.json({ busy: true }); runBulletin().catch(() => {}); res.json({ started: true }); });
  // tous les jours vers 7 h (heure de Paris), une seule fois par jour
  setInterval(() => { const t = new Date(), h = +t.toLocaleTimeString("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit" }).slice(0, 2);
    if (h !== 7 || BX.run) return; if (db.prepare("SELECT 1 FROM agency_reports WHERE day = ?").get(dayOf(Date.now()))) return; runBulletin().catch(() => {}); }, 10 * 60e3).unref();
  // chiffres du haut de la messagerie : chatting du jour (Twizz) et dernier bulletin de l'agence
  // surveillance du fondateur : les conversations du fil « Général » (2 pages au plus, gardées 1 min)
  app.locals.watchCreators = () => mapped();
  app.locals.watchConvs = async cid => { const P = p => `/conversations/user/${enc(cid)}?page=${p}&type=GENERAL&creatorId=${enc(cid)}`, out = [];
    for (let p = 1; p <= 2; p++) { const L = arr(await GD(P(p), 60e3)); out.push(...L.map(c => conv(c, cid))); if (L.length < 10) break; await new Promise(r => setTimeout(r, 400)); } return out; };
  app.get("/api/twizz/inbox/:cid/stats", auth, inbox, (req, res) => {
    const cid = req.params.cid, d0 = Date.parse(dayOf(Date.now() - 3600e3) + "T00:00:00") - (new Date().getTimezoneOffset() === 0 ? 3600e3 : 0) + 3600e3;   // journée de 1 h à 1 h
    let today = { net: 0, n: 0 }; try { const r = db.prepare("SELECT COALESCE(SUM(net),0) net, COUNT(*) n FROM twizz_tx WHERE creator_id = ? AND refund = 0 AND net > 0 AND type LIKE '%private%' AND at >= ?").get(cid, d0); today = { net: Math.round(r.net * 100) / 100, n: r.n }; } catch (e) {}
    const b = db.prepare("SELECT day, data FROM agency_reports WHERE creator_id = ? ORDER BY day DESC LIMIT 1").get(cid); let rep = null; try { if (b) { const x = JSON.parse(b.data); rep = { day: b.day, score: x.score, delayMin: x.metrics && x.metrics.delayMin }; } } catch (e) {}
    res.json({ today, report: rep });
  });
  app.get("/api/twizz/inbox/:cid/conversations", auth, inbox, wrap(async req => {
    const cid = creatorOk(req.params.cid), type = ["GENERAL", "TO_DELIVER"].includes(req.query.type) ? req.query.type : "GENERAL", page = Math.max(1, +req.query.page || 1);
    const q = String(req.query.q || "").trim().slice(0, 60);
    let aiStopped = false; try { aiStopped = !!(app.locals.aiHuman && app.locals.aiHuman(cid, req.user)); } catch (e) {}   // un chatter reprend : l'IA de secours s'arrête
    const fresh = req.query.fresh === "1"; if (fresh) drop(`/conversations/user/${enc(cid)}?page=${page}&type=${type}`);
    const P = p => `/conversations/user/${enc(cid)}?page=${p}&type=${type}&creatorId=${enc(cid)}`;
    const found = q ? await searchConvs(cid, q) : null;   // recherche : Twizz, sinon les conversations déjà vues par le site
    let j = q ? null : await G(P(page), 20e3), d = j && j.data, raw = q ? [] : arr(j), outPage = page;
    // deep : pages suivantes du fil « Général » tant qu'elles sont remplies de fans qui attendent (6 pages au plus, gardées 45 s)
    if (req.query.deep === "1" && !q && type === "GENERAL") { raw = []; let L = arr(j);
      const waiting = A => A.filter(c => conv(c, cid).last.fromFan).length;
      while (outPage < 6 && (!d || !d.totalPages || d.totalPages > outPage) && L.length && waiting(L) >= Math.max(2, Math.ceil(L.length / 3))) {
        outPage++; await new Promise(r => setTimeout(r, 350)); const jj = await GD(P(outPage), 45e3); d = jj && jj.data; L = arr(jj); raw.push(...L); } }
    let items = decorate(cid, applySeen(cid, found || raw.map(c => conv(c, cid))), req), hidden = 0; const all = items.slice(); const tri = !q && (type === "GENERAL" || (req.acc && req.acc.sup)) ? triOf(cid, req) : null;
    if (tri) { const n0 = items.length; items = items.filter(c => !c.fan.id || tri(c.fan.id, c.id)); hidden = n0 - items.length;
      // la liste visible est courte : les pages suivantes sont lues tout de suite (3 de plus au maximum, gardées 45 s)
      for (let k = 0; k < 3 && items.length < 10 && raw.length && (!d || !d.totalPages || d.totalPages > outPage); k++) { outPage++; await new Promise(r => setTimeout(r, 350)); const jj = await GD(P(outPage), 45e3); d = jj && jj.data; const L = arr(jj); if (!L.length) break;
        const more = decorate(cid, applySeen(cid, L.map(c => conv(c, cid))), req), vis = more.filter(c => !c.fan.id || tri(c.fan.id, c.id)); hidden += more.length - vis.length; raw = L; items.push(...vis.filter(x => !items.some(y => y.id === x.id))); } }
    try { releaseCheck(cid, all); } catch (e) { console.error("attribution", e.message); }
    // chatters : seulement ce qu'ils ont le droit de voir ; leurs fans attribués sont ajoutés même s'ils ne sont pas sur les premières pages
    if (req.acc && !req.acc.founder && !req.acc.manager) { const see = seeOf(cid, req); items = items.filter(c => !c.fan.id || see(c.fan.id, c.id));
      if (!q && page === 1 && type === "GENERAL") items = fillMine(cid, req, items); }
    if (req.acc && (req.acc.manager || req.acc.founder)) supMark(cid, items);
    return { tri: tri && !(req.acc && req.acc.sup) ? { hidden } : undefined, triAvail: req.acc && req.acc.sup ? false : triAvail(cid, req), items, page: outPage, more: !!(d && (d.totalPages ? outPage < d.totalPages : raw.length >= 10)), aiStopped, sample: req.query.debug ? arr(j)[0] : undefined };
  }));
  app.get("/api/twizz/inbox/:cid/messages/:conv", auth, inbox, wrap(async req => {
    const cid = creatorOk(req.params.cid), page = Math.max(1, +req.query.page || 1), fanId = str(req.query.fan);
    const path = `/messages/find-all-messages?conversationId=${enc(req.params.conv)}&creatorId=${enc(cid)}&page=${page}`;
    if (req.query.fresh === "1") drop(path);
    const j = await G(path, 15e3);
    const d = (j && j.data) || {}, L = (d.data || []).map(m => msg(m, fanId)).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    const by = authors(L.filter(m => !m.fromFan).map(m => m.id)); L.forEach(m => { if (!m.fromFan) m.by = by[m.id] || null; });
    byText(str(req.params.conv), L);
    const PS = L.filter(m => m.promo && !m.promo.kind); if (PS.length) { const q = db.prepare("SELECT promo FROM twizz_sent WHERE msg_id = ? AND promo IS NOT NULL");
      PS.forEach(m => { const r = q.get(m.id); try { const x = r && JSON.parse(r.promo); if (x) Object.assign(m.promo, { kind: x.type === "pct" ? "pct" : "eur", value: +x.value || null }); } catch (e) {} }); }
    if (fanId) try { keepMedia(cid, str(req.params.conv), L); setDepth(str(req.params.conv), page, d.totalPages || 1); } catch (e) {}
    if (page >= (d.totalPages || 1)) try { firstSeen(cid, fanId, L); } catch (e) {}
    // messages supprimés par l'équipe : un manager ou le fondateur les voit à leur place dans le fil, avec qui les a supprimés
    if (page === 1 && mgrView(req)) try { db.prepare("SELECT d.*, u.username FROM twizz_deleted d LEFT JOIN users u ON u.id = d.user_id WHERE d.conv_id = ? ORDER BY d.sent_at").all(str(req.params.conv)).forEach(x => {
        if (L.some(m => m.id === x.msg_id)) return; L.push({ id: "del:" + x.id, fromFan: false, type: x.type || "TEXT", text: x.text || "", status: "", at: new Date(x.sent_at || x.at).toISOString(), read: false, price: x.price, promo: null, mediaPushId: "", medias: J(x.medias, []), deleted: { by: x.username || "?", at: x.at } }); });
      L.sort((a, b) => Date.parse(a.at) - Date.parse(b.at)); } catch (e) {}
    return { items: L, page, totalPages: d.totalPages || 1, note: d.creatorFanNote || null, sample: req.query.debug ? (d.data || [])[0] : undefined };
  }));
  app.get("/api/twizz/inbox/:cid/fan/:fan", auth, inbox, wrap(async req => {
    const cid = creatorOk(req.params.cid), fan = enc(req.params.fan);
    const [stats, tags, recent] = await Promise.all([G(`/business/get-fan-purchase-stats/${fan}?creatorId=${enc(cid)}`, 120e3).catch(e => ({ error: e.message })),
      G(`/creator-fan-tags/${fan}?creatorId=${enc(cid)}`, 120e3).catch(() => null), G(`/creator-fan-tags/recent-purchase?fanId=${fan}&creatorId=${enc(cid)}`, 120e3).catch(() => null)]);
    // on garde les chiffres et textes courts, quelle que soit la forme exacte de la réponse
    const flat = {}; const walk = (o, pre) => { if (!o || typeof o !== "object") return; for (const [k, v] of Object.entries(o)) { if (["_id", "__v", "fanId", "creatorId"].includes(k)) continue;
      if (typeof v === "number" || typeof v === "boolean" || (typeof v === "string" && v.length < 40)) flat[pre + k] = v; else if (v && typeof v === "object" && !Array.isArray(v) && pre.split(".").length < 3) walk(v, pre + k + "."); } };
    walk(stats && (stats.data ?? stats), "");
    const sk = Object.keys(flat).find(k => /totalSpent|spent/i.test(k)); if (sk && isFinite(+flat[sk])) try { fact(cid, str(req.params.fan), { spend: +flat[sk] }); } catch (e) {}
    // derniers achats : on garde montant, type et date, quel que soit le nom exact des champs
    const rec = arr(recent).slice(0, 8).map(x => ({ amount: +(x.netPrice ?? x.amount ?? x.price ?? x.total ?? 0) || 0, type: str(x.type || x.category || x.kind || ""), at: x.createdAt || x.date || x.purchasedAt || null })).filter(x => x.amount > 0);
    return { stats: flat, error: stats && stats.error, tags: arr(tags).map(t => ({ name: str(t.name || t.label || t.tag || t), color: str(t.color || "") })).filter(t => t.name), recent: rec };
  }));
  // coffre de la créatrice (albums « quick-files » de Twizz)
  app.get("/api/twizz/inbox/:cid/vault", auth, mgrOrInbox, wrap(async req => {
    const cid = creatorOk(req.params.cid), j = await G(`/quick-files/albums?creatorId=${enc(cid)}`, 300e3);
    // type d'album comme dans l'appli Twizz : « media » (photos et vidéos) ou « audio » (vocaux)
    return { albums: arr(j).map(a => ({ id: str(a._id || a.id), name: str(a.name || a.title || "Album"), type: str(a.type) === "audio" || (!a.type && /vocal|audio|voix/i.test(str(a.name))) ? "audio" : "media", count: +(a.filesCount ?? a.count ?? (a.files || []).length ?? 0) || 0,
      cover: file((a.files || [])[0] || a.cover || {}).thumb })), sample: req.query.debug ? arr(j)[0] : undefined };
  }));
  app.get("/api/twizz/inbox/:cid/vault/:album", auth, mgrOrInbox, wrap(async req => {
    const cid = creatorOk(req.params.cid), j = await G(`/quick-files/album/${enc(req.params.album)}?creatorId=${enc(cid)}`, 300e3);
    const d = j && (j.data ?? j), L = Array.isArray(d) ? d : (d && (d.files || d.quickFiles || d.items)) || [];
    return { files: L.map(file).filter(f => f.id), sample: req.query.debug ? L[0] : undefined };
  }));

  /* ---------- profils Twizz (fondateur) : les collections d'une créatrice, en lecture ---------- */
  const collOf = x => { const F = (x.files || x.medias || x.media || x.quickFiles || []).map(file), th = x.thumbnail || x.cover || (x.files || []).find(f => f && f.isThumbnail) || (x.files || [])[0] || {};
    const n = v => (v == null || v === "" || !isFinite(+v) ? null : +v), vids = F.filter(f => f.kind === "video").length, auds = F.filter(f => f.kind === "audio").length;
    return { id: str(x._id || x.id), title: str(x.title || x.name || "Sans titre"), price: n(x.price ?? x.amount ?? x.resultPrice), hidden: !!(x.isHidden ?? x.hidden ?? x.isHide ?? x.hide), order: n(x.order ?? x.position),
      photos: n(x.imagesCount ?? x.photosCount) ?? (F.length ? F.length - vids - auds : n(x.filesCount ?? x.mediaCount)), videos: n(x.videosCount) ?? (F.length ? vids : null),
      cover: typeof th === "string" ? okUrl(th) : file(th).thumb, sales: n(x.purchaseCount ?? x.purchasesCount ?? x.salesCount ?? x.buyersCount ?? x.nbPurchases ?? x.sold ?? (Array.isArray(x.buyers) ? x.buyers.length : null)),
      net: n(x.totalNet ?? x.netRevenue ?? x.revenue ?? x.earnings ?? x.totalEarned), at: x.createdAt || x.date || null, keys: Object.keys(x) }; };
  app.get("/api/twizz/profile", auth, founderOnly, wrap(async () => ({ creators: mapped().map(c => ({ id: c.id, name: c.model || c.label })) })));
  app.get("/api/twizz/profile/:cid/collections", auth, founderOnly, wrap(async req => {
    const cid = creatorOk(req.params.cid), ttl = req.query.fresh ? 0 : 120e3, tries = [p => `/collections/creators?page=${p}&creatorId=${enc(cid)}`, p => `/collections?page=${p}&creatorId=${enc(cid)}`];
    let used = null, all = [], err = null, raw = null;
    for (const P of tries) { try { const out = []; for (let p = 1; p <= 10; p++) { const j = await G(P(p), ttl); if (p === 1) raw = j; const L = arr(j); out.push(...L); if (L.length < 5) break; } used = P(1).replace(enc(cid), "…"); all = out; break; } catch (e) { err = e.message; } }
    if (!used) throw Object.assign(new Error("Twizz ne donne pas les collections : " + (err || "erreur")), { twizz: true });
    const seen = new Set(), items = all.map(collOf).filter(c => c.id && !seen.has(c.id) && seen.add(c.id));
    const from = Date.now() - 30 * 864e5, t = db.prepare("SELECT COUNT(*) n, COALESCE(SUM(net), 0) net FROM twizz_tx WHERE creator_id = ? AND at >= ? AND COALESCE(refund, 0) = 0 AND LOWER(type) LIKE '%collection%'").get(cid, from);
    return { items, month: { sales: t.n, net: Math.round(t.net * 100) / 100 }, readAt: Date.now(), debug: req.query.debug ? { used, first: all[0] || null, shape: raw && typeof raw === "object" ? Object.keys(raw.data ?? raw).slice(0, 30) : typeof raw } : undefined };
  }));

  // téléchargement d'un média du coffre (fondateur) : le fichier d'origine, ou la vidéo en flux remise en MP4
  app.get("/api/twizz/inbox/:cid/vault/:album/:fid/download", auth, async (req, res) => {
    if (req.user.rk !== "founder" || req.viewAs) return res.status(403).json({ error: "Réservé au fondateur" });
    try {
      const cid = creatorOk(req.params.cid), j = await G(`/quick-files/album/${enc(req.params.album)}?creatorId=${enc(cid)}`, 300e3);
      const d = j && (j.data ?? j), L = Array.isArray(d) ? d : (d && (d.files || d.quickFiles || d.items)) || [], raw = L.find(x => str(x._id || x.id || x.fileId) === req.params.fid);
      if (!raw) return res.status(404).json({ error: "Média introuvable dans cet album" });
      const f = file(raw), cand = [raw.originalUrl, raw.downloadUrl, raw.sourceUrl, raw.mp4Url, f.url, raw.absolutePath].map(str).filter(u => /^https:\/\//i.test(u));
      const url = cand.find(u => !/\.m3u8(\?|$)/i.test(u)) || cand[0]; if (!url) return res.status(400).json({ error: "Twizz ne donne pas d'adresse pour ce fichier" });
      const host = new URL(url).hostname; if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|\[)/i.test(host) || !host.includes(".")) return res.status(400).json({ error: "Adresse refusée" });
      const base = (f.name || `${f.kind === "video" ? "video" : "photo"}-${f.id}`).replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[^\w .-]+/g, "_").slice(0, 80) || "media";
      const hd = { Referer: "https://www.twizz.com/", Origin: "https://www.twizz.com", "User-Agent": "Mozilla/5.0" };
      if (/\.m3u8(\?|$)/i.test(url)) {   // vidéo en flux : ffmpeg la recolle en un seul MP4
        const { spawn } = require("child_process"), ff = spawn("ffmpeg", ["-loglevel", "error", "-headers", `Referer: ${hd.Referer}\r\nOrigin: ${hd.Origin}\r\n`, "-i", url, "-c", "copy", "-bsf:a", "aac_adtstoasc", "-movflags", "frag_keyframe+empty_moov", "-f", "mp4", "pipe:1"]);
        let sent = false; ff.on("error", () => { if (!sent) res.status(500).json({ error: "Conversion indisponible sur le serveur" }); });
        ff.stdout.once("data", () => { sent = true; }); res.setHeader("Content-Type", "video/mp4"); res.setHeader("Content-Disposition", `attachment; filename="${base}.mp4"`);
        ff.stdout.pipe(res); req.on("close", () => ff.kill("SIGKILL")); return; }
      const r = await fetch(url, { headers: hd, signal: AbortSignal.timeout(600e3) }); if (!r.ok || !r.body) return res.status(502).json({ error: `Twizz a refusé le fichier (code ${r.status})` });
      const ct = str(r.headers.get("content-type")) || (f.kind === "video" ? "video/mp4" : "image/jpeg"), ext = (url.split("?")[0].match(/\.([a-z0-9]{2,5})$/i) || [])[1] || (ct.includes("mp4") ? "mp4" : ct.includes("quicktime") ? "mov" : ct.includes("png") ? "png" : ct.includes("webp") ? "webp" : f.kind === "video" ? "mp4" : "jpg");
      res.setHeader("Content-Type", ct); const len = r.headers.get("content-length"); if (len) res.setHeader("Content-Length", len);
      res.setHeader("Content-Disposition", `attachment; filename="${base}.${ext.toLowerCase()}"`);
      require("stream").Readable.fromWeb(r.body).on("error", () => res.destroy()).pipe(res);
    } catch (e) { if (!res.headersSent) res.status(400).json({ error: e.message || "Erreur" }); }
  });

  // historique d'un fan : médias envoyés (achetés ou pas), qui les a envoyés, l'équipe sur ce fan, la note d'équipe
  // chaque média vu dans une page de la conversation est gardé sur le site : il ne disparaît plus quand la conversation avance
  db.exec("CREATE TABLE IF NOT EXISTS twizz_media_hist (msg_id TEXT PRIMARY KEY, creator_id TEXT, conv_id TEXT, at TEXT, price REAL, status TEXT, n INTEGER, videos INTEGER, thumbs TEXT, keys TEXT)");
  db.exec("CREATE INDEX IF NOT EXISTS twizz_media_hist_conv ON twizz_media_hist (conv_id)");
  db.exec("CREATE TABLE IF NOT EXISTS twizz_hist_depth (conv_id TEXT PRIMARY KEY, pages INTEGER, total INTEGER, at INTEGER)");
  const keepMedia = (cid, conv, L) => { const st = db.prepare("INSERT INTO twizz_media_hist (msg_id, creator_id, conv_id, at, price, status, n, videos, thumbs, keys) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(msg_id) DO UPDATE SET status = excluded.status, price = excluded.price, n = excluded.n, videos = excluded.videos, thumbs = excluded.thumbs, keys = excluded.keys");
    L.filter(m => m.id && !m.fromFan && m.type === "FILE" && m.medias.length).forEach(m => st.run(m.id, cid, conv, m.at || null, m.price == null ? null : +m.price, m.status, m.medias.length, m.medias.filter(x => x.video).length,
      JSON.stringify(m.medias.slice(0, 3).map(x => x.thumb)), JSON.stringify([...new Set(m.medias.flatMap(x => x.keys))]))); };
  const depthOf = conv => db.prepare("SELECT pages, total FROM twizz_hist_depth WHERE conv_id = ?").get(conv) || null;
  const setDepth = (conv, pages, total) => db.prepare("INSERT INTO twizz_hist_depth (conv_id, pages, total, at) VALUES (?,?,?,?) ON CONFLICT(conv_id) DO UPDATE SET pages = MAX(pages, excluded.pages), total = excluded.total, at = excluded.at").run(conv, pages, total, Date.now());
  const pagePath = (cid, conv, p) => `/messages/find-all-messages?conversationId=${enc(conv)}&creatorId=${enc(cid)}&page=${p}`;
  // pages plus anciennes : lues tranquillement, une fois par conversation (puis sur demande « plus ancien »)
  const FILLING = new Set();
  async function readOld(cid, conv, fan, from, to) { let total = to;
    for (let p = from; p <= to && p <= total; p++) { const j = await GS(pagePath(cid, conv, p), 600e3); const d = (j && j.data) || {}; total = d.totalPages || 1;
      keepMedia(cid, conv, (d.data || []).map(m => msg(m, fan))); setDepth(conv, Math.min(p, total), total); } }
  app.get("/api/twizz/inbox/:cid/history/:conv", auth, inbox, wrap(async req => {
    const cid = creatorOk(req.params.cid), conv = str(req.params.conv), fan = str(req.query.fan);
    if (req.query.fresh === "1") drop(conv);
    const all = []; let pages = 1, twNote = null;
    for (let p = 1; p <= Math.min(pages, 3); p++) {
      const j = await G(pagePath(cid, conv, p), p === 1 ? 15e3 : 120e3);
      const d = (j && j.data) || {}; pages = d.totalPages || 1; if (p === 1) twNote = d.creatorFanNote || null;
      (d.data || []).forEach(m => all.push(msg(m, fan)));
    }
    if (fan) keepMedia(cid, conv, all);
    let dep = depthOf(conv); setDepth(conv, Math.min(3, pages), pages); dep = depthOf(conv);
    // « plus ancien » : 5 pages de plus ; la toute première fois : jusqu'à 10 pages, en tâche de fond
    if (fan && req.query.more === "1" && dep.pages < pages && !FILLING.has(conv)) { FILLING.add(conv); try { await readOld(cid, conv, fan, dep.pages + 1, Math.min(dep.pages + 5, 60)); } finally { FILLING.delete(conv); } dep = depthOf(conv); }
    else if (fan && dep.pages < Math.min(10, pages) && !FILLING.has(conv) && !db.prepare("SELECT 1 FROM twizz_media_hist WHERE conv_id = ? AND at < ? LIMIT 1").get(conv, all.reduce((m, x) => x.at && x.at < m ? x.at : m, "9"))) {
      FILLING.add(conv); readOld(cid, conv, fan, dep.pages + 1, 10).catch(() => {}).finally(() => FILLING.delete(conv)); }
    const rows = db.prepare("SELECT * FROM twizz_media_hist WHERE conv_id = ? ORDER BY at DESC").all(conv);
    const media = rows.map(r => ({ id: r.msg_id, at: r.at, price: r.price, status: r.status, n: r.n, videos: r.videos, thumbs: JSON.parse(r.thumbs || "[]"), keys: JSON.parse(r.keys || "[]") }));
    const by = authors(media.map(m => m.id));
    const items = media.map(m => ({ ...m, bought: m.status === "accepted" && m.price > 0, by: by[m.id] || null }));
    // fichiers envoyés depuis le site (même au-delà des 3 pages lues)
    const site = db.prepare("SELECT files FROM twizz_sent WHERE conv_id = ? AND files IS NOT NULL").all(conv).flatMap(r => { try { return JSON.parse(r.files) || []; } catch (e) { return []; } }).map(str);
    const team = {}; db.prepare("SELECT u.username name, COUNT(*) n FROM twizz_sent s JOIN users u ON u.id = s.user_id WHERE s.conv_id = ? GROUP BY s.user_id").all(conv).forEach(r => team[r.name] = { name: r.name, msgs: r.n, sold: 0, amount: 0 });
    items.forEach(i => { if (i.by && i.bought) { const t = team[i.by] || (team[i.by] = { name: i.by, msgs: 0, sold: 0, amount: 0 }); t.sold++; t.amount += +i.price || 0; } });
    const note = db.prepare("SELECT n.text, n.at, u.username by FROM twizz_fan_notes n LEFT JOIN users u ON u.id = n.user_id WHERE n.creator_id = ? AND n.fan_id = ?").get(cid, fan) || null;
    const paid = items.filter(i => i.bought); try { fact(cid, fan, { buys: paid.length, vids: paid.filter(i => i.videos).length }); } catch (e) {}
    if (pages <= 3) try { firstSeen(cid, fan, all); } catch (e) {}
    const tw = twNote && (twNote.note || twNote.text || twNote.content || (typeof twNote === "string" ? twNote : "")) || "";
    return { items, siteFiles: site, team: Object.values(team).sort((a, b) => b.amount - a.amount || b.msgs - a.msgs), note, twizzNote: str(tw), partial: dep.pages < pages, filling: FILLING.has(conv) };
  }));
  // note d'équipe sur un fan : enregistrée sur le site seulement (rien n'est écrit chez Twizz)
  app.post("/api/twizz/inbox/:cid/note/:fan", auth, inbox, wrap(async req => {
    const cid = creatorOk(req.params.cid), fan = str(req.params.fan), text = String(req.body?.text || "").trim().slice(0, 1000), at = Date.now();
    if (!fan) throw bad("Fan inconnu");
    db.prepare("INSERT INTO twizz_fan_notes (creator_id, fan_id, text, user_id, at) VALUES (?,?,?,?,?) ON CONFLICT(creator_id, fan_id) DO UPDATE SET text = excluded.text, user_id = excluded.user_id, at = excluded.at").run(cid, fan, text, req.user.id, at);
    return { ok: true, note: { text, at, by: req.user.username } };
  }));
  // total dépensé d'un fan (pour classer la file « À traiter »), gardé 10 min
  app.get("/api/twizz/inbox/:cid/spend/:fan", auth, inbox, wrap(async req => {
    const cid = creatorOk(req.params.cid), j = await G(`/business/get-fan-purchase-stats/${enc(req.params.fan)}?creatorId=${enc(cid)}`, 600e3), d = (j && (j.data ?? j)) || {};
    const k = Object.keys(d).find(k => /totalSpent|spent/i.test(k)), total = k ? +d[k] || 0 : null;
    if (total != null) try { fact(cid, str(req.params.fan), { spend: total }); } catch (e) {}
    return { total };
  }));

  /* ---------- fiche du fan : infos perso, résumé de l'IA, étape ---------- */
  const PFIELDS = ["anniv", "ville", "metier", "gouts"];
  const cardOf = (cid, fan) => {
    const profile = {}; db.prepare("SELECT p.field, p.value, p.source, p.at, u.username by FROM twizz_fan_profile p LEFT JOIN users u ON u.id = p.user_id WHERE p.creator_id = ? AND p.fan_id = ?").all(cid, fan)
      .forEach(r => profile[r.field] = { value: r.value, source: r.source, at: r.at, by: r.by || null });
    const b = db.prepare("SELECT data, at FROM twizz_fan_brief WHERE creator_id = ? AND fan_id = ?").get(cid, fan);
    let brief = null; if (b) try { brief = { ...JSON.parse(b.data), at: b.at }; } catch (e) {}
    const st = db.prepare("SELECT s.stage, s.at, u.username by FROM twizz_fan_stage s LEFT JOIN users u ON u.id = s.user_id WHERE s.creator_id = ? AND s.fan_id = ?").get(cid, fan);
    return { profile, brief, stage: st ? { stage: st.stage, at: st.at, by: st.by || null } : null };
  };
  app.get("/api/twizz/inbox/:cid/card/:fan", auth, inbox, wrap(async req => cardOf(creatorOk(req.params.cid), str(req.params.fan))));
  app.post("/api/twizz/inbox/:cid/profile/:fan", auth, inbox, wrap(async req => {
    const cid = creatorOk(req.params.cid), fan = str(req.params.fan), f = str(req.body?.field), v = String(req.body?.value || "").trim().slice(0, 120);
    if (!fan || !PFIELDS.includes(f)) throw bad("Champ inconnu");
    if (!v) db.prepare("DELETE FROM twizz_fan_profile WHERE creator_id = ? AND fan_id = ? AND field = ?").run(cid, fan, f);
    else db.prepare("INSERT INTO twizz_fan_profile (creator_id, fan_id, field, value, source, user_id, at) VALUES (?,?,?,?,'equipe',?,?) ON CONFLICT(creator_id, fan_id, field) DO UPDATE SET value = excluded.value, source = 'equipe', user_id = excluded.user_id, at = excluded.at").run(cid, fan, f, v, req.user.id, Date.now());
    return cardOf(cid, fan);
  }));
  app.post("/api/twizz/inbox/:cid/stage/:fan", auth, inbox, wrap(async req => {
    const cid = creatorOk(req.params.cid), fan = str(req.params.fan), v = req.body?.stage; if (!fan) throw bad("Fan inconnu");
    if (v === null || v === undefined || v === "") db.prepare("DELETE FROM twizz_fan_stage WHERE creator_id = ? AND fan_id = ?").run(cid, fan);
    else { const n = Math.round(+v); if (!(n >= 0 && n <= 3)) throw bad("Étape inconnue");
      db.prepare("INSERT INTO twizz_fan_stage (creator_id, fan_id, stage, user_id, at) VALUES (?,?,?,?,?) ON CONFLICT(creator_id, fan_id) DO UPDATE SET stage = excluded.stage, user_id = excluded.user_id, at = excluded.at").run(cid, fan, n, req.user.id, Date.now()); }
    return cardOf(cid, fan);
  }));
  // « En bref » : l'IA lit la conversation (page 1, déjà en cache) et résume le fan ; gardé 12 h, « Relire » le refait
  app.post("/api/twizz/inbox/:cid/brief/:conv", auth, inbox, wrap(async req => {
    if (!ai || !ai.fanBrief) throw bad("Assistant IA indisponible");
    const cid = creatorOk(req.params.cid), conv = str(req.params.conv), fan = str(req.body?.fan); if (!fan) throw bad("Fan inconnu");
    const old = cardOf(cid, fan); if (old.brief && !req.body?.again && Date.now() - old.brief.at < 12 * 3600e3) return old;
    const k = req.user.id + ":brief:" + conv; if (Date.now() - (aiLast.get(k) || 0) < 4000) throw bad("Doucement : attends quelques secondes"); aiLast.set(k, Date.now());
    const j = await G(`/messages/find-all-messages?conversationId=${enc(conv)}&creatorId=${enc(cid)}&page=1`, 15e3);
    const L = ((j && j.data && j.data.data) || []).map(m => msg(m, fan)).sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(-40);
    const line = m => m.type === "FILE" && !m.fromFan ? `[CRÉATRICE ENVOIE ${m.medias.length > 1 ? m.medias.length + " MÉDIAS" : "UN MÉDIA"}${m.price > 0 ? ` À ${m.price} € — ${m.status === "accepted" ? "acheté" : "pas encore acheté"}` : " GRATUIT"}]${m.text ? " " + m.text : ""}`
      : `[${m.fromFan ? "FAN" : "CRÉATRICE"} · ${new Date(m.at).toLocaleString("fr-FR", { weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" })}] ${m.text || (m.medias.length ? "(média)" : "")}`;
    const cr = db.prepare("SELECT label FROM twizz_creators WHERE twizz_id = ?").get(cid) || {}, note = db.prepare("SELECT text FROM twizz_fan_notes WHERE creator_id = ? AND fan_id = ?").get(cid, fan);
    const f = db.prepare("SELECT spend FROM twizz_fan_facts WHERE creator_id = ? AND fan_id = ?").get(cid, fan);
    const r = await ai.fanBrief({ creator: cr.label || "la créatrice", fan: str(req.body?.name) || "le fan", spend: f && f.spend != null ? f.spend : null, note: note ? note.text : "",
      known: Object.fromEntries(Object.entries(old.profile).map(([k, v]) => [k, v.value])), transcript: L.map(line).join("\n") }, { user: req.user.id });
    const now = Date.now();
    db.prepare("INSERT INTO twizz_fan_brief (creator_id, fan_id, conv_id, data, user_id, at) VALUES (?,?,?,?,?,?) ON CONFLICT(creator_id, fan_id) DO UPDATE SET conv_id = excluded.conv_id, data = excluded.data, user_id = excluded.user_id, at = excluded.at")
      .run(cid, fan, conv, JSON.stringify({ prenom: r.prenom, brief: r.brief, etat: r.etat, action: r.action, difficulte: r.difficulte, n: L.length }), req.user.id, now);
    // ce que l'IA a repéré remplit seulement les cases vides (l'équipe garde la main)
    for (const fld of PFIELDS) { const v = String((r.profil || {})[fld] || "").trim().slice(0, 120); if (v && !old.profile[fld])
      db.prepare("INSERT OR IGNORE INTO twizz_fan_profile (creator_id, fan_id, field, value, source, user_id, at) VALUES (?,?,?,?,'ia',?,?)").run(cid, fan, fld, v, req.user.id, now); }
    return cardOf(cid, fan);
  }));

  /* ---------- tags des fans ---------- */
  const TAG_PAL = ["#5fd3a2", "#7db4ff", "#b49cff", "#ff8fb1", "#f0b54a", "#6fe0e0", "#ff8a8a", "#e8c27a"];
  const low = x => String(x || "").toLocaleLowerCase("fr");
  const tagOut = t => ({ id: t.id, name: t.name, color: t.color, rule: t.rule || null, thr: t.thr, active: !!t.active });
  const fanTags = (cid, fan) => ({
    tags: db.prepare("SELECT t.id, t.name, t.color, t.rule, t.thr, ft.auto, ft.at, u.username by FROM twizz_fan_tags ft JOIN twizz_tags t ON t.id = ft.tag_id LEFT JOIN users u ON u.id = ft.user_id WHERE ft.creator_id = ? AND ft.fan_id = ? AND (t.rule IS NULL OR t.active = 1) ORDER BY t.rule IS NULL, ft.at")
      .all(cid, fan).map(r => ({ id: r.id, name: r.name, color: r.color, rule: r.rule || null, thr: r.thr, auto: !!r.auto, at: r.at, by: r.by || null })),
    log: db.prepare("SELECT l.action, l.at, t.name, t.color, t.rule, t.thr, u.username by FROM twizz_tag_log l JOIN twizz_tags t ON t.id = l.tag_id LEFT JOIN users u ON u.id = l.user_id WHERE l.creator_id = ? AND l.fan_id = ? ORDER BY l.at DESC LIMIT 4")
      .all(cid, fan).map(r => ({ action: r.action, at: r.at, name: r.name, color: r.color, rule: r.rule || null, thr: r.thr, by: r.by || null }))
  });
  // pour la liste d'une créatrice : les tags, combien de fans chacun, et les tags de chaque fan (filtre de la liste)
  app.get("/api/twizz/inbox/:cid/tags", auth, inbox, wrap(async req => {
    const cid = creatorOk(req.params.cid), T = db.prepare("SELECT * FROM twizz_tags WHERE rule IS NULL OR active = 1 ORDER BY rule IS NULL, id").all(), ok = new Set(T.map(t => t.id)), map = {}, n = {};
    db.prepare("SELECT fan_id, tag_id FROM twizz_fan_tags WHERE creator_id = ?").all(cid).forEach(r => { if (!ok.has(r.tag_id)) return; (map[r.fan_id] || (map[r.fan_id] = [])).push(r.tag_id); n[r.tag_id] = (n[r.tag_id] || 0) + 1; });
    return { tags: T.map(t => ({ ...tagOut(t), n: n[t.id] || 0 })), map };
  }));
  app.get("/api/twizz/inbox/:cid/tags/:fan", auth, inbox, wrap(async req => fanTags(creatorOk(req.params.cid), str(req.params.fan))));
  // poser ou enlever un tag à la main (les tags des règles se posent et s'enlèvent tout seuls)
  app.post("/api/twizz/inbox/:cid/tags/:fan", auth, inbox, wrap(async req => {
    const cid = creatorOk(req.params.cid), fan = str(req.params.fan), b = req.body || {}, now = Date.now(); if (!fan) throw bad("Fan inconnu");
    if (b.remove) {
      const t = db.prepare("SELECT * FROM twizz_tags WHERE id = ?").get(+b.remove); if (!t) throw bad("Tag introuvable");
      if (t.rule) throw bad("Ce tag est posé par une règle du manager : il s'enlève tout seul quand la règle ne s'applique plus");
      if (db.prepare("DELETE FROM twizz_fan_tags WHERE creator_id = ? AND fan_id = ? AND tag_id = ?").run(cid, fan, t.id).changes)
        db.prepare("INSERT INTO twizz_tag_log (creator_id, fan_id, tag_id, action, user_id, at) VALUES (?,?,?,'-',?,?)").run(cid, fan, t.id, req.user.id, now);
      return fanTags(cid, fan);
    }
    let id = +b.add || 0;
    if (!id) { const name = String(b.name || "").trim().replace(/\s+/g, " ").slice(0, 30); if (!name) throw bad("Donne un nom au tag");
      const all = db.prepare("SELECT * FROM twizz_tags").all(), ex = all.find(t => low(t.name) === low(name));
      if (ex) id = ex.id;
      else { const color = /^#[0-9a-f]{6}$/i.test(str(b.color)) ? str(b.color) : TAG_PAL[all.length % TAG_PAL.length];
        id = Number(db.prepare("INSERT INTO twizz_tags (name, color, active, user_id, at) VALUES (?,?,1,?,?)").run(name, color, req.user.id, now).lastInsertRowid); } }
    const t = db.prepare("SELECT * FROM twizz_tags WHERE id = ?").get(id); if (!t) throw bad("Tag introuvable");
    if (t.rule) throw bad("Ce tag est posé tout seul par une règle du manager");
    if (db.prepare("INSERT OR IGNORE INTO twizz_fan_tags (creator_id, fan_id, tag_id, auto, user_id, at) VALUES (?,?,?,0,?,?)").run(cid, fan, id, req.user.id, now).changes)
      db.prepare("INSERT INTO twizz_tag_log (creator_id, fan_id, tag_id, action, user_id, at) VALUES (?,?,?,'+',?,?)").run(cid, fan, id, req.user.id, now);
    return { ...fanTags(cid, fan), added: id };
  }));
  // l'IA propose 2 tags d'après la conversation (une seule lecture de la page 1, gardée 15 min)
  const tagAi = new Map();
  app.post("/api/twizz/inbox/:cid/tag-ai/:conv", auth, inbox, wrap(async req => {
    if (!ai || !ai.tagSuggest) throw bad("Assistant IA indisponible");
    const cid = creatorOk(req.params.cid), conv = str(req.params.conv), fan = str(req.body?.fan), key = cid + ":" + conv, hit = tagAi.get(key);
    const cur = fanTags(cid, fan).tags.map(t => t.name), clean = r => ({ tags: r.tags.filter(x => !cur.some(c => low(c) === low(x.name))) });
    if (hit && Date.now() - hit.at < 15 * 60e3) return clean(hit.r);
    const k = req.user.id + ":tag:" + conv; if (Date.now() - (aiLast.get(k) || 0) < 4000) throw bad("Doucement : attends quelques secondes"); aiLast.set(k, Date.now());
    const j = await G(`/messages/find-all-messages?conversationId=${enc(conv)}&creatorId=${enc(cid)}&page=1`, 15e3);
    const L = ((j && j.data && j.data.data) || []).map(m => msg(m, fan)).sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(-40);
    const manual = db.prepare("SELECT * FROM twizz_tags WHERE rule IS NULL").all(), cr = db.prepare("SELECT label FROM twizz_creators WHERE twizz_id = ?").get(cid) || {};
    const out = await ai.tagSuggest({ creator: cr.label || "la créatrice", existing: manual.map(t => t.name), current: cur,
      transcript: L.map(m => `[${m.fromFan ? "FAN" : "CRÉATRICE"}] ${m.text || (m.medias.length ? "(média)" : "")}`).join("\n") }, { user: req.user.id });
    const r = { tags: out.tags.map(x => { const ex = manual.find(t => low(t.name) === low(x.name)); return { name: ex ? ex.name : x.name, why: x.why, id: ex ? ex.id : null, color: ex ? ex.color : null }; }) };
    tagAi.set(key, { at: Date.now(), r }); return clean(r);
  }));
  // page Tags du manager : règles automatiques, tags de l'équipe, ce que valent les fans de chaque tag
  const THR_MAX = { gp: 100000, vid: 99, nv: 365, in: 365 };
  const adminTags = () => {
    const T = db.prepare("SELECT * FROM twizz_tags ORDER BY rule IS NULL, id").all(), F = db.prepare("SELECT * FROM twizz_fan_facts").all(), now = Date.now(), cnt = {};
    db.prepare("SELECT ft.tag_id, COUNT(*) n, SUM(f.spend) s, SUM(CASE WHEN f.spend IS NOT NULL THEN 1 ELSE 0 END) k FROM twizz_fan_tags ft LEFT JOIN twizz_fan_facts f ON f.creator_id = ft.creator_id AND f.fan_id = ft.fan_id GROUP BY ft.tag_id").all().forEach(r => cnt[r.tag_id] = r);
    return { tags: T.map(t => { const c = cnt[t.id] || {}; return { ...tagOut(t), n: c.n || 0, spend: c.s || 0, spendKnown: c.k || 0, would: t.rule ? F.filter(f => known(t, f) && matches(t, f, now)).length : null }; }),
      facts: { fans: F.length, spend: F.filter(f => f.spend != null).length, buys: F.filter(f => f.buys != null).length, first: F.filter(f => f.first_at != null).length } };
  };
  app.get("/api/tags/admin", auth, mgr, (req, res) => res.json(adminTags()));
  app.post("/api/tags/admin", auth, mgr, wrap(async req => {
    const b = req.body || {}, name = String(b.name || "").trim().replace(/\s+/g, " ").slice(0, 30); if (!name) throw bad("Donne un nom au tag");
    const all = db.prepare("SELECT * FROM twizz_tags").all(); if (all.some(t => low(t.name) === low(name))) throw bad("Ce tag existe déjà");
    db.prepare("INSERT INTO twizz_tags (name, color, active, user_id, at) VALUES (?,?,1,?,?)").run(name, /^#[0-9a-f]{6}$/i.test(str(b.color)) ? str(b.color) : TAG_PAL[all.length % TAG_PAL.length], req.user.id, Date.now());
    return adminTags();
  }));
  app.post("/api/tags/admin/:id", auth, mgr, wrap(async req => {
    const t = db.prepare("SELECT * FROM twizz_tags WHERE id = ?").get(+req.params.id); if (!t) throw bad("Tag introuvable");
    const b = req.body || {}, name = b.name != null ? String(b.name).trim().replace(/\s+/g, " ").slice(0, 30) : t.name, color = /^#[0-9a-f]{6}$/i.test(str(b.color)) ? str(b.color) : t.color;
    if (!name) throw bad("Donne un nom au tag");
    if (low(name) !== low(t.name) && db.prepare("SELECT * FROM twizz_tags").all().some(x => x.id !== t.id && low(x.name) === low(name))) throw bad("Ce nom est déjà pris");
    let active = t.active, thr = t.thr;
    if (t.rule) { if (b.active != null) active = b.active ? 1 : 0; if (b.thr != null) { if (!isFinite(+b.thr) || +b.thr < 1 || +b.thr > THR_MAX[t.rule]) throw bad("Seuil invalide"); thr = Math.round(+b.thr * 100) / 100; } }
    db.prepare("UPDATE twizz_tags SET name = ?, color = ?, active = ?, thr = ? WHERE id = ?").run(name, color, active, thr, t.id);
    if (t.rule && (active !== t.active || thr !== t.thr)) applyAll();
    return adminTags();
  }));
  app.delete("/api/tags/admin/:id", auth, mgr, wrap(async req => {
    const t = db.prepare("SELECT * FROM twizz_tags WHERE id = ?").get(+req.params.id); if (!t) throw bad("Tag introuvable"); if (t.rule) throw bad("Un tag de règle se coupe, il ne se supprime pas");
    db.prepare("DELETE FROM twizz_fan_tags WHERE tag_id = ?").run(t.id); db.prepare("DELETE FROM twizz_tag_log WHERE tag_id = ?").run(t.id); db.prepare("DELETE FROM twizz_tags WHERE id = ?").run(t.id);
    return adminTags();
  }));

  /* ---------- scripts ---------- */
  // les managers et le fondateur gèrent la bibliothèque ; la messagerie (fondateur pour l'instant) s'en sert
  // un script = un déroulé d'étapes ; chaque étape : un message, des médias du coffre (payants ou non) et, si payant, une relance s'il n'achète pas
  const cleanMedia = M => (Array.isArray(M) ? M : []).slice(0, 20).map(f => ({ id: str(f && f.id), thumb: str(f && f.thumb).slice(0, 2000), url: str(f && f.url).slice(0, 2000), type: str(f && f.type).slice(0, 60),
    keys: (Array.isArray(f && f.keys) ? f.keys : []).map(str).filter(Boolean).slice(0, 8), album: str(f && f.album) })).filter(f => f.id);
  // pour l'IA : prix plancher (une seule baisse, jamais en dessous), rythme avant l'étape suivante, teasing juste avant le média, délai de la relance
  const cleanStep = x => { const media = cleanMedia(x && x.media), price = media.length && x.price != null && x.price !== "" && isFinite(+x.price) ? Math.max(0, Math.round(+x.price * 100) / 100) : null;
    const paid = media.length && price > 0, fl = paid && x.floor != null && x.floor !== "" && isFinite(parseFloat(String(x.floor).replace(",", "."))) ? Math.round(parseFloat(String(x.floor).replace(",", ".")) * 100) / 100 : null;
    return { text: String((x && x.text) || "").trim().slice(0, 2000), media, price, relance: media.length && price ? String((x && x.relance) || "").trim().slice(0, 2000) : "",
      floor: fl, pace: ["few", "normal", "many"].includes(x && x.pace) ? x.pace : "normal", tease: media.length ? String((x && x.tease) || "").trim().slice(0, 300) : "",
      relanceMin: paid && +x.relanceMin ? Math.max(5, Math.min(720, Math.round(+x.relanceMin))) : null }; };
  const stepsOf = r => { try { const L = JSON.parse(r.steps || "null"); if (Array.isArray(L) && L.length) return L; } catch (e) {}
    let media = []; try { media = JSON.parse(r.media || "[]") || []; } catch (e) {} return [{ text: r.body || "", media, price: r.price == null ? null : +r.price, relance: "" }]; };
  const scriptOut = r => ({ id: r.id, creator: r.creator_id || null, cat: r.cat || "", title: r.title || "", body: r.body || "", uses: r.uses || 0, by: r.by || null, pinned: !!r.pinned,
    source: r.source || "site", at: r.at || null, updatedAt: r.updated_at || r.at || null, updatedBy: r.ub || r.by || null, steps: stepsOf(r),
    ai: !!r.ai, aiDesc: r.ai_desc || "", aiFirst: !!r.ai_first, aiTimeout: r.ai_timeout == null ? 1.5 : +r.ai_timeout });
  const SQL_LIST = "SELECT s.*, u.username by, v.username ub FROM twizz_scripts s LEFT JOIN users u ON u.id = s.user_id LEFT JOIN users v ON v.id = s.updated_by";
  app.get("/api/twizz/scripts", auth, mgrOrInbox, (req, res) => {
    const cid = str(req.query.cid);
    res.json({ items: db.prepare(`${SQL_LIST} WHERE s.creator_id IS NULL OR s.creator_id = '' OR s.creator_id = ? ORDER BY s.pinned DESC, s.uses DESC, s.id DESC`).all(cid).map(scriptOut) });
  });
  // la bibliothèque complète pour la page Scripts : scripts, créatrices, usage des 14 derniers jours et par chatter
  app.get("/api/scripts/all", auth, mgr, (req, res) => {
    const since = Date.now() - 14 * 864e5, day = t => Math.floor((t - since) / 864e5);
    const items = db.prepare(`${SQL_LIST} ORDER BY s.pinned DESC, s.uses DESC, s.id DESC`).all().map(scriptOut);
    const U = db.prepare("SELECT k.script_id, k.at, u.username name FROM twizz_script_uses k LEFT JOIN users u ON u.id = k.user_id WHERE k.at > ?").all(since);
    const by = {}; U.forEach(r => { const o = by[r.script_id] || (by[r.script_id] = { days: Array(14).fill(0), who: {} }); const d = day(r.at); if (d >= 0 && d < 14) o.days[d]++; if (r.name) o.who[r.name] = (o.who[r.name] || 0) + 1; });
    items.forEach(x => { const o = by[x.id] || { days: Array(14).fill(0), who: {} }; x.days = o.days; x.week = o.days.slice(7).reduce((a, b) => a + b, 0); x.who = Object.entries(o.who).sort((a, b) => b[1] - a[1]).map(([n, k]) => ({ name: n, n: k })); });
    res.json({ items, creators: mapped().map(c => ({ id: c.id, label: c.label, note: c.note || "" })), twizzPath: S.get("twizz_scripts_path", "") || null });
  });
  const saveScript = (b, uid) => {
    const title = String(b.title || "").trim().slice(0, 80), cat = String(b.cat || "").trim().slice(0, 30), creator = b.creator ? creatorOk(str(b.creator)) : null;
    const old = b.id ? db.prepare("SELECT * FROM twizz_scripts WHERE id = ?").get(+b.id) : null;
    if (b.id && !old) throw bad("Script introuvable");
    if (old && b.pinned === undefined) b.pinned = !!old.pinned;
    // les étapes ; sans étapes envoyées (ancien format : un seul message), on garde celles déjà enregistrées
    const raw = Array.isArray(b.steps) ? b.steps : old && b.body === undefined ? stepsOf(old) : [{ text: b.body, media: b.media, price: b.price }];
    const steps = raw.map(cleanStep).filter(x => x.text || x.media.length);
    if (!steps.length) throw bad("Le script est vide : écris au moins une étape");
    if (steps.some(x => x.media.length) && !creator) throw bad("Un script avec des médias doit être pour une seule créatrice : les médias viennent de son coffre");
    steps.forEach((x, i) => { if (x.floor != null && (x.floor < 3 || x.floor >= x.price)) throw bad(`Étape ${i + 1} : le prix plancher doit être plus bas que le prix, et 3 € au moins`); });
    // réglages IA : gardés tels quels si la demande n'en parle pas (import, épinglage…)
    const ai = b.ai === undefined ? !!(old && old.ai) : !!b.ai, aiDesc = b.aiDesc === undefined ? (old && old.ai_desc) || "" : String(b.aiDesc || "").trim().slice(0, 1000);
    const aiFirst = b.aiFirst === undefined ? !!(old && old.ai_first) : !!b.aiFirst, aiT = b.aiTimeout === undefined ? (old && old.ai_timeout) || 1.5 : Math.max(.5, Math.min(48, Math.round((+b.aiTimeout || 1.5) * 2) / 2));
    if (ai) { if (!creator) throw bad("Un script pour l'IA doit être pour une seule créatrice : ses médias viennent de son coffre");
      const k = steps.findIndex(x => x.media.length && x.price == null); if (k >= 0) throw bad(`Étape ${k + 1} : choisis un prix (ou Gratuit) : l'IA ne choisit pas les prix`); }
    const body = steps.map(x => x.text).filter(Boolean).join("\n\n").slice(0, 8000), sj = JSON.stringify(steps);
    if (old) { db.prepare("UPDATE twizz_scripts SET creator_id = ?, cat = ?, title = ?, body = ?, pinned = ?, steps = ?, media = NULL, price = NULL, updated_at = ?, updated_by = ?, ai = ?, ai_desc = ?, ai_first = ?, ai_timeout = ? WHERE id = ?")
      .run(creator, cat, title, body, b.pinned ? 1 : 0, sj, Date.now(), uid, ai ? 1 : 0, aiDesc || null, aiFirst ? 1 : 0, aiT, old.id); return old.id; }
    return Number(db.prepare("INSERT INTO twizz_scripts (creator_id, cat, title, body, uses, user_id, at, updated_at, updated_by, source, ext_id, pinned, steps, ai, ai_desc, ai_first, ai_timeout) VALUES (?,?,?,?,0,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run(creator, cat, title, body, uid, Date.now(), Date.now(), uid, b.source || "site", b.ext ? str(b.ext) : null, b.pinned ? 1 : 0, sj, ai ? 1 : 0, aiDesc || null, aiFirst ? 1 : 0, aiT).lastInsertRowid);
  };
  app.post("/api/twizz/scripts", auth, mgr, wrap(async req => ({ ok: true, id: saveScript(req.body || {}, req.user.id) })));
  app.post("/api/scripts/bulk", auth, mgr, wrap(async req => {
    const L = (req.body?.items || []).slice(0, 300); let n = 0;
    for (const x of L) { if (x.ext && db.prepare("SELECT 1 FROM twizz_scripts WHERE ext_id = ?").get(str(x.ext))) continue; try { saveScript({ ...x, id: null }, req.user.id); n++; } catch (e) {} }
    return { ok: true, added: n };
  }));
  app.post("/api/twizz/scripts/:id/use", auth, (req, res) => { db.prepare("UPDATE twizz_scripts SET uses = uses + 1 WHERE id = ?").run(+req.params.id);
    db.prepare("INSERT INTO twizz_script_uses (script_id, user_id, at) VALUES (?,?,?)").run(+req.params.id, req.user.id, Date.now()); res.json({ ok: true }); });
  // déroulé d'un script sur un fan : l'étape suivante à envoyer, le dernier PPV envoyé (pour proposer la relance s'il n'achète pas)
  const runOut = r => r ? { scriptId: r.script_id, step: r.step, ppvMsg: r.ppv_msg || null, ppvStep: r.ppv_step == null ? null : r.ppv_step, relanced: !!r.relanced, at: r.at, by: r.by || null } : null;
  const runGet = (cid, fan) => runOut(db.prepare("SELECT r.*, u.username by FROM twizz_script_runs r LEFT JOIN users u ON u.id = r.user_id WHERE r.creator_id = ? AND r.fan_id = ?").get(cid, fan));
  const pausedOf = (cid, fan) => db.prepare("SELECT p.script_id, p.step, p.at, u.username by FROM twizz_script_paused p LEFT JOIN users u ON u.id = p.user_id WHERE p.creator_id = ? AND p.fan_id = ? ORDER BY p.at DESC").all(cid, fan).map(r => ({ scriptId: r.script_id, step: r.step, at: r.at, by: r.by || null }));
  // met en pause le déroulé en cours s'il n'est pas fini (au moins une étape envoyée)
  const pauseRun = (cid, fan, uid) => { const cur = db.prepare("SELECT * FROM twizz_script_runs WHERE creator_id = ? AND fan_id = ?").get(cid, fan); if (!cur) return false;
    const sc = db.prepare("SELECT * FROM twizz_scripts WHERE id = ?").get(cur.script_id); if (!sc || cur.step <= 0 || cur.step >= stepsOf(sc).length) return false;
    db.prepare("INSERT INTO twizz_script_paused (creator_id, fan_id, script_id, step, ppv_msg, ppv_step, relanced, user_id, at) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(creator_id, fan_id, script_id) DO UPDATE SET step = excluded.step, ppv_msg = excluded.ppv_msg, ppv_step = excluded.ppv_step, relanced = excluded.relanced, user_id = excluded.user_id, at = excluded.at")
      .run(cid, fan, cur.script_id, cur.step, cur.ppv_msg, cur.ppv_step, cur.relanced, uid, Date.now()); return true; };
  // scripts déjà reçus par ce fan ; avant cette liste, les étapes passées des scripts en cours ou en pause comptent aussi
  const sentOf = (cid, fan) => {
    const L = db.prepare("SELECT s.script_id, s.step, s.msg_id, s.at, s.user_id uid, u.username by FROM twizz_script_sent s LEFT JOIN users u ON u.id = s.user_id WHERE s.creator_id = ? AND s.fan_id = ?").all(cid, fan)
      .map(r => ({ scriptId: r.script_id, step: r.step, msg: r.msg_id || null, at: r.at, by: r.by || (r.uid == null ? "IA de secours" : null) })), has = new Set(L.map(r => r.scriptId + ":" + r.step));
    const old = db.prepare("SELECT r.script_id, r.step, r.at, u.username by FROM twizz_script_runs r LEFT JOIN users u ON u.id = r.user_id WHERE r.creator_id = ? AND r.fan_id = ? UNION ALL SELECT p.script_id, p.step, p.at, u.username FROM twizz_script_paused p LEFT JOIN users u ON u.id = p.user_id WHERE p.creator_id = ? AND p.fan_id = ?").all(cid, fan, cid, fan);
    old.forEach(r => { for (let i = 0; i < r.step; i++) if (!has.has(r.script_id + ":" + i)) { has.add(r.script_id + ":" + i); L.push({ scriptId: r.script_id, step: i, msg: null, at: r.at, by: r.by || null }); } });
    return L; };
  app.get("/api/twizz/inbox/:cid/run/:fan", auth, inbox, wrap(async req => { const cid = creatorOk(req.params.cid), fan = str(req.params.fan); let aiOff = false; try { aiOff = !!db.prepare("SELECT 1 FROM twizz_ai_fanoff WHERE creator_id = ? AND fan_id = ?").get(cid, fan); } catch (e) {}
    return { run: runGet(cid, fan), paused: pausedOf(cid, fan), sent: sentOf(cid, fan), aiOff }; }));
  app.post("/api/twizz/inbox/:cid/script-sent/:fan", auth, inbox, wrap(async req => {
    const cid = creatorOk(req.params.cid), fan = str(req.params.fan), b = req.body || {}, sc = db.prepare("SELECT * FROM twizz_scripts WHERE id = ?").get(+b.script);
    if (!fan || !sc) throw bad("Script introuvable"); const step = Math.max(0, Math.min(stepsOf(sc).length - 1, Math.round(+b.step || 0)));
    db.prepare("INSERT INTO twizz_script_sent (creator_id, fan_id, script_id, step, msg_id, user_id, at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(creator_id, fan_id, script_id, step) DO UPDATE SET msg_id = excluded.msg_id, user_id = excluded.user_id, at = excluded.at")
      .run(cid, fan, sc.id, step, b.msg ? str(b.msg).slice(0, 80) : null, req.user.id, Date.now());
    return { sent: sentOf(cid, fan) };
  }));
  app.post("/api/twizz/inbox/:cid/run/:fan", auth, inbox, wrap(async req => {
    const cid = creatorOk(req.params.cid), fan = str(req.params.fan), b = req.body || {}, sc = db.prepare("SELECT * FROM twizz_scripts WHERE id = ?").get(+b.script);
    if (!fan || !sc) throw bad("Script introuvable"); const n = stepsOf(sc).length, step = Math.max(0, Math.min(n, Math.round(+b.step || 0)));
    let cur = db.prepare("SELECT * FROM twizz_script_runs WHERE creator_id = ? AND fan_id = ?").get(cid, fan), same = cur && cur.script_id === sc.id;
    if (cur && !same) pauseRun(cid, fan, req.user.id);   // on lance un autre script : celui en cours est mis en pause, pas perdu
    // reprise d'un script en pause : on repart à son étape ; « recommencer » oublie la pause
    const pz = db.prepare("SELECT * FROM twizz_script_paused WHERE creator_id = ? AND fan_id = ? AND script_id = ?").get(cid, fan, sc.id);
    if (b.resume && pz) { db.prepare("DELETE FROM twizz_script_paused WHERE creator_id = ? AND fan_id = ? AND script_id = ?").run(cid, fan, sc.id);
      db.prepare("INSERT INTO twizz_script_runs (creator_id, fan_id, script_id, step, ppv_msg, ppv_step, relanced, user_id, at) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(creator_id, fan_id) DO UPDATE SET script_id = excluded.script_id, step = excluded.step, ppv_msg = excluded.ppv_msg, ppv_step = excluded.ppv_step, relanced = excluded.relanced, user_id = excluded.user_id, at = excluded.at")
        .run(cid, fan, sc.id, Math.min(pz.step, n), pz.ppv_msg, pz.ppv_step, pz.relanced, req.user.id, Date.now());
      return { run: runGet(cid, fan), paused: pausedOf(cid, fan) }; }
    if (pz && !same) db.prepare("DELETE FROM twizz_script_paused WHERE creator_id = ? AND fan_id = ? AND script_id = ?").run(cid, fan, sc.id);
    if (!same) { db.prepare("UPDATE twizz_scripts SET uses = uses + 1 WHERE id = ?").run(sc.id); db.prepare("INSERT INTO twizz_script_uses (script_id, user_id, at) VALUES (?,?,?)").run(sc.id, req.user.id, Date.now()); }
    const ppvMsg = b.ppvMsg !== undefined ? (b.ppvMsg ? str(b.ppvMsg) : null) : same ? cur.ppv_msg : null, ppvStep = b.ppvStep !== undefined ? (b.ppvStep == null ? null : +b.ppvStep) : same ? cur.ppv_step : null;
    const relanced = b.relanced !== undefined ? (b.relanced ? 1 : 0) : same && ppvMsg === cur.ppv_msg ? cur.relanced : 0;
    db.prepare("INSERT INTO twizz_script_runs (creator_id, fan_id, script_id, step, ppv_msg, ppv_step, relanced, user_id, at) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(creator_id, fan_id) DO UPDATE SET script_id = excluded.script_id, step = excluded.step, ppv_msg = excluded.ppv_msg, ppv_step = excluded.ppv_step, relanced = excluded.relanced, user_id = excluded.user_id, at = excluded.at")
      .run(cid, fan, sc.id, step, ppvMsg, ppvStep, relanced, req.user.id, Date.now());
    return { run: runGet(cid, fan), paused: pausedOf(cid, fan) };
  }));
  // arrêter : ?pause=1 garde l'étape pour reprendre plus tard ; sinon le script est oublié pour ce fan
  app.delete("/api/twizz/inbox/:cid/run/:fan", auth, inbox, wrap(async req => { const cid = creatorOk(req.params.cid), fan = str(req.params.fan);
    const cur = db.prepare("SELECT script_id FROM twizz_script_runs WHERE creator_id = ? AND fan_id = ?").get(cid, fan);
    if (req.query.pause === "1") pauseRun(cid, fan, req.user.id); else if (cur) db.prepare("DELETE FROM twizz_script_paused WHERE creator_id = ? AND fan_id = ? AND script_id = ?").run(cid, fan, cur.script_id);
    db.prepare("DELETE FROM twizz_script_runs WHERE creator_id = ? AND fan_id = ?").run(cid, fan); return { run: null, paused: pausedOf(cid, fan) }; }));
  app.delete("/api/twizz/inbox/:cid/paused/:fan/:script", auth, inbox, wrap(async req => { const cid = creatorOk(req.params.cid), fan = str(req.params.fan);
    db.prepare("DELETE FROM twizz_script_paused WHERE creator_id = ? AND fan_id = ? AND script_id = ?").run(cid, fan, +req.params.script); return { paused: pausedOf(cid, fan) }; }));
  app.delete("/api/twizz/scripts/:id", auth, mgr, (req, res) => { db.prepare("DELETE FROM twizz_scripts WHERE id = ?").run(+req.params.id); db.prepare("DELETE FROM twizz_script_sent WHERE script_id = ?").run(+req.params.id); db.prepare("DELETE FROM twizz_script_uses WHERE script_id = ?").run(+req.params.id); db.prepare("DELETE FROM twizz_script_runs WHERE script_id = ?").run(+req.params.id); res.json({ ok: true }); });
  // import depuis Twizz : l'adresse des scripts n'est pas connue, on essaie quelques adresses possibles (une seule fois, à la demande)
  const SCRIPT_PATHS = ["/scripts?creatorId=%c", "/scripts/creator/%c", "/business/scripts?creatorId=%c", "/chat-scripts?creatorId=%c", "/message-scripts?creatorId=%c", "/messages/scripts?creatorId=%c",
    "/quick-messages?creatorId=%c", "/saved-messages?creatorId=%c", "/message-templates?creatorId=%c", "/templates?creatorId=%c", "/business/quick-replies?creatorId=%c", "/quick-replies?creatorId=%c"];
  const textOf = x => str(x && (x.text || x.content || x.message || x.body || x.script || x.value || ""));
  // un script Twizz : ses étapes si elles existent (noms de champs inconnus : on essaie les plus probables), sinon un seul message
  const twStep = x => ({ text: textOf(x).slice(0, 2000), media: arr(x.medias || x.quickFiles || x.files || x.media || []).map(file).filter(f => f.id), price: isFinite(+x.price) && x.price != null ? +x.price : null });
  const mapTw = (x, cid) => { const L = [x.steps, x.messages, x.sequence, x.items].find(a => Array.isArray(a) && a.length), steps = (L ? L.map(twStep) : [twStep(x)]).filter(s => s.text || s.media.length);
    return { ext: str(x._id || x.id || ""), title: str(x.title || x.name || x.label || "").slice(0, 80), body: steps.map(s => s.text).join("\n\n"), cat: str(x.category || x.folder || x.type || x.tag || "").slice(0, 30), creator: cid, steps }; };
  app.post("/api/scripts/import-twizz", auth, mgr, wrap(async req => {
    const C = mapped(); if (!C.length) throw bad("Teste d'abord la connexion Twizz");
    let path = S.get("twizz_scripts_path", "") || null; const tried = [];
    if (!path) for (const p of SCRIPT_PATHS) { tried.push(p.split("?")[0]);
      try { const j = await call("GET", p.replace("%c", enc(C[0].id)), null, true), L = arr(j); if (L.length && L.some(x => textOf(x))) { path = p; S.set("twizz_scripts_path", p); break; } } catch (e) {} }
    if (!path) return { found: false, tried };
    const items = []; for (const c of C) { try { const j = await call("GET", path.replace("%c", enc(c.id)), null, true); arr(j).map(x => mapTw(x, c.id)).filter(x => x.steps.length).forEach(x => items.push({ ...x, creatorLabel: c.label })); } catch (e) {} }
    const known = new Set(db.prepare("SELECT ext_id FROM twizz_scripts WHERE ext_id IS NOT NULL").all().map(r => r.ext_id));
    return { found: true, items: items.map(x => ({ ...x, already: !!(x.ext && known.has(x.ext)) })) };
  }));
  // l'IA réécrit un script en 3 variantes, dans le ton de la créatrice
  app.post("/api/scripts/ai", auth, mgr, wrap(async req => {
    if (!ai || !ai.scriptVariants) throw bad("Assistant IA indisponible");
    const b = req.body || {}, body = String(b.body || "").trim().slice(0, 2000); if (!body && !String(b.title || "").trim()) throw bad("Écris d'abord le script ou son titre");
    const cr = b.creator ? db.prepare("SELECT label, note FROM twizz_creators WHERE twizz_id = ?").get(str(b.creator)) : null;
    return await ai.scriptVariants({ body, title: String(b.title || "").slice(0, 80), cat: String(b.cat || "").slice(0, 30), goal: String(b.goal || "").slice(0, 40), creator: cr ? cr.label : "", rules: cr ? cr.note || "" : "" }, { user: req.user.id });
  }));

  /* ---------- assistant IA : 3 réponses proposées au chatter ---------- */
  const aiLast = new Map();
  app.post("/api/twizz/inbox/:cid/ai/:conv", auth, inbox, wrap(async req => {
    if (!ai || !ai.replies) throw bad("Assistant IA indisponible");
    const cid = creatorOk(req.params.cid), conv = str(req.params.conv), fan = str(req.body?.fan);
    const k = req.user.id + ":" + conv; if (Date.now() - (aiLast.get(k) || 0) < 4000) throw bad("Doucement : attends quelques secondes avant de redemander");
    aiLast.set(k, Date.now());
    const j = await G(`/messages/find-all-messages?conversationId=${enc(conv)}&creatorId=${enc(cid)}&page=1`, 15e3);
    let L = ((j && j.data && j.data.data) || []).map(m => msg(m, fan));
    // pas assez de messages de l'équipe pour connaître sa façon d'écrire : on lit la page d'avant
    if (L.filter(m => !m.fromFan && m.text).length < 8 && ((j && j.data && j.data.totalPages) || 1) > 1) {
      const j2 = await G(`/messages/find-all-messages?conversationId=${enc(conv)}&creatorId=${enc(cid)}&page=2`, 120e3).catch(() => null);
      L = L.concat(((j2 && j2.data && j2.data.data) || []).map(m => msg(m, fan))); }
    L = L.sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(-40);
    const line = m => m.type === "FILE" && !m.fromFan ? `[CRÉATRICE ENVOIE ${m.medias.length > 1 ? m.medias.length + " MÉDIAS" : "UN MÉDIA"}${m.price > 0 ? ` À ${m.price} € — ${m.status === "accepted" ? "acheté" : "pas encore acheté"}` : " GRATUIT"}]${m.text ? " " + m.text : ""}`
      : `[${m.fromFan ? "FAN" : "CRÉATRICE"}] ${m.text || (m.medias.length ? "(média)" : "")}`;
    const cr = db.prepare("SELECT label, note FROM twizz_creators WHERE twizz_id = ?").get(cid) || {};
    const note = db.prepare("SELECT text FROM twizz_fan_notes WHERE creator_id = ? AND fan_id = ?").get(cid, fan);
    let stats = ""; try { const sj = await G(`/business/get-fan-purchase-stats/${enc(fan)}?creatorId=${enc(cid)}`, 600e3), d = (sj && (sj.data ?? sj)) || {};
      const tk = Object.keys(d).find(x => /totalSpent|spent/i.test(x)), nk = Object.keys(d).find(x => /totalPurchases|purchases$/i.test(x));
      stats = [tk ? `a dépensé ${d[tk]} € au total` : "", nk ? `${d[nk]} achats` : ""].filter(Boolean).join(", "); } catch (e) {}
    // idée demandée dans un sens précis (boutons au-dessus de la barre d'envoi, « Relancer » sur un PPV)
    const INTENTS = { relance: "une relance douce : le fan n'a pas acheté le dernier média payant (ou ne répond plus) ; relance-le gentiment avec une question, sans baisser le prix ni mettre la pression",
      question: "une question personnelle pour mieux le connaître (sa journée, ce qu'il aime, ce qu'il fait) et créer du lien",
      teaser: "un teaser qui donne envie d'un prochain contenu de la créatrice, suggestif sans rien décrire d'explicite" };
    const r = await ai.replies({ creator: cr.label || "la créatrice", rules: cr.note || "", note: note && note.text || "", fan: [str(req.body?.name), stats].filter(Boolean).join(", ") || "rien de particulier",
      transcript: L.map(line).filter(Boolean).join("\n"), intent: INTENTS[str(req.body?.intent)] || "" }, { user: req.user.id });
    return r;
  }));

  /* ---------- actions (bloquées tant que l'envoi n'est pas activé) ---------- */
  // conversation marquée lue chez Twizz (au plus une fois toutes les 2 min par conversation, sauf ouverture)
  const READ = new Map();
  async function readConv(cid, conv, force) { if (!conv || (!force && Date.now() - (READ.get(conv) || 0) < 120e3)) return false; READ.set(conv, Date.now()); if (READ.size > 3000) READ.delete(READ.keys().next().value);
    try { await call("PATCH", "/messages/read-all-messages", { conversationId: conv, creatorId: cid }, true); return true; } catch (e) { return false; } }
  app.post("/api/twizz/inbox/:cid/send", auth, inbox, wrap(async req => {
    mustSend(req); const cid = creatorOk(req.params.cid), text = String(req.body?.text || "").trim().slice(0, 4000), conversationId = str(req.body?.conversationId);
    if (!text || !conversationId) throw bad("Message vide");
    const j = await call("POST", "/messages/send-message", { temp_id: `temp_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`, conversationId, type: "TEXT", text, creatorId: cid }, true);
    db.prepare("INSERT INTO twizz_sent (msg_id, conv_id, fan_id, creator_id, user_id, price, at, text) VALUES (?,?,?,?,?,?,?,?)").run(sentId(j) || null, conversationId, str(req.body?.fan), cid, req.user.id, null, Date.now(), text);
    await readConv(cid, conversationId);   // répondu depuis le site : lu aussi chez Twizz
    drop(conversationId, `/conversations/user/${enc(cid)}`);
    return { ok: true, message: j && j.data ? msg(j.data, str(req.body?.fan)) : null };
  }));
  // média du coffre envoyé dans la conversation, payant ou gratuit
  app.post("/api/twizz/inbox/:cid/send-media", auth, inbox, wrap(async req => {
    mustSend(req); const cid = creatorOk(req.params.cid), b = req.body || {};
    const conversationId = str(b.conversationId), fan = str(b.fan), files = (b.files || []).map(str).filter(Boolean).slice(0, 20), price = Math.round(Math.max(0, parseFloat(String(b.price ?? "").replace(",", ".")) || 0) * 100) / 100, text = String(b.text || "").trim().slice(0, 2000);
    if (!conversationId || !fan || !files.length) throw bad("Choisis au moins un média");
    // mêmes règles que l'appli Twizz : un texte, 3 € minimum (ou gratuit), 500 € maximum ; centimes acceptés (9,99 €)
    if (!text) throw bad("Écris un message avec le média : Twizz ne l'envoie pas sans texte");
    if (price > 0 && price < 3) throw bad("Le prix minimum sur Twizz est 3 € (ou gratuit)");
    if (price > 500) throw bad("Le prix maximum sur Twizz est 500 €");
    // promo Twizz : remise en € ou en %, pendant une durée (mêmes choix que l'appli Twizz)
    const PT = { u: ["UNLIMITED", 0], h6: ["HOURS", 6], h12: ["HOURS", 12], h24: ["HOURS", 24], d2: ["DAYS", 2], d7: ["DAYS", 7] }, pr = b.promo && typeof b.promo === "object" ? b.promo : null;
    let promo = null;
    if (pr) { const v = +pr.value, pct = pr.type === "pct", t = PT[str(pr.time)];
      if (!price) throw bad("Une promo demande un média payant");
      if (!v || v < 1 || v % 1) throw bad("Remise : un nombre rond, 1 au minimum");
      if (pct ? v > 99 : v >= price) throw bad(pct ? "Remise de 99 % au plus" : "La remise doit être plus petite que le prix");
      if (!t) throw bad("Choisis la durée de la promo");
      promo = { discount: v, discountType: pct ? "PERCENTAGE" : "CURRENCY", expireTime: t[1], expireTimeType: t[0], final: Math.round((pct ? price * (100 - v) / 100 : price - v) * 100) / 100 }; }
    // même formulaire que celui de l'appli Twizz (pas de durée de validité sans promo)
    const f = new FormData();
    f.set("promo", promo ? "true" : "false"); f.set("price", String(price)); f.set("text", text);
    if (promo) { f.set("discount", String(promo.discount)); f.set("discountType", promo.discountType); f.set("expireTime", String(promo.expireTime)); f.set("expireTimeType", promo.expireTimeType); }
    f.set("isConversation", "true"); f.set("conversationId", conversationId); f.set("receivers", JSON.stringify([fan]));
    f.set("fileIds", "[]"); f.set("quickFiles", JSON.stringify(files.map(id => ({ id, isPrivate: true })))); f.set("creatorId", cid);
    const j = await call("POST", "/mediapush/conversation", f, true);
    const d = (j && j.data) || j || {}, nm = d.newMessage || null;
    if (!nm && d.message) throw bad("Twizz a refusé l'envoi : " + d.message);
    await readConv(cid, conversationId);   // répondu depuis le site : lu aussi chez Twizz
    db.prepare("INSERT INTO twizz_sent (msg_id, conv_id, fan_id, creator_id, user_id, price, at, files, promo, via) VALUES (?,?,?,?,?,?,?,?,?,?)").run(str(nm && nm._id), conversationId, fan, cid, req.user.id, nm && nm.mediaPushPrice && isFinite(+nm.mediaPushPrice.resultPrice) ? +nm.mediaPushPrice.resultPrice : promo ? promo.final : price, Date.now(), JSON.stringify(files), promo ? JSON.stringify({ type: promo.discountType === "PERCENTAGE" ? "pct" : "eur", value: promo.discount, time: str(pr.time) }) : null, b.via === "script" ? "script" : null);
    if (b.acceptId) await call("PATCH", "/messages/update-message-status", { messageId: str(b.acceptId), action: "accepted", creatorId: cid, userType: "creator" }, true).catch(() => {});
    drop(conversationId, `/conversations/user/${enc(cid)}`);
    const om = nm ? msg(nm, fan) : null; if (om && om.promo && promo && !om.promo.kind) Object.assign(om.promo, { kind: promo.discountType === "PERCENTAGE" ? "pct" : "eur", value: promo.discount });
    return { ok: true, message: om };
  }));
  // demande d'un fan : accepter (après envoi du contenu) ou refuser
  app.post("/api/twizz/inbox/:cid/request", auth, inbox, wrap(async req => {
    mustSend(req); const cid = creatorOk(req.params.cid), action = req.body?.action === "accepted" ? "accepted" : "refused";
    await call("PATCH", "/messages/update-message-status", { messageId: str(req.body?.messageId), action, creatorId: cid, userType: "creator" }, true); drop("find-all-messages", `/conversations/user/${enc(cid)}`); return { ok: true };
  }));
  // marquer une conversation comme lue (seulement quand on le demande)
  app.post("/api/twizz/inbox/:cid/read", auth, inbox, wrap(async req => {
    mustSend(req); const cid = creatorOk(req.params.cid);
    await call("PATCH", "/messages/read-all-messages", { conversationId: str(req.body?.conversationId), creatorId: cid }, true); drop(str(req.body?.conversationId), `/conversations/user/${enc(cid)}`); return { ok: true };
  }));
  // pour l'IA de secours : mêmes lectures et mêmes formats que la messagerie
  // cette personne peut-elle ouvrir la messagerie de cette créatrice ? (lien « Voir la conversation » des notifications d'achat)
  const canOpen = (user, cid) => { const a = accessOf({ user }); return !!a && (a.all || a.cids.has(cid)); };
  return { conv, msg, arr, file, hereOf, G, drop, mapped, sendOn, unreadConvs, canOpen };
};
