// Trafic : parrainage sur les canaux Telegram des modèles
// Un robot par modèle (créé avec @BotFather, clé dans Railway). Chaque abonné reçoit son lien d'invitation personnel ;
// quand assez d'amis ont rejoint le canal par ce lien (et y sont restés), le robot lui envoie un teaser et le bouton vers Twizz.
const fs = require("fs"), path = require("path");

module.exports = function mount(app, db, auth, admin, ctx) {
  const API = (process.env.TG_API || "https://api.telegram.org").replace(/\/$/, "");
  const DIR = path.join(path.dirname(ctx.dbPath), "tg"); fs.mkdirSync(DIR, { recursive: true });
  db.exec(`CREATE TABLE IF NOT EXISTS tg_users (cid TEXT NOT NULL, user_id INTEGER NOT NULL, name TEXT, username TEXT, link TEXT, started_at INTEGER, points INTEGER NOT NULL DEFAULT 0, rewarded_at INTEGER, blocked INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (cid, user_id));
    CREATE INDEX IF NOT EXISTS tg_users_link ON tg_users (cid, link);
    CREATE TABLE IF NOT EXISTS tg_joins (cid TEXT NOT NULL, user_id INTEGER NOT NULL, name TEXT, inviter_id INTEGER, joined_at INTEGER, left_at INTEGER, counted_at INTEGER, status TEXT NOT NULL DEFAULT 'pending', PRIMARY KEY (cid, user_id));
    CREATE TABLE IF NOT EXISTS tg_log (id INTEGER PRIMARY KEY, cid TEXT, at INTEGER, kind TEXT, text TEXT);`);
  { const cols = db.prepare("PRAGMA table_info(tg_users)").all().map(x => x.name), add = (n, t) => { if (!cols.includes(n)) db.exec(`ALTER TABLE tg_users ADD COLUMN ${n} ${t}`); };
    add("inviter_id", "INTEGER"); add("src", "TEXT"); add("joined_at", "INTEGER"); add("left_at", "INTEGER"); add("ref_status", "TEXT"); add("ref_at", "INTEGER"); add("counted_at", "INTEGER"); add("nudge1_at", "INTEGER"); add("nudge2_at", "INTEGER"); add("old", "INTEGER NOT NULL DEFAULT 0"); add("seen_at", "INTEGER"); add("via", "INTEGER");
    db.exec("CREATE TABLE IF NOT EXISTS tg_del (id INTEGER PRIMARY KEY, cid TEXT, chat INTEGER, msg INTEGER, at INTEGER)");
    db.exec("CREATE INDEX IF NOT EXISTS tg_users_inv ON tg_users (cid, inviter_id)"); }
  const now = () => Date.now(), str = v => (v == null ? "" : String(v)), sleep = ms => new Promise(r => setTimeout(r, ms));
  const S = { get(k, d) { const r = db.prepare("SELECT value FROM settings WHERE key = ?").get(k); if (!r) return d; try { return JSON.parse(r.value); } catch (e) { return d; } },
    set(k, v) { db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(k, JSON.stringify(v)); } };
  const founder = (req, res, next) => req.user.rk === "founder" && !req.viewAs ? next() : res.status(403).json({ error: "Réservé au fondateur" });
  const wrap = fn => async (req, res) => { try { res.json(await fn(req, res)); } catch (e) { if (!e.tg) console.error("Telegram", e); res.status(400).json({ error: e.message || "Erreur" }); } };
  const fail = m => { const e = new Error(m); e.tg = true; return e; };
  const log = (cid, kind, text) => { db.prepare("INSERT INTO tg_log (cid, at, kind, text) VALUES (?,?,?,?)").run(cid, now(), kind, str(text).slice(0, 300));
    db.prepare("DELETE FROM tg_log WHERE id NOT IN (SELECT id FROM tg_log ORDER BY id DESC LIMIT 600)").run(); };

  /* ---------- les modèles, leur clé et leurs réglages ---------- */
  const has = t => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);
  const creators = () => has("twizz_creators") ? db.prepare("SELECT c.twizz_id id, c.label, c.username, m.name model FROM twizz_creators c LEFT JOIN models m ON m.id = c.model_id WHERE COALESCE(c.hidden, 0) = 0 ORDER BY c.label").all() : [];
  const nameOf = c => c.model || c.label || "Modèle";
  const varName = c => "TG_BOT_" + nameOf(c).toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "");
  const tokenOf = c => str(process.env[varName(c)]).trim().replace(/^["']|["']$/g, "");
  const DEF = { on: false, need: 3, hold: 24, twizz: "", btn: "Voir la suite sur Twizz",
    welcome: "Salut {prenom} 👋\nJe t'envoie un extrait exclusif de {modele} dès que tu as rempli ces deux missions.\n\nRéservé aux plus de 18 ans.", nudge: true,
    reward: "Bravo, c'est débloqué 🔓\nLa suite est sur mon Twizz 👇",
    announce: "🎁 Invite {need} amis et débloque un extrait exclusif.\nAppuie sur le bouton pour recevoir ton lien perso.", annBtn: "Obtenir mon lien", joinBtn: "📢 Rejoindre le canal", doneBtn: "✅ C'est fait", shareBtn: "📨 Envoyer mon lien à mes amis", copyBtn: "📋 Copier mon lien", statBtn: "📊 Où j'en suis", step1: "1️⃣ Rejoins mon canal", step2: "2️⃣ Envoie ton lien à un max d'amis : il suffit que {need} rejoignent", share: "Viens voir le canal privé de {modele} 👀\n\n👉 {lien}", invite: "Envoie ton lien à un maximum d'amis 👇\nDès que {reste} d'entre eux rejoignent le canal, c'est débloqué.", once: false, onceExtra: 5, onceText: "🔓 Ton extrait est prêt.\nAttention : tu ne peux le voir qu'une seule fois, il disparaît à la fin.", onceBtn: "▶️ Voir l'extrait", afterText: "⏳ L'extrait a disparu.\nLa suite est sur mon Twizz 👇", hint: "Commence par rejoindre le canal, puis appuie sur « C'est fait ».", teaser: null, chat: null, imgs: {} };
  const cfgOf = cid => { const o = S.get("tg_cfg:" + cid, {}); return { ...DEF, ...o, share: o.share || DEF.share, imgs: { ...(o.imgs || {}) } }; };   // imgs recopié : jamais partagé entre deux modèles
  const stOf = cid => S.get("tg_state:" + cid, { offset: 0, me: null, chats: [], err: null, at: null });
  const fill = (t, c, cfg, u, extra = {}) => str(t).replace(/\{(\w+)\}/g, (m, k) => ({ need: cfg.need, hold: cfg.hold, modele: nameOf(c), prenom: (u && u.name) || "toi", ...extra })[k] ?? m);

  // largeur et hauteur d'une vidéo MP4/MOV (lues dans son en-tête, rotation des téléphones comprise) : sans elles, Telegram l'affiche étirée
  function vdim(fp) {
    try { const b = fs.readFileSync(fp); let i = -1, best = null;
      while ((i = b.indexOf("tkhd", i + 1)) > 3) { const v = b[i + 4], m = i + (v === 1 ? 56 : 44); if (m + 44 > b.length) break;
        let w = b.readUInt32BE(m + 36) / 65536, h = b.readUInt32BE(m + 40) / 65536; if (!(w > 0 && h > 0)) continue;
        const a = b.readInt32BE(m), bb = b.readInt32BE(m + 4); if (a === 0 && Math.abs(bb) === 65536) [w, h] = [h, w];
        if (!best || w * h > best.w * best.h) best = { w: Math.round(w), h: Math.round(h) }; }
      return best; } catch (e) { return null; }
  }
  // remise au format : MP4 H.264 lisible partout, rotation appliquée, 1 280 px au plus ; les dimensions réelles sont relues ensuite
  const { execFile } = require("child_process"), run = (cmd, args, ms) => new Promise((ok, ko) => execFile(cmd, args, { timeout: ms, maxBuffer: 4e6 }, (e, out) => e ? ko(e) : ok(String(out))));
  async function normalize(cid, f) {
    if (!f || !/^video\//.test(f.type) || f.conv) return false; const src = path.join(DIR, f.file); if (!fs.existsSync(src)) return false;
    const file = `${cid}-${Date.now()}-n.mp4`, dst = path.join(DIR, file);
    try { await run("ffmpeg", ["-y", "-loglevel", "error", "-i", src, "-vf", "scale=w='if(gt(iw,ih),min(1280,iw),-2)':h='if(gt(iw,ih),-2,min(1280,ih))',setsar=1", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", dst], 240e3);
      const j = JSON.parse(await run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", dst], 20e3)), st = (j.streams || [])[0] || {};
      if (!(st.width > 0 && st.height > 0)) throw new Error("dimensions illisibles");
      fs.rm(src, { force: true }, () => {}); Object.assign(f, { file, type: "video/mp4", size: fs.statSync(dst).size, w: st.width, h: st.height, dur: Math.round(+((j.format || {}).duration) || 0) || undefined, conv: 1, file_id: null }); return true; }
    catch (e) { fs.rm(dst, { force: true }, () => {}); f.conv = -1; f.file_id = null; const d = vdim(src); if (d) { f.w = d.w; f.h = d.h; } log(cid, "error", "Remise au format de la vidéo impossible (" + str(e.message).slice(0, 120) + ") : elle part telle quelle"); return true; }
  }
  let normBusy = false;
  async function normalizeAll() { if (normBusy) return; normBusy = true;
    try { for (const c of creators()) { const cfg = cfgOf(c.id), L = [cfg.teaser, ...Object.values(cfg.imgs || {})].filter(f => f && /^video\//.test(f.type) && !f.conv); if (!L.length) continue;
      for (const f of L) await normalize(c.id, f); const cur = cfgOf(c.id); if (cur.teaser && cfg.teaser && cur.teaser.name === cfg.teaser.name && !cur.teaser.conv) cur.teaser = cfg.teaser; for (const k in cfg.imgs) if (cur.imgs[k] && cur.imgs[k].name === cfg.imgs[k].name && !cur.imgs[k].conv) cur.imgs[k] = cfg.imgs[k]; S.set("tg_cfg:" + c.id, cur); } }
    catch (e) { console.error("Telegram vidéos", e.message); } finally { normBusy = false; } }
  const vidExtra = (f, fp) => { if (!f.w && fp && fs.existsSync(fp)) { const d = vdim(fp); if (d) { f.w = d.w; f.h = d.h; f.file_id = null; f.dimNew = true; } } return f.w ? { width: f.w, height: f.h, ...(f.dur ? { duration: f.dur } : {}) } : {}; };

  /* ---------- appels à Telegram ---------- */
  async function tg(c, method, params, file) {
    const tok = tokenOf(c); if (!tok) throw fail(`Clé du robot absente : ajoute la variable ${varName(c)} dans Railway`);
    let body, headers = {};
    if (file) { body = new FormData(); for (const k in params) body.append(k, typeof params[k] === "object" ? JSON.stringify(params[k]) : str(params[k]));
      body.append(file.field, new Blob([fs.readFileSync(file.path)], { type: file.type || "application/octet-stream" }), file.name); }
    else { body = JSON.stringify(params || {}); headers["Content-Type"] = "application/json"; }
    let r; try { r = await fetch(`${API}/bot${tok}/${method}`, { method: "POST", headers, body, signal: AbortSignal.timeout(method === "getUpdates" ? 40000 : file ? 120000 : 20000) }); }
    catch (e) { throw fail("Telegram ne répond pas (" + (e.name === "TimeoutError" ? "délai dépassé" : e.message) + ")"); }
    let j = null; try { j = await r.json(); } catch (e) {}
    if (!j || !j.ok) { const e = fail("Telegram : " + ((j && j.description) || "erreur " + r.status)); e.status = r.status; e.retry = j && j.parameters && j.parameters.retry_after; throw e; }
    return j.result;
  }
  const send = async (c, uid, text, extra = {}) => { try { return await tg(c, "sendMessage", { chat_id: uid, text, link_preview_options: { is_disabled: true }, ...extra }); }
    catch (e) { if (e.status === 403) db.prepare("UPDATE tg_users SET blocked = 1 WHERE cid = ? AND user_id = ?").run(c.id, uid); return null; } };

  /* ---------- le parcours : le lien ouvre le robot, qui donne les deux missions (rejoindre le canal, inviter des amis) ---------- */
  const userOf = (cid, uid) => db.prepare("SELECT * FROM tg_users WHERE cid = ? AND user_id = ?").get(cid, uid);
  const upd = (cid, uid, o) => { const k = Object.keys(o); db.prepare(`UPDATE tg_users SET ${k.map(x => x + " = ?").join(", ")} WHERE cid = ? AND user_id = ?`).run(...k.map(x => o[x]), cid, uid); };
  const pointsOf = (cid, uid) => db.prepare("SELECT COUNT(*) n FROM tg_users WHERE cid = ? AND inviter_id = ? AND ref_status = 'counted'").get(cid, uid).n;
  const waitingOf = (cid, uid) => db.prepare("SELECT COUNT(*) n FROM tg_users WHERE cid = ? AND inviter_id = ? AND ref_status = 'pending'").get(cid, uid).n;
  const inChan = u => !!u.joined_at && !u.left_at;
  const myLink = (cid, u) => { const me = stOf(cid).me; return me ? `https://t.me/${me.username}?start=r${u.user_id}` : ""; };
  const chanUrl = cfg => cfg.chat ? (cfg.chat.username ? "https://t.me/" + cfg.chat.username : cfg.chat.link || "") : "";
  const joinKb = cfg => ({ inline_keyboard: [[{ text: cfg.joinBtn || DEF.joinBtn, url: chanUrl(cfg) }], [{ text: cfg.doneBtn || DEF.doneBtn, callback_data: "chk" }]] });
  const shareUrl = (c, link) => { const cfg = cfgOf(c.id); let t = fill(cfg.share || DEF.share, c, cfg, null, { lien: link }); if (!t.includes(link)) t += "\n\n👉 " + link; return "https://t.me/share/url?url=" + encodeURIComponent(t); };   // tout le message passe dans « url » : le texte d'abord, le lien où on veut
  const shareKb = (c, link) => { const g = cfgOf(c.id); const rows = [[{ text: g.shareBtn || DEF.shareBtn, url: shareUrl(c, link) }]]; if (g.copyBtn) rows.push([{ text: g.copyBtn, copy_text: { text: link } }]); if (g.statBtn) rows.push([{ text: g.statBtn, callback_data: "st" }]);   // « copier » et « où j'en suis » : un champ vidé retire le bouton
    return { inline_keyboard: rows }; };
  // un message du robot, avec la photo choisie pour lui s'il y en a une (légende de 1 024 caractères au plus, sinon photo puis texte)
  async function say(c, chat, slot, text, extra = {}, strict) {
    const img = slot && (cfgOf(c.id).imgs || {})[slot], fp = img && path.join(DIR, img.file);
    if (img && !img.file_id && !fs.existsSync(fp)) { log(c.id, "error", "Le fichier du message a disparu du site : ajoute-le de nouveau"); if (strict) throw fail("Le fichier du message a disparu du site : ajoute-le de nouveau"); }
    if (!img || !(img.file_id || fs.existsSync(fp))) return send(c, chat, text, extra);
    try { const cap = text.length <= 1024, base = { chat_id: chat, ...(cap ? { caption: text, ...extra } : {}) };
      const vid = /^video\//.test(img.type), method = vid ? "sendVideo" : "sendPhoto", field = vid ? "video" : "photo"; if (vid) Object.assign(base, { supports_streaming: true }, vidExtra(img, fp));
      const m = img.file_id ? await tg(c, method, { ...base, [field]: img.file_id }) : await tg(c, method, base, { field, path: fp, name: img.name || (vid ? "video.mp4" : "photo.jpg"), type: img.type });
      const fid = vid ? m.video && m.video.file_id : m.photo && m.photo.length && m.photo[m.photo.length - 1].file_id;
      if (fid && !img.file_id) { const cur = cfgOf(c.id); if (cur.imgs && cur.imgs[slot] && cur.imgs[slot].file === img.file) { Object.assign(cur.imgs[slot], { file_id: fid, w: img.w, h: img.h }); S.set("tg_cfg:" + c.id, cur); } }
      return cap ? m : send(c, chat, text, extra); }
    catch (e) { if (strict) throw e; if (e.status === 403) { upd(c.id, chat, { blocked: 1 }); return null; } log(c.id, "error", "Photo ou vidéo du message : " + e.message); return send(c, chat, text, extra); }
  }
  const steps = (c, cfg, u) => [fill(cfg.step1, c, cfg, u), fill(cfg.step2, c, cfg, u)].filter(Boolean).join("\n");
  async function mission(c, cfg, u, intro) {   // où en est l'abonné, et ce qu'il lui reste à faire
const slot = intro ? "welcome" : null;
    if (!inChan(u)) return say(c, u.user_id, slot, [intro || "", steps(c, cfg, u), fill(cfg.hint, c, cfg, u)].filter(Boolean).join("\n\n"), { reply_markup: joinKb(cfg) });
    const n = pointsOf(c.id, u.user_id), w = waitingOf(c.id, u.user_id), link = myLink(c.id, u);
    if (u.rewarded_at) return say(c, u.user_id, slot, [intro || "", "🔓 Ton extrait est déjà débloqué.", "Tu peux continuer à inviter tes amis avec les boutons 👇"].filter(Boolean).join("\n\n"), { reply_markup: shareKb(c, link) });
    await say(c, u.user_id, slot, [intro || "", `✅ Tu es dans le canal.`, fill(cfg.invite, c, cfg, u, { reste: Math.max(1, cfg.need - n) }),
      `Amis validés : ${Math.min(n, cfg.need)} sur ${cfg.need}${w ? `\n⏳ En attente : ${w} (validé${w > 1 ? "s" : ""} après ${cfg.hold} h dans le canal)` : ""}`].filter(Boolean).join("\n\n"), { reply_markup: shareKb(c, link) });
  }
  async function start(c, cfg, from, payload, greet) {
    const name = str(from.first_name || from.username || "").slice(0, 60); let u = userOf(c.id, from.id), fresh = false;
    if (!cfg.chat || !cfg.on) {   // pas encore ouvert : on note quand même la personne, pour l'essai depuis la page Trafic
      if (!u) db.prepare("INSERT INTO tg_users (cid, user_id, name, username, started_at, src) VALUES (?,?,?,?,?, 'essai')").run(c.id, from.id, name, str(from.username), now());
      else upd(c.id, from.id, { name, username: str(from.username), blocked: 0 });
      return send(c, from.id, "Le parrainage n'est pas encore ouvert. Reviens bientôt 🙏"); }
    if (!u) { fresh = true; let was = !!db.prepare("SELECT 1 FROM tg_joins WHERE cid = ? AND user_id = ?").get(c.id, from.id); if (!was) try { was = isIn(await tg(c, "getChatMember", { chat_id: cfg.chat.id, user_id: from.id })); } catch (e) {}   // déjà venu dans le canal : son parrain ne gagne rien
      let inC = false; try { inC = isIn(await tg(c, "getChatMember", { chat_id: cfg.chat.id, user_id: from.id })); } catch (e) {}
      const m = /^r(\d+)$/.exec(str(payload)), inv = m && +m[1] !== from.id && !was ? userOf(c.id, +m[1]) : null, src = m ? "ami" : (str(payload).toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 24) || "direct");
      db.prepare("INSERT INTO tg_users (cid, user_id, name, username, started_at, inviter_id, src, joined_at, old, via) VALUES (?,?,?,?,?,?,?,?,?,?)").run(c.id, from.id, name, str(from.username), now(), inv ? inv.user_id : null, src, inC ? now() : null, was ? 1 : 0, m && +m[1] !== from.id ? +m[1] : null);   // via : qui a partagé le lien, même si l'ami ne compte pas
      u = userOf(c.id, from.id); }
    else upd(c.id, from.id, { name, username: str(from.username), blocked: 0 });
    await mission(c, cfg, { ...u, name }, fresh || greet ? fill(cfg.welcome, c, cfg, { name }) : "");
  }
  const twizzKb = cfg => cfg.twizz ? { inline_keyboard: [[{ text: cfg.btn || DEF.btn, url: cfg.twizz }]] } : undefined;
  async function sendTeaser(c, cfg, u, once) {   // l'extrait lui-même ; en mode « une seule fois », il est effacé à la fin de la vidéo
    const kb = once ? undefined : twizzKb(cfg), cap = once ? "" : fill(cfg.reward, c, cfg, u), t = cfg.teaser, fp = t && path.join(DIR, t.file); let m;
    if (t && (t.file_id || fs.existsSync(fp))) { const vid = /^video\//.test(t.type), method = vid ? "sendVideo" : "sendPhoto", field = vid ? "video" : "photo";
      const base = { chat_id: u.user_id, ...(cap ? { caption: cap } : {}), protect_content: true, ...(kb ? { reply_markup: kb } : {}), ...(vid ? { supports_streaming: true, ...vidExtra(t, fp) } : {}) };
      m = t.file_id ? await tg(c, method, { ...base, [field]: t.file_id }) : await tg(c, method, base, { field, path: fp, name: t.name || (vid ? "teaser.mp4" : "teaser.jpg"), type: t.type });
      const fid = vid ? m.video && m.video.file_id : m.photo && m.photo.length && m.photo[m.photo.length - 1].file_id;
      if (fid && !t.file_id) { const cur = cfgOf(c.id); if (cur.teaser && cur.teaser.file === t.file) { Object.assign(cur.teaser, { file_id: fid, w: t.w, h: t.h }); S.set("tg_cfg:" + c.id, cur); } }
      if (once) db.prepare("INSERT INTO tg_del (cid, chat, msg, at) VALUES (?,?,?,?)").run(c.id, u.user_id, m.message_id, now() + ((vid ? (t.dur || 10) : 10) + (+cfg.onceExtra || 0)) * 1e3); }
    else m = await tg(c, "sendMessage", { chat_id: u.user_id, text: fill(cfg.reward, c, cfg, u), protect_content: true, reply_markup: twizzKb(cfg) });
    return m;
  }
  async function reward(c, cfg, u, force) {
    if (u.rewarded_at && !force) return;
    if (!force) db.prepare("UPDATE tg_users SET rewarded_at = ? WHERE cid = ? AND user_id = ? AND rewarded_at IS NULL").run(now(), c.id, u.user_id);
    try {
      if (cfg.once && cfg.teaser) { if (force) upd(c.id, u.user_id, { seen_at: null });
        await tg(c, "sendMessage", { chat_id: u.user_id, text: fill(cfg.onceText, c, cfg, u), reply_markup: { inline_keyboard: [[{ text: cfg.onceBtn || DEF.onceBtn, callback_data: "see" }]] } }); }
      else await sendTeaser(c, cfg, u, false);
      if (!force) log(c.id, "reward", `${u.name || "Un abonné"} a débloqué son extrait (${cfg.need} amis)`);
    } catch (e) { if (force) throw e; upd(c.id, u.user_id, { rewarded_at: null }); log(c.id, "error", "Envoi de l'extrait : " + e.message); if (e.status === 403) upd(c.id, u.user_id, { blocked: 1 }); }
  }
  // extraits à effacer : à l'heure dite, le robot supprime la vidéo et laisse le bouton vers Twizz
  let delBusy = false;
  async function delScan() { if (delBusy) return; delBusy = true;
    try { const L = db.prepare("SELECT * FROM tg_del WHERE at <= ? ORDER BY at LIMIT 30").all(now());
      for (const d of L) { db.prepare("DELETE FROM tg_del WHERE id = ?").run(d.id); const c = creators().find(x => x.id === d.cid); if (!c) continue; const cfg = cfgOf(c.id);
        try { await tg(c, "deleteMessage", { chat_id: d.chat, message_id: d.msg }); } catch (e) {}
        await send(c, d.chat, fill(cfg.afterText, c, cfg, userOf(c.id, d.chat)), { reply_markup: twizzKb(cfg) }); } }
    catch (e) { console.error("Telegram effacement", e.message); } finally { delBusy = false; } }
  if (!process.env.TG_OFF) setInterval(delScan, 2000).unref();
  async function maybeReward(c, cfg, uid) { const u = userOf(c.id, uid); if (!u || u.rewarded_at) return; const n = pointsOf(c.id, uid); upd(c.id, uid, { points: n });
    if (n < cfg.need) return false; if (inChan(u)) { await reward(c, cfg, u); return true; }
    if (!u.blocked) await send(c, uid, `🎁 Tu as tes ${cfg.need} amis ! Rejoins le canal pour recevoir ton extrait.`, { reply_markup: joinKb(cfg) }); return true; }
  async function count(c, cfg, f) {   // un ami est validé : point pour son parrain, extrait s'il a le compte
    upd(c.id, f.user_id, { ref_status: "counted", counted_at: now() }); const inv = userOf(c.id, f.inviter_id); if (!inv) return;
    const done = await maybeReward(c, cfg, inv.user_id), n = pointsOf(c.id, inv.user_id);
    if (!done && !inv.rewarded_at && !inv.blocked) await send(c, inv.user_id, `✅ ${f.name || "Ton ami"} est validé : ${n} sur ${cfg.need}.${cfg.need - n > 0 ? ` Plus que ${cfg.need - n}.` : ""}`);
  }
  async function joined(c, cfg, u, tell) {   // l'abonné vient d'entrer dans le canal
    if (inChan(u)) return; upd(c.id, u.user_id, { joined_at: now(), left_at: null }); u = userOf(c.id, u.user_id);
    if (u.inviter_id && !u.ref_status) { upd(c.id, u.user_id, { ref_status: "pending", ref_at: now() }); const inv = userOf(c.id, u.inviter_id);
      if (!(cfg.hold > 0)) await count(c, cfg, u);
      else if (inv && !inv.rewarded_at && !inv.blocked) await send(c, inv.user_id, `🎉 ${u.name || "Un ami"} a rejoint le canal grâce à toi. Il sera validé dans ${cfg.hold} h s'il y reste.`); }
    if (pointsOf(c.id, u.user_id) >= cfg.need && !u.rewarded_at) return reward(c, cfg, u);
    if (tell && !u.blocked) await mission(c, cfg, u);
  }
  const IN = ["member", "administrator", "creator"], isIn = m => IN.includes(m.status) || (m.status === "restricted" && m.is_member);
  async function member(c, cfg, up) {
    if (!cfg.chat || up.chat.id !== cfg.chat.id) return; const who = up.new_chat_member.user, uid = who.id, was = isIn(up.old_chat_member), is = isIn(up.new_chat_member);
    if (who.is_bot || was === is) return; const u = userOf(c.id, uid);
    if (is) { if (u) return joined(c, cfg, u, true);
      db.prepare("INSERT OR IGNORE INTO tg_joins (cid, user_id, name, joined_at, status) VALUES (?,?,?,?, 'direct')").run(c.id, uid, str(who.first_name || who.username || "").slice(0, 60), now()); return; }   // entré sans passer par le robot
    if (!u) return void db.prepare("INSERT OR IGNORE INTO tg_joins (cid, user_id, name, left_at, status) VALUES (?,?,?,?, 'old')").run(c.id, uid, str(who.first_name || who.username || "").slice(0, 60), now());   // ancien abonné qui part : son retour ne comptera pas
    upd(c.id, uid, { left_at: now() });
    if (u.ref_status === "pending") upd(c.id, uid, { ref_status: "left" });
    else if (u.ref_status === "counted" && u.inviter_id) { const inv = userOf(c.id, u.inviter_id); if (inv && !inv.rewarded_at) { upd(c.id, uid, { ref_status: "left" }); upd(c.id, inv.user_id, { points: pointsOf(c.id, inv.user_id) }); } }
  }
  async function handle(c, up) {
    const cfg = cfgOf(c.id);
    if (up.my_chat_member) { const m = up.my_chat_member, ch = m.chat; if (ch.type === "private") return;
      const st = stOf(c.id), L = (st.chats || []).filter(x => x.id !== ch.id);
      if (m.new_chat_member.status === "administrator") L.push({ id: ch.id, title: str(ch.title), username: str(ch.username), type: ch.type, invite: !!m.new_chat_member.can_invite_users });
      st.chats = L.slice(-12); S.set("tg_state:" + c.id, st); return; }
    if (up.chat_member) return cfg.on ? member(c, cfg, up.chat_member) : null;
    if (up.callback_query) { const q = up.callback_query, u = userOf(c.id, q.from.id); let note = "";
      if (q.data === "see") { if (!u || !u.rewarded_at && !(q.message && q.message.chat)) return tg(c, "answerCallbackQuery", { callback_query_id: q.id }).catch(() => {});
        if (u.seen_at) { tg(c, "answerCallbackQuery", { callback_query_id: q.id, text: "Tu as déjà vu ton extrait. La suite est sur Twizz 👇", show_alert: true }).catch(() => {}); return send(c, u.user_id, fill(cfg.afterText, c, cfg, u), { reply_markup: twizzKb(cfg) }); }
        upd(c.id, u.user_id, { seen_at: now() }); tg(c, "answerCallbackQuery", { callback_query_id: q.id }).catch(() => {});
        if (q.message) tg(c, "editMessageReplyMarkup", { chat_id: u.user_id, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});
        try { await sendTeaser(c, cfg, u, true); } catch (e) { upd(c.id, u.user_id, { seen_at: null }); log(c.id, "error", "Envoi de l'extrait : " + e.message); } return; }
      if (u && cfg.on && cfg.chat && q.data === "chk" && !inChan(u)) { let ok = false; try { ok = isIn(await tg(c, "getChatMember", { chat_id: cfg.chat.id, user_id: q.from.id })); } catch (e) {}
        if (ok) { tg(c, "answerCallbackQuery", { callback_query_id: q.id }).catch(() => {}); return joined(c, cfg, u, true); } note = "Tu n'es pas encore dans le canal. Rejoins-le, puis réessaie."; }
      tg(c, "answerCallbackQuery", { callback_query_id: q.id, ...(note ? { text: note, show_alert: true } : {}) }).catch(() => {});
      if (note) return; if (u && cfg.on) return mission(c, cfg, u); return start(c, cfg, q.from, ""); }
    const m = up.message; if (m && m.chat && m.chat.type === "private" && m.from && !m.from.is_bot) return start(c, cfg, m.from, (/^\/start(?:@\w+)?\s+(\S+)/.exec(str(m.text)) || [])[1] || "", true);
  }

  /* ---------- écoute : une boucle par robot ---------- */
  const RUN = new Map();
  async function loop(c, run) {
    try { await tg(c, "deleteWebhook", {}); } catch (e) {}
    try { const me = await tg(c, "getMe", {}), st = stOf(c.id); st.me = { id: me.id, username: me.username, name: me.first_name }; S.set("tg_state:" + c.id, st); } catch (e) {}
    while (run.on) {
      const st = stOf(c.id);
      try {
        const ups = await tg(c, "getUpdates", { offset: st.offset || 0, timeout: 25, allowed_updates: ["message", "callback_query", "chat_member", "my_chat_member"] });
        for (const up of ups) { try { await handle(c, up); } catch (e) { log(c.id, "error", e.message); }
          const s2 = stOf(c.id); s2.offset = up.update_id + 1; s2.at = now(); s2.err = null; S.set("tg_state:" + c.id, s2); }
        if (!ups.length) { const s2 = stOf(c.id); if (s2.err || !s2.at || now() - s2.at > 60e3) { s2.err = null; s2.at = now(); S.set("tg_state:" + c.id, s2); } }
      } catch (e) { const s2 = stOf(c.id); s2.err = e.message; s2.at = now(); S.set("tg_state:" + c.id, s2); await sleep(e.status === 409 ? 30e3 : (e.retry ? e.retry * 1e3 : 8e3)); }
    }
  }
  function supervise() {
    const L = creators();
    L.forEach(c => { const want = !!tokenOf(c), cur = RUN.get(c.id);   // le robot écoute dès que sa clé existe : il repère ainsi les canaux où on l'ajoute
      if (want && !cur) { const run = { on: true }; RUN.set(c.id, run); loop(c, run).catch(e => console.error("Telegram boucle", e.message)).finally(() => { if (RUN.get(c.id) === run) RUN.delete(c.id); }); }
      else if (!want && cur) { cur.on = false; RUN.delete(c.id); } });
  }
  // amis en attente : validés s'ils sont toujours dans le canal après le délai ; et deux relances au plus par abonné
  let holdBusy = false;
  async function holdScan() {
    if (holdBusy) return; holdBusy = true;
    try { for (const c of creators()) { const cfg = cfgOf(c.id); if (!cfg.on || !cfg.chat || !tokenOf(c)) continue;
      const L = db.prepare("SELECT * FROM tg_users WHERE cid = ? AND ref_status = 'pending' AND ref_at <= ? ORDER BY ref_at LIMIT 40").all(c.id, now() - cfg.hold * 3600e3);
      for (const f of L) { try { const m = await tg(c, "getChatMember", { chat_id: cfg.chat.id, user_id: f.user_id });
          if (isIn(m)) await count(c, cfg, f); else upd(c.id, f.user_id, { ref_status: "left", left_at: now() }); }
        catch (e) { log(c.id, "error", "Vérification d'un ami : " + e.message); } await sleep(150); }
      if (!cfg.nudge) continue;
      const A = db.prepare("SELECT * FROM tg_users WHERE cid = ? AND blocked = 0 AND joined_at IS NULL AND nudge1_at IS NULL AND started_at <= ? AND started_at > ? LIMIT 20").all(c.id, now() - 3 * 3600e3, now() - 3 * 864e5);
      for (const u of A) { upd(c.id, u.user_id, { nudge1_at: now() }); await send(c, u.user_id, `👀 Tu n'as pas encore rejoint le canal de ${nameOf(c)}. C'est la première étape pour débloquer ton extrait.`, { reply_markup: joinKb(cfg) }); await sleep(200); }
      const B = db.prepare("SELECT * FROM tg_users WHERE cid = ? AND blocked = 0 AND joined_at IS NOT NULL AND left_at IS NULL AND rewarded_at IS NULL AND nudge2_at IS NULL AND joined_at <= ? AND joined_at > ? LIMIT 20").all(c.id, now() - 48 * 3600e3, now() - 10 * 864e5);
      for (const u of B) { upd(c.id, u.user_id, { nudge2_at: now() }); const n = pointsOf(c.id, u.user_id), link = myLink(c.id, u);
        await send(c, u.user_id, `🔓 Il te manque ${Math.max(1, cfg.need - n)} ami${cfg.need - n > 1 ? "s" : ""} pour débloquer l'extrait de ${nameOf(c)}. Envoie ton lien perso 👇`, { reply_markup: shareKb(c, link) }); await sleep(200); } } }
    finally { holdBusy = false; }
  }
  if (!process.env.TG_OFF) { setTimeout(() => normalizeAll(), 5e3).unref(); setTimeout(supervise, 8e3).unref(); setInterval(supervise, 30e3).unref(); setInterval(() => holdScan().catch(() => {}), (+process.env.TG_HOLD_SCAN || 300) * 1e3).unref(); }

  /* ---------- la page Trafic du fondateur ---------- */
  const pday = ms => new Date(ms).toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
  const SRC = [["tiktok", "TikTok"], ["insta", "Instagram"], ["snap", "Snapchat"], ["autre", "Autre"]];
  let LASTN = 7;   // période choisie sur la page (un seul fondateur)
  function summary(c, N = LASTN) {
    const cfg = cfgOf(c.id), st = stOf(c.id), q = (s, ...a) => db.prepare(s).get(c.id, ...a).n;
    const days = [...Array(N)].map((_, i) => pday(now() - (N - 1 - i) * 864e5)), per = Object.fromEntries(days.map(d => [d, { ref: 0, bot: 0, direct: 0 }]));
    db.prepare("SELECT joined_at, inviter_id, old FROM tg_users WHERE cid = ? AND joined_at >= ? AND old = 0").all(c.id, now() - (N + 1) * 864e5).forEach(r => { const d = per[pday(r.joined_at)]; if (d) d[r.inviter_id ? "ref" : "bot"]++; });
    db.prepare("SELECT joined_at FROM tg_joins WHERE cid = ? AND joined_at >= ? AND status = 'direct'").all(c.id, now() - (N + 1) * 864e5).forEach(r => { const d = per[pday(r.joined_at)]; if (d) d.direct++; });
    const bySrc = Object.fromEntries(db.prepare("SELECT COALESCE(src, 'direct') src, COUNT(*) n, SUM(CASE WHEN joined_at IS NOT NULL THEN 1 ELSE 0 END) j FROM tg_users WHERE cid = ? GROUP BY 1").all(c.id).map(r => [r.src, r]));
    const from = now() - N * 864e5, prev = from - N * 864e5, pj = (a, b) => q("SELECT COUNT(*) n FROM tg_users WHERE cid = ? AND old = 0 AND joined_at >= ? AND joined_at < ?", a, b);
    const pSrc = Object.fromEntries(db.prepare("SELECT COALESCE(src, 'direct') src, COUNT(*) n, SUM(CASE WHEN joined_at IS NOT NULL THEN 1 ELSE 0 END) j FROM tg_users WHERE cid = ? AND started_at >= ? GROUP BY 1").all(c.id, from).map(r => [r.src, r]));
    const period = { days: N, opened: q("SELECT COUNT(*) n FROM tg_users WHERE cid = ? AND started_at >= ?", from), joined: pj(from, now() + 1), joinedPrev: pj(prev, from),
      inviters: q("SELECT COUNT(DISTINCT inviter_id) n FROM tg_users WHERE cid = ? AND inviter_id IS NOT NULL AND joined_at >= ?", from), valid: q("SELECT COUNT(*) n FROM tg_users WHERE cid = ? AND ref_status = 'counted' AND counted_at >= ?", from),
      unlocked: q("SELECT COUNT(*) n FROM tg_users WHERE cid = ? AND rewarded_at >= ?", from), src: SRC.map(([k, l]) => ({ key: k, label: l, starts: (pSrc[k] || {}).n || 0, joined: (pSrc[k] || {}).j || 0 })) };
    const known = new Set([...SRC.map(x => x[0]), "ami", "canal", "direct"]), extra = Object.keys(bySrc).filter(k => !known.has(k)).map(k => [k, k]);
    return { id: c.id, name: nameOf(c), varName: varName(c), hasToken: !!tokenOf(c), running: RUN.has(c.id), cfg: { ...cfg, imgs: undefined, teaser: cfg.teaser ? { name: cfg.teaser.name, type: cfg.teaser.type, size: cfg.teaser.size } : null },
      photoAt: st.photoAt || null, bot: st.me, profile: st.profile || null, imgs: Object.fromEntries(Object.entries(cfg.imgs || {}).filter(([, v]) => v).map(([k, v]) => [k, { name: v.name, size: v.size, video: /^video\//.test(v.type) }])), chats: st.chats || [], err: st.err, seenAt: st.at,
      links: st.me ? [...SRC, ...extra].map(([k, l]) => ({ key: k, label: l, url: `https://t.me/${st.me.username}?start=${k}`, starts: (bySrc[k] || {}).n || 0, joined: (bySrc[k] || {}).j || 0 })) : [],
      stats: { users: q("SELECT COUNT(*) n FROM tg_users WHERE cid = ?"), inChan: q("SELECT COUNT(*) n FROM tg_users WHERE cid = ? AND joined_at IS NOT NULL AND left_at IS NULL"), pending: q("SELECT COUNT(*) n FROM tg_users WHERE cid = ? AND ref_status = 'pending'"), counted: q("SELECT COUNT(*) n FROM tg_users WHERE cid = ? AND ref_status = 'counted'"),
        left: q("SELECT COUNT(*) n FROM tg_users WHERE cid = ? AND ref_status = 'left'"), friends: (bySrc.ami || {}).n || 0, friendsOld: q("SELECT COUNT(*) n FROM tg_users WHERE cid = ? AND src = 'ami' AND old = 1"), friendsNew: q("SELECT COUNT(*) n FROM tg_users WHERE cid = ? AND src = 'ami' AND old = 0"), friendsNewIn: q("SELECT COUNT(*) n FROM tg_users WHERE cid = ? AND src = 'ami' AND old = 0 AND joined_at IS NOT NULL"), friendsNoInv: q("SELECT COUNT(*) n FROM tg_users WHERE cid = ? AND src = 'ami' AND inviter_id IS NULL"), sharers: q("SELECT COUNT(DISTINCT COALESCE(via, inviter_id)) n FROM tg_users WHERE cid = ? AND src = 'ami' AND COALESCE(via, inviter_id) IS NOT NULL"), blocked: q("SELECT COUNT(*) n FROM tg_users WHERE cid = ? AND blocked = 1"), oldUsers: q("SELECT COUNT(*) n FROM tg_users WHERE cid = ? AND old = 1"), fromChan: (bySrc.canal || {}).n || 0, rewards: q("SELECT COUNT(*) n FROM tg_users WHERE cid = ? AND rewarded_at IS NOT NULL"),
        days: days.map(d => ({ d, ...per[d], all: per[d].ref + per[d].bot + per[d].direct })) },
      period,
      top: db.prepare("SELECT u.name, u.username, u.rewarded_at, (SELECT COUNT(*) FROM tg_users f WHERE f.cid = u.cid AND f.inviter_id = u.user_id AND f.ref_status = 'counted') n, (SELECT COUNT(*) FROM tg_users f WHERE f.cid = u.cid AND f.inviter_id = u.user_id AND f.ref_status = 'pending') w FROM tg_users u WHERE u.cid = ? ORDER BY n DESC, w DESC, u.started_at LIMIT 8").all(c.id).filter(r => r.n || r.w),
      log: db.prepare("SELECT at, kind, text FROM tg_log WHERE cid = ? ORDER BY id DESC LIMIT 12").all(c.id) };
  }
  const okC = cid => { const c = creators().find(x => x.id === cid); if (!c) throw fail("Modèle inconnue"); return c; };
  app.get("/api/tg", auth, founder, wrap(async req => { if ([7, 14, 30].includes(+req.query.days)) LASTN = +req.query.days; return { models: creators().map(c => summary(c)) }; }));
  // connexion : vérifie la clé, lit le nom du robot, et retrouve le canal donné (@nom) ou choisi
  app.post("/api/tg/:cid/connect", auth, founder, wrap(async req => {
    const c = okC(req.params.cid), me = await tg(c, "getMe", {}), st = stOf(c.id); st.me = { id: me.id, username: me.username, name: me.first_name }; st.err = null; S.set("tg_state:" + c.id, st);
    const cfg = cfgOf(c.id), want = str(req.body && req.body.chat).trim();
    if (want) { const ref = /^-?\d+$/.test(want) ? +want : "@" + want.replace(/^https?:\/\/t\.me\//i, "").replace(/^@/, "").split(/[/?]/)[0];
      const ch = await tg(c, "getChat", { chat_id: ref }), adm = await tg(c, "getChatMember", { chat_id: ch.id, user_id: me.id });
      if (adm.status !== "administrator") throw fail(`Le robot @${me.username} n'est pas administrateur de « ${ch.title} » : ajoute-le comme administrateur du canal`);
      let link = ""; if (!ch.username) { if (!adm.can_invite_users) throw fail("Ce canal est privé : donne au robot le droit « Ajouter des abonnés » pour qu'il puisse créer le lien d'entrée");
        link = (cfg.chat && cfg.chat.id === ch.id && cfg.chat.link) || (await tg(c, "createChatInviteLink", { chat_id: ch.id, name: "Robot parrainage" })).invite_link; }
      cfg.chat = { id: ch.id, title: str(ch.title), username: str(ch.username), type: ch.type, link }; S.set("tg_cfg:" + c.id, cfg); log(c.id, "info", `Canal relié : ${ch.title}`); }
    return summary(c);
  }));
  app.put("/api/tg/:cid", auth, founder, wrap(async req => {
    const c = okC(req.params.cid), b = req.body || {}, cfg = cfgOf(c.id), T = (k, n) => { if (typeof b[k] === "string") cfg[k] = b[k].trim().slice(0, n); };
    if (typeof b.on === "boolean") { if (b.on && !tokenOf(c)) throw fail(`Ajoute d'abord la variable ${varName(c)} dans Railway`); if (b.on && !cfg.chat) throw fail("Relie d'abord le canal"); cfg.on = b.on; }
    if (b.need != null) cfg.need = Math.min(50, Math.max(1, Math.round(+b.need) || 3)); if (b.hold != null) cfg.hold = Math.min(168, Math.max(0, Math.round(+b.hold) || 0));
    if (typeof b.nudge === "boolean") cfg.nudge = b.nudge; if (typeof b.once === "boolean") cfg.once = b.once; if (b.onceExtra != null) cfg.onceExtra = Math.min(120, Math.max(0, Math.round(+b.onceExtra) || 0)); T("onceText", 500); T("onceBtn", 40); T("afterText", 500); T("btn", 40); T("welcome", 900); T("reward", 900); T("announce", 900); T("annBtn", 40); T("joinBtn", 40); T("doneBtn", 40); T("shareBtn", 40); T("copyBtn", 40); T("statBtn", 40); T("share", 400); T("step1", 200); T("step2", 200); T("invite", 400); T("hint", 300);
    for (const k of ["joinBtn", "doneBtn", "shareBtn"]) if (!cfg[k]) cfg[k] = DEF[k];   // ces trois-là ne se retirent pas : vidés, ils reprennent leur texte d'origine
    if (typeof b.twizz === "string") { const u = b.twizz.trim(); if (u && !/^https:\/\/(www\.)?twizz\.com\//i.test(u)) throw fail("Le lien doit commencer par https://www.twizz.com/"); cfg.twizz = u.slice(0, 300); }
    S.set("tg_cfg:" + c.id, cfg); supervise(); return summary(c);
  }));
  // réception d'un fichier (corps brut) dans le dossier du robot
  function upload(req, res, accept, max, tooBig, done) {
    let c; try { c = okC(req.params.cid); } catch (e) { return res.status(400).json({ error: e.message }); }
    const type = str(req.get("content-type")).split(";")[0], name = decodeURIComponent(str(req.get("x-file-name") || "fichier")).slice(0, 120);
    if (!accept.test(type)) return res.status(400).json({ error: "Format refusé : " + (accept.source.includes("video") ? "envoie une vidéo MP4 ou une photo JPG/PNG" : "envoie une photo JPG ou PNG") });
    const file = `${c.id}-${Date.now()}${/^video/.test(type) ? ".mp4" : type === "image/png" ? ".png" : ".jpg"}`, fp = path.join(DIR, file), out = fs.createWriteStream(fp); let size = 0, dead = false;
    const bad = m => { if (dead) return; dead = true; out.destroy(); fs.rm(fp, { force: true }, () => {}); res.status(400).json({ error: m }); };
    req.on("data", d => { size += d.length; if (size > max) { req.unpipe(out); req.resume(); bad(tooBig); } });
    out.on("error", e => bad("Écriture impossible : " + e.message)); req.pipe(out);
    out.on("finish", () => { if (dead) return; Promise.resolve(done(c, { file, name, type, size }, fp)).then(r => res.json(r || summary(c))).catch(e => { fs.rm(fp, { force: true }, () => {}); res.status(400).json({ error: e.message || "Erreur" }); }); });
  }
  const dropFile = f => { if (f && f.file) fs.rm(path.join(DIR, f.file), { force: true }, () => {}); };
  // l'extrait envoyé en récompense (photo ou vidéo, 45 Mo au plus : limite de Telegram pour un robot)
  app.post("/api/tg/:cid/teaser", auth, founder, (req, res) => upload(req, res, /^(video\/mp4|video\/quicktime|image\/jpeg|image\/png)$/, 45e6, "Fichier trop lourd : 45 Mo au plus pour un envoi par robot Telegram",
    async (c, f) => { await normalize(c.id, f); const cfg = cfgOf(c.id); dropFile(cfg.teaser); cfg.teaser = f; S.set("tg_cfg:" + c.id, cfg); }));
  // la photo d'un message du robot : accueil (en privé) ou annonce (dans le canal)
  const SLOTS = ["welcome", "announce"];
  app.post("/api/tg/:cid/img/:slot", auth, founder, (req, res) => { if (!SLOTS.includes(req.params.slot)) return res.status(400).json({ error: "Message inconnu" });
    upload(req, res, /^(video\/mp4|video\/quicktime|image\/jpeg|image\/png)$/, 45e6, "Fichier trop lourd : 45 Mo au plus", async (c, f) => { await normalize(c.id, f); const cfg = cfgOf(c.id); cfg.imgs = cfg.imgs || {}; dropFile(cfg.imgs[req.params.slot]); cfg.imgs[req.params.slot] = f; S.set("tg_cfg:" + c.id, cfg); }); });
  app.delete("/api/tg/:cid/img/:slot", auth, founder, wrap(async req => { const c = okC(req.params.cid), cfg = cfgOf(c.id); if (cfg.imgs) { dropFile(cfg.imgs[req.params.slot]); delete cfg.imgs[req.params.slot]; S.set("tg_cfg:" + c.id, cfg); } return summary(c); }));
  // l'apparence du robot sur Telegram : nom, phrase du profil, texte avant « Démarrer », photo de profil
  async function readProfile(c) { const st = stOf(c.id), g = async (m, k) => { try { return str((await tg(c, m, {}))[k]); } catch (e) { return ""; } };
    st.profile = { name: await g("getMyName", "name"), about: await g("getMyShortDescription", "short_description"), description: await g("getMyDescription", "description") }; S.set("tg_state:" + c.id, st); return st.profile; }
  app.get("/api/tg/:cid/bot", auth, founder, wrap(async req => { const c = okC(req.params.cid); await readProfile(c); return summary(c); }));
  app.put("/api/tg/:cid/bot", auth, founder, wrap(async req => {
    const c = okC(req.params.cid), b = req.body || {}, cur = stOf(c.id).profile || await readProfile(c);
    if (typeof b.name === "string" && b.name.trim() && b.name.trim() !== cur.name) await tg(c, "setMyName", { name: b.name.trim().slice(0, 64) });
    if (typeof b.about === "string" && b.about.trim() !== cur.about) await tg(c, "setMyShortDescription", { short_description: b.about.trim().slice(0, 120) });
    if (typeof b.description === "string" && b.description.trim() !== cur.description) await tg(c, "setMyDescription", { description: b.description.trim().slice(0, 512) });
    await readProfile(c); try { const me = await tg(c, "getMe", {}), st = stOf(c.id); st.me = { id: me.id, username: me.username, name: me.first_name }; S.set("tg_state:" + c.id, st); } catch (e) {} return summary(c);
  }));
  app.post("/api/tg/:cid/bot/photo", auth, founder, (req, res) => upload(req, res, /^image\/(jpeg|png)$/, 9e6, "Photo trop lourde : 9 Mo au plus", async (c, f, fp) => {
    try { await tg(c, "setMyProfilePhoto", { photo: { type: "static", photo: "attach://pic" } }, { field: "pic", path: fp, name: f.name, type: f.type }); }
    finally { fs.rm(fp, { force: true }, () => {}); }
    const st = stOf(c.id); st.photoAt = now(); S.set("tg_state:" + c.id, st); log(c.id, "info", "Photo de profil du robot changée"); }));
  app.delete("/api/tg/:cid/teaser", auth, founder, wrap(async req => { const c = okC(req.params.cid), cfg = cfgOf(c.id); dropFile(cfg.teaser); cfg.teaser = null; S.set("tg_cfg:" + c.id, cfg); return summary(c); }));
  // le message d'annonce dans le canal, épinglé si le robot en a le droit
  app.post("/api/tg/:cid/announce", auth, founder, wrap(async req => {
    const c = okC(req.params.cid), cfg = cfgOf(c.id), st = stOf(c.id); if (!cfg.chat) throw fail("Relie d'abord le canal"); if (!st.me) throw fail("Teste d'abord la connexion du robot");
    const m = await say(c, cfg.chat.id, "announce", fill(cfg.announce, c, cfg), { reply_markup: { inline_keyboard: [[{ text: cfg.annBtn || DEF.annBtn, url: `https://t.me/${st.me.username}?start=canal` }]] } });
    if (!m) throw fail("Le robot n'a pas pu publier dans le canal : vérifie qu'il a le droit de publier des messages");
    let pinned = false; if (!(req.body && req.body.pin === false)) { try { await tg(c, "pinChatMessage", { chat_id: cfg.chat.id, message_id: m.message_id, disable_notification: true }); pinned = true; } catch (e) {} }
    log(c.id, "info", "Annonce publiée dans le canal" + (pinned ? " et épinglée" : "")); return { ok: true, pinned, ...summary(c) };
  }));
  // aperçu : le fondateur reçoit l'extrait sur son propre Telegram (il doit avoir démarré le robot)
  app.post("/api/tg/:cid/preview", auth, founder, wrap(async req => {
    const c = okC(req.params.cid), cfg = cfgOf(c.id), who = str(req.body && req.body.username).replace(/^@/, "").toLowerCase(); if (!who) throw fail("Donne ton pseudo Telegram");
    const u = db.prepare("SELECT * FROM tg_users WHERE cid = ? AND LOWER(username) = ?").get(c.id, who); if (!u) throw fail(`Ce pseudo n'a pas encore écrit au robot : sur Telegram, ouvre @${(stOf(c.id).me || {}).username || "ton robot"} avec le compte @${who}, appuie sur Démarrer (ou envoie-lui un message), puis réessaie`);
    if (req.body && req.body.what === "welcome") { await say(c, u.user_id, "welcome", [fill(cfg.welcome, c, cfg, u), steps(c, cfg, u), fill(cfg.hint, c, cfg, u)].filter(Boolean).join("\n\n"), cfg.chat ? { reply_markup: joinKb(cfg) } : {}, true); return { ok: true }; }
    if (req.body && req.body.what === "invite") { const link = myLink(c.id, u); await tg(c, "sendMessage", { chat_id: u.user_id, text: ["✅ Tu es dans le canal.", fill(cfg.invite, c, cfg, u, { reste: cfg.need }), `Amis validés : 0 sur ${cfg.need}`].join("\n\n"), reply_markup: shareKb(c, link) }); return { ok: true }; }
    await reward(c, cfg, u, true); return { ok: true };
  }));
  return { supervise, holdScan };
};
