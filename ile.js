// L'Île Stellads : le jeu du fondateur. Les vraies ventes nettes y font tomber l'argent, la partie est gardée ici.
// Les fichiers du jeu (dossier ile/) ne sont servis qu'à celui qui joue : ils contiennent des photos.
const path = require("path");
const fs = require("fs");
const express = require("express");
const crypto = require("crypto");

module.exports = function mount(app, db, auth) {
  db.exec(`CREATE TABLE IF NOT EXISTS ile (user_id INTEGER PRIMARY KEY, etat TEXT, sid TEXT, maj INTEGER);
    CREATE TABLE IF NOT EXISTS ile_jours (user_id INTEGER NOT NULL, jour TEXT NOT NULL, etat TEXT NOT NULL, PRIMARY KEY (user_id, jour));`);
  const get = k => { const r = db.prepare("SELECT value FROM settings WHERE key = ?").get(k); return r ? r.value : null; };
  const set = (k, v) => db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(k, String(v));
  // seules les ventes faites après ce moment comptent
  // remise à zéro demandée le 28/12 : l'île repart de rien et compte la journée en cours (de 1 h à 1 h, heure de Paris)
  if (get("ile_raz") !== "1") { const j = new Date(Date.now() - 36e5).toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
    set("ile_t0", Math.min(Date.now(), Date.parse(j + "T01:00:00+01:00"))); db.exec("UPDATE ile SET etat = NULL, sid = NULL"); set("ile_raz", "1"); }
  const T0 = +get("ile_t0"), DIR = path.join(__dirname, "ile"), vrai = req => req.realUser || req.user;
  // l'île est à un seul joueur : le premier fondateur qui l'ouvre. Les autres ne la voient pas.
  const joueur = u => { if (!u || u.rk !== "founder") return false; const j = get("ile_joueur"); return !j || +j === u.id; };
  app.locals.ileOf = req => !req.viewAs && joueur(req.user);
  const moi = (req, res, next) => (!req.viewAs && joueur(vrai(req)) ? next() : res.status(403).json({ error: "L'île n'est pas ouverte à ce compte" }));

  const page = (req, res) => { if (!get("ile_joueur")) set("ile_joueur", req.user.id);
    const h = fs.readFileSync(path.join(DIR, "index.html"), "utf8").replace("<head>", "<head>\n<script>window.__crm=1</script>");
    res.set("Cache-Control", "no-cache").type("html").send(h); };
  // une page demandée sans être connecté ramène à la connexion, au lieu d'un message technique
  const porte = (req, res, next) => { if (!req.cookies.tok) return res.redirect(302, "/"); auth(req, res, () => (!req.viewAs && joueur(req.user) ? next() : res.redirect(302, "/home"))); };
  app.get("/ile", (req, res, next) => (req.path.endsWith("/") ? next() : res.redirect(302, "/ile/")));
  app.get(["/ile/", "/ile/index.html"], porte, page);
  app.use("/ile", auth, moi, express.static(DIR, { index: false, setHeaders: r => r.set("Cache-Control", "private, no-cache") }));

  app.get("/api/ile", auth, moi, (req, res) => { const sid = crypto.randomBytes(12).toString("hex"), r = db.prepare("SELECT etat FROM ile WHERE user_id = ?").get(req.user.id);
    db.prepare("INSERT INTO ile (user_id, sid) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET sid = excluded.sid").run(req.user.id, sid);   // cet onglet prend la main
    let etat = null; try { etat = r && r.etat ? JSON.parse(r.etat) : null; } catch (e) {} res.json({ sid, etat, t0: T0 }); });

  app.post("/api/ile", auth, moi, express.text({ type: "text/plain", limit: "3mb" }), (req, res) => { let b; try { b = JSON.parse(req.body); } catch (e) { return res.status(400).json({ error: "Partie illisible" }); }
    const r = db.prepare("SELECT sid FROM ile WHERE user_id = ?").get(req.user.id); if (!r || !b || b.sid !== r.sid) return res.status(409).json({ error: "L'île est ouverte dans un autre onglet" });
    if (!b.etat || !Array.isArray(b.etat.objs) || !Array.isArray(b.etat.gens)) return res.status(400).json({ error: "Partie incomplète" });
    const t = JSON.stringify(b.etat), j = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
    db.prepare("UPDATE ile SET etat = ?, maj = ? WHERE user_id = ?").run(t, Date.now(), req.user.id);
    // la première partie enregistrée de chaque jour est gardée deux semaines, au cas où
    db.prepare("INSERT OR IGNORE INTO ile_jours (user_id, jour, etat) VALUES (?, ?, ?)").run(req.user.id, j, t);
    db.prepare("DELETE FROM ile_jours WHERE user_id = ? AND jour NOT IN (SELECT jour FROM ile_jours WHERE user_id = ? ORDER BY jour DESC LIMIT 14)").run(req.user.id, req.user.id);
    res.json({ ok: true }); });

  // les ventes nettes, celles de l'accueil : ni remboursées, ni à 0 €
  app.get("/api/ile/ventes", auth, moi, (req, res) => { const d = Math.max(T0, +req.query.depuis || 0); let l = [];
    try { l = db.prepare("SELECT id, ROUND(net, 2) net, at FROM twizz_tx WHERE at >= ? AND refund = 0 AND net > 0 ORDER BY at LIMIT 20000").all(d).map(r => [r.id, r.net, r.at]); } catch (e) {}
    res.json({ l, t0: T0 }); });
};
