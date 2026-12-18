// Agence de chatting (le chatting est confié à une agence extérieure) et partage entre associés.
// - commission de l'agence : un pourcentage du chiffre d'affaires net du chatting (médias privés, d'après Twizz)
// - partage entre associés : moitié de ce qu'il reste chacun, corrigée des frais que chacun a avancés
module.exports = function mount(app, db, auth, admin, ctx) {
  const { compta, log } = ctx;
  db.exec(`CREATE TABLE IF NOT EXISTS partner_expenses (id INTEGER PRIMARY KEY, month TEXT NOT NULL, label TEXT NOT NULL, amount REAL NOT NULL,
    payer TEXT NOT NULL, created_at INTEGER NOT NULL, created_by INTEGER)`);
  const get = (k, d) => { const r = db.prepare("SELECT value FROM settings WHERE key = ?").get(k); return r ? r.value : d; };
  const set = (k, v) => db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(k, String(v));
  const pct = () => { const v = Number(get("agency_pct", "18")); return Number.isFinite(v) && v >= 0 && v <= 60 ? v : 18; };
  const names = me => { try { const n = JSON.parse(get("partners", "null")); if (Array.isArray(n) && n.length === 2) return n; } catch (e) {} return [(me && (me.name || me.username)) || "Moi", "Associé"]; };
  const r2 = x => Math.round(x * 100) / 100;
  const founder = (req, res, next) => ((req.realUser || req.user).rk === "founder" ? next() : res.status(403).json({ error: "Réservé au fondateur" }));
  const monthOk = m => /^\d{4}-\d{2}$/.test(m || "") ? m : compta.parisDate(Date.now()).slice(0, 7);

  function agencyOf(mkey) {
    const C = compta.computeMonth(mkey), p = pct();
    const models = C.models.map(m => ({ id: m.id, name: m.name, net: m.net, chatNet: m.chatNet, chatCount: m.chatCount, creatorPay: m.creatorPay,
      commission: r2(m.chatNet * p / 100) }));
    const chat = r2(models.reduce((t, m) => t + m.chatNet, 0)), commission = r2(chat * p / 100);
    return { C, pct: p, models, chat, commission };
  }

  // chatting net par jour et par créatrice (30 derniers jours), d'après les ventes de médias privés Twizz
  function daily(days) {
    const since = Date.now() - days * 864e5, out = {};
    try { db.prepare("SELECT model_id, net, at FROM twizz_tx WHERE refund = 0 AND net > 0 AND model_id IS NOT NULL AND type LIKE '%private%' AND at >= ?").all(since)
      .forEach(r => { const d = compta.parisDate(r.at), o = out[r.model_id] || (out[r.model_id] = {}); o[d] = r2((o[d] || 0) + r.net); }); } catch (e) {}
    return out;
  }

  app.get("/api/admin/agence", auth, admin, (req, res) => {
    const mk = monthOk(req.query.month), A = agencyOf(mk), P = agencyOf(compta.monthInfo(mk).prev);
    res.json({ month: A.C.period, pct: A.pct, models: A.models, chat: A.chat, commission: A.commission,
      prev: { chat: P.chat, commission: P.commission, models: P.models.map(m => ({ id: m.id, chatNet: m.chatNet })) }, daily: daily(30) });
  });
  app.put("/api/admin/agence/pct", auth, admin, founder, (req, res) => {
    const v = Number(req.body && req.body.pct); if (!(v >= 0 && v <= 60)) return res.status(400).json({ error: "Pourcentage entre 0 et 60" });
    set("agency_pct", r2(v)); try { log(req.user.id, "s", `Commission de l'agence de chatting : ${r2(v)} %`, "Sur le chiffre d'affaires net du chatting"); } catch (e) {}
    res.json({ ok: true, pct: r2(v) });
  });

  // LTV : ce que rapporte un fan payant en moyenne (net, toutes ventes Twizz depuis le début du suivi), par créatrice
  app.get("/api/admin/ltv", auth, admin, (req, res) => {
    const since30 = Date.now() - 30 * 864e5, out = {};
    try { db.prepare(`SELECT model_id, COUNT(DISTINCT fan_id) fans, SUM(net) total, SUM(CASE WHEN at >= ? THEN net ELSE 0 END) n30,
        COUNT(DISTINCT CASE WHEN at >= ? THEN fan_id END) f30, MIN(at) first FROM twizz_tx WHERE refund = 0 AND net > 0 AND fan_id IS NOT NULL AND fan_id <> '' AND model_id IS NOT NULL GROUP BY model_id`).all(since30, since30)
      .forEach(r => { out[r.model_id] = { fans: r.fans, total: r2(r.total), ltv: r.fans ? r2(r.total / r.fans) : 0, net30: r2(r.n30), fans30: r.f30, since: compta.parisDate(r.first) }; }); } catch (e) {}
    res.json(out);
  });
  // partage entre associés
  function partage(mk, me) {
    const A = agencyOf(mk), [n0, n1] = names(me);
    const remain = r2(A.C.totals.agencyShare - A.commission);
    const exp = db.prepare("SELECT id, label, amount, payer, created_at FROM partner_expenses WHERE month = ? ORDER BY created_at").all(mk);
    const paid = { me: r2(exp.filter(e => e.payer === "me").reduce((t, e) => t + e.amount, 0)), partner: r2(exp.filter(e => e.payer === "partner").reduce((t, e) => t + e.amount, 0)) };
    const total = r2(paid.me + paid.partner), half = r2(total / 2);
    const owe = r2(paid.me - half);   // > 0 : l'associé doit cette somme au fondateur ; < 0 : l'inverse
    return { month: A.C.period, names: [n0, n1], net: A.C.totals.net, creators: A.C.totals.creators, agency: A.commission, pct: A.pct, remain,
      expenses: exp, paid, total, half, owe, me: r2(remain / 2 + owe), partner: r2(remain / 2 - owe) };
  }
  app.get("/api/admin/partage", auth, admin, founder, (req, res) => res.json(partage(monthOk(req.query.month), req.realUser || req.user)));
  app.post("/api/admin/partage/frais", auth, admin, founder, (req, res) => {
    const b = req.body || {}, label = String(b.label || "").trim().slice(0, 80), amount = r2(Number(b.amount)), payer = b.payer === "partner" ? "partner" : "me", mk = monthOk(b.month);
    if (!label) return res.status(400).json({ error: "Nom du frais manquant" });
    if (!(amount > 0 && amount < 1e6)) return res.status(400).json({ error: "Montant invalide" });
    db.prepare("INSERT INTO partner_expenses (month, label, amount, payer, created_at, created_by) VALUES (?,?,?,?,?,?)").run(mk, label, amount, payer, Date.now(), req.user.id);
    res.json(partage(mk, req.realUser || req.user));
  });
  app.delete("/api/admin/partage/frais/:id", auth, admin, founder, (req, res) => {
    const e = db.prepare("SELECT month FROM partner_expenses WHERE id = ?").get(+req.params.id); if (!e) return res.status(404).json({ error: "Frais introuvable" });
    db.prepare("DELETE FROM partner_expenses WHERE id = ?").run(+req.params.id); res.json(partage(e.month, req.realUser || req.user));
  });
  app.put("/api/admin/partage/noms", auth, admin, founder, (req, res) => {
    const n = (req.body && req.body.names) || []; if (!Array.isArray(n) || n.length !== 2 || n.some(x => !String(x || "").trim())) return res.status(400).json({ error: "Deux noms" });
    set("partners", JSON.stringify(n.map(x => String(x).trim().slice(0, 30)))); res.json({ ok: true });
  });
};
