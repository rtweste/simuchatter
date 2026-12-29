// L'Univers : un monde que le fondateur regarde naître. Un seul univers, gardé ici ; il n'avance que lorsqu'il est ouvert.
const path = require("path"), fs = require("fs"), express = require("express"), crypto = require("crypto");
module.exports = function mount(app, db, auth) {
  db.exec("CREATE TABLE IF NOT EXISTS univers (user_id INTEGER PRIMARY KEY, etat TEXT, maj INTEGER)");
  const DIR = path.join(__dirname, "univers"), ouvert = req => !!(app.locals.ileOf && app.locals.ileOf(req));
  // l'empreinte des fichiers : quand elle change, la page ouverte va chercher la nouvelle partie toute seule
  const emp = f => crypto.createHash("sha1").update(f.map(n => fs.readFileSync(path.join(DIR, n))).join("\n")).digest("hex").slice(0, 10), l = fs.readdirSync(DIR, { recursive: true }).filter(n => /\.(js|html)$/.test(n)).sort();
  const V = { v: emp(l.filter(n => !["son.js", "coquille.js", "index.html"].includes(n))), s: emp(["son.js"]), mot: "" }; try { V.mot = JSON.parse(fs.readFileSync(path.join(DIR, "chantier.json"), "utf8")).mot || ""; } catch (e) {}
  const moi = (req, res, next) => (ouvert(req) ? next() : res.status(403).json({ error: "L'univers n'est pas ouvert à ce compte" }));
  const porte = (req, res, next) => { if (!req.cookies.tok) return res.redirect(302, "/"); auth(req, res, () => (ouvert(req) ? next() : res.redirect(302, "/home"))); };
  app.get("/univers", (req, res, next) => (req.path.endsWith("/") ? next() : res.redirect(302, "/univers/")));
  app.get(["/univers/", "/univers/index.html"], porte, (req, res) => res.set("Cache-Control", "no-cache").sendFile(path.join(DIR, "index.html")));
  app.use("/univers", auth, moi, express.static(DIR, { index: false, setHeaders: r => r.set("Cache-Control", "private, no-cache") }));
  // le direct : tant que la page est ouverte, on lit ce que Claude écrit sur la branche « direct » du dépôt
  const DEPOT = "rtweste/simuchatter"; let vu = 0, tourne = false, sha = "", freine = 0;
  const releve = async () => { const o = () => ({ signal: AbortSignal.timeout(6000), headers: { "User-Agent": "git/2.40 univers" } }), r = await fetch(`https://github.com/${DEPOT}.git/info/refs?service=git-upload-pack`, o()); if (!r.ok) throw Error(r.status); const m = /([0-9a-f]{40}) refs\/heads\/direct\n/.exec(await r.text()); if (!m || m[1] === sha) return;
    const q = await fetch(`https://raw.githubusercontent.com/${DEPOT}/${m[1]}/direct.json`, o()); if (!q.ok) throw Error(q.status); const j = await q.json(); sha = m[1]; V.mot = String(j.m || "").slice(0, 90); V.p = Math.max(0, Math.min(100, +j.p || 0)); V.t = Math.min(Date.now(), +j.t || Date.now()); };
  const suis = async () => { if (tourne) return; tourne = true; while (Date.now() - vu < 8000) { try { await releve(); freine = 0; } catch (e) { freine = Math.min(60000, (freine || 2000) * 2); } await new Promise(f => setTimeout(f, 1000 + freine)); } tourne = false; };
  app.get("/api/univers/version", auth, moi, (req, res, next) => { vu = Date.now(); suis(); next(); });
  app.get("/api/univers/version", auth, moi, (req, res) => res.set("Cache-Control", "no-store").json({ ...V, d: V.t ? Math.round((Date.now() - V.t) / 1000) : null }));
  // la progression affichée en bas : Claude l'écrit avec une clé qui ne sert qu'à ça (seule son empreinte est ici)
  app.get("/api/univers/mot", (req, res) => { const k = crypto.createHash("sha256").update(String(req.query.k || "")).digest("hex"); if (k !== "16d78bbedf87778fee8634b18e06c7bb38b5242280b48a8b9375855b39b1f0f4") return res.status(404).end();
    V.mot = String(req.query.m || "").replace(/[^\p{L}\p{N} .,:;!?'’-]/gu, "").slice(0, 90); V.p = Math.max(0, Math.min(100, +req.query.p || 0)); V.t = Date.now(); res.set("Cache-Control", "no-store").type("text").send("ok " + V.p + " " + V.mot); });
  let diag = null; app.post("/api/univers/diag", auth, moi, express.json({ limit: "8kb" }), (req, res) => { diag = { recu: new Date().toISOString(), ...req.body }; res.json({ ok: true }); });
  app.get("/api/univers/diag", (req, res) => { const k = crypto.createHash("sha256").update(String(req.query.k || "")).digest("hex"); if (k !== "16d78bbedf87778fee8634b18e06c7bb38b5242280b48a8b9375855b39b1f0f4") return res.status(404).end(); res.set("Cache-Control", "no-store").type("text").send(JSON.stringify(diag, null, 1)); });
  app.get("/api/univers", auth, moi, (req, res) => { const r = db.prepare("SELECT etat FROM univers WHERE user_id = ?").get(req.user.id); let etat = null; try { etat = r && r.etat ? JSON.parse(r.etat) : null; } catch (e) {} res.json({ etat }); });
  app.post("/api/univers", auth, moi, express.text({ type: "text/plain", limit: "1mb" }), (req, res) => { let e; try { e = JSON.parse(req.body); } catch (x) {} if (!e || !Number.isFinite(e.graine) || !Number.isFinite(e.ph)) return res.status(400).json({ error: "État illisible" });
    // un seul univers, et il ne revient jamais en arrière
    const r = db.prepare("SELECT etat FROM univers WHERE user_id = ?").get(req.user.id); let a = null; try { a = r && JSON.parse(r.etat); } catch (x) {} if (a && (a.graine !== e.graine || a.ph > e.ph)) return res.status(409).json({ error: "Un autre moment de cet univers est déjà gardé" });
    db.prepare("INSERT INTO univers (user_id, etat, maj) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET etat = excluded.etat, maj = excluded.maj").run(req.user.id, JSON.stringify(e), Date.now()); res.json({ ok: true }); });
};
