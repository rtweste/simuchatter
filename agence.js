// Agence de chatting (le chatting est confié à une agence extérieure) et partage entre associés.
// - commission de l'agence : un pourcentage du chiffre d'affaires net du chatting (médias privés, d'après Twizz)
// - partage entre associés : moitié de ce qu'il reste chacun, corrigée des frais que chacun a avancés
module.exports = function mount(app, db, auth, admin, ctx) {
  const { compta, log } = ctx;
  db.exec(`CREATE TABLE IF NOT EXISTS partner_expenses (id INTEGER PRIMARY KEY, month TEXT NOT NULL, label TEXT NOT NULL, amount REAL NOT NULL,
    payer TEXT NOT NULL, created_at INTEGER NOT NULL, created_by INTEGER)`);
  // modèle « retirée de partout » : cachée de l'accueil, de la messagerie, de Contenu et des réglages ; ses ventes passées restent dans la compta
  const colsOf = t => db.prepare(`PRAGMA table_info(${t})`).all().map(c => c.name);
  if (!colsOf("models").includes("archived")) db.exec("ALTER TABLE models ADD COLUMN archived INTEGER NOT NULL DEFAULT 0");
  try { if (!colsOf("twizz_creators").includes("hidden")) db.exec("ALTER TABLE twizz_creators ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0"); } catch (e) {}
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
      .forEach(r => { const d = compta.parisDate(r.at - 3600e3), o = out[r.model_id] || (out[r.model_id] = {}); o[d] = r2((o[d] || 0) + r.net); }); } catch (e) {}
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

  app.post("/api/admin/models/:id/archive", auth, admin, founder, (req, res) => {
    const id = parseInt(req.params.id, 10), on = !!(req.body && req.body.on), m = db.prepare("SELECT id, name FROM models WHERE id = ?").get(id);
    if (!m) return res.status(404).json({ error: "Modèle introuvable" });
    db.prepare("UPDATE models SET archived = ? WHERE id = ?").run(on ? 1 : 0, id);
    try { db.prepare("UPDATE twizz_creators SET hidden = ? WHERE model_id = ?").run(on ? 1 : 0, id); } catch (e) {}
    try { log(req.user.id, "s", on ? `Modèle retirée de partout : ${m.name}` : `Modèle remise : ${m.name}`, "Ses ventes passées restent dans la compta"); } catch (e) {}
    res.json({ ok: true });
  });
  // ?jour=AAAA-MM-JJ : revoir une journée passée (null si absent, invalide ou à venir)
  const jourOk = (v, today) => { v = String(v || ""); if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || v > today) return null; const t = Date.parse(v + "T12:00:00Z"); return t && new Date(t).toISOString().slice(0, 10) === v ? v : null; };
  const jourPlus = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
  // détail des ventes Twizz (une ligne par vente) pour l'accueil : période jour, quinzaine ou mois ; une journée va de 1 h à 1 h
  app.get("/api/admin/ventes", auth, admin, (req, res) => {
    const P = ms => compta.parisDate(ms - 3600e3), now = Date.now(), today = P(now), jour = jourOk(req.query.jour, today), per = !jour && ["jour", "quinzaine", "mois"].includes(req.query.per) ? req.query.per : "jour", dd = +today.slice(8, 10);
    const from = per === "mois" ? today.slice(0, 8) + "01" : per === "quinzaine" ? today.slice(0, 8) + (dd <= 15 ? "01" : "16") : jour || today, to = jour || today;
    const days = jour ? [jour] : []; if (!jour) for (let k = 0; ; k++) { const d = P(now - k * 864e5); if (d < from && days.length) break; days.unshift(d); if (k > 40) break; }
    const len = Math.max(days.length, per === "jour" ? 1 : days.length), dayKey = n => P(now - n * 864e5);
    const pFrom = jour ? jourPlus(jour, -1) : dayKey(len * 2 - 1), pTo = jour ? pFrom : dayKey(len);   // période d'avant, de même longueur
    const cat = t => { t = String(t || "").toLowerCase(); return t.includes("private") ? "chat" : t.includes("collection") ? "coll" : t.includes("subscription") ? "abo"
      : t.includes("push") ? "push" : t.includes("stream") || t.includes("tip") ? "live" : "autre"; };
    const lbl = t => { t = String(t || "").toLowerCase(); return t.includes("private") ? "Média privé" : t.includes("collection") ? "Collection" : t.includes("subscription") ? "Abonnement"
      : t.includes("push") ? "Push" : t.includes("stream") && t.includes("tip") ? "Don en live" : t.includes("stream") ? "Live" : t.includes("tip") ? "Pourboire" : "Autre"; };
    let rows = []; try { rows = db.prepare(`SELECT t.id, t.at, t.type, t.net, t.refund, t.fan_name, t.fan_id, t.conv_id, t.creator_id, t.model_id, m.name model FROM twizz_tx t LEFT JOIN models m ON m.id = t.model_id
      WHERE t.at >= ? ORDER BY t.at DESC`).all(Math.min(now - 64 * 864e5, Date.parse(from) - 3 * 864e5)); } catch (e) {}
    const nth = {}; try { db.prepare("SELECT fan_id, COUNT(*) n, SUM(net) s FROM twizz_tx WHERE refund = 0 AND net > 0 AND fan_id IS NOT NULL GROUP BY fan_id").all().forEach(r => { nth[r.fan_id] = r; }); } catch (e) {}
    const mid = req.query.model ? parseInt(req.query.model, 10) : null, c0 = String(req.query.cat || ""), q = String(req.query.q || "").toLowerCase().trim();
    const inScope = r => (!mid || r.model_id === mid) && (!q || String(r.fan_name || "").toLowerCase().includes(q));
    const ok = r => !r.refund && r.net > 0;
    const cats = {}; ["chat", "coll", "abo", "live", "push"].forEach(k => { cats[k] = { v: 0, prev: 0, spark: days.map(() => 0) }; });
    const dIdx = {}; days.forEach((d, i) => { dIdx[d] = i; });
    rows.forEach(r => { if (!inScope(r) || !ok(r)) return; const d = P(r.at), c = cats[cat(r.type)]; if (!c) return;
      if (d >= from && d <= to) { c.v += r.net; if (d in dIdx) c.spark[dIdx[d]] += r.net; } else if (d >= pFrom && d <= pTo) c.prev += r.net; });
    Object.values(cats).forEach(c => { c.v = r2(c.v); c.prev = r2(c.prev); c.spark = c.spark.map(r2); });
    const L = rows.filter(r => P(r.at) >= from && P(r.at) <= to && inScope(r) && (!c0 || cat(r.type) === c0) && (r.refund || r.net > 0)), good = L.filter(ok);   // les lignes à 0 € ne sont pas des ventes
    const fil = rows.filter(r => P(r.at) === to && ok(r) && inScope(r)).map(r => ({ id: r.id, at: r.at, net: r2(r.net), cat: cat(r.type), model: r.model || "", fan: r.fan_name || "" }));
    // Cheval : total net du jour de toute l'agence, meilleure modèle du jour et record du mois (meilleur jour avant aujourd'hui)
    const byDay = {}, byMod = {}; rows.forEach(r => { if (!ok(r) || r.at < now - 64 * 864e5) return; const d = P(r.at); byDay[d] = (byDay[d] || 0) + r.net; if (d === today) byMod[r.model || "?"] = (byMod[r.model || "?"] || 0) + r.net; });
    const mo = today.slice(0, 8), prevDays = Object.entries(byDay).filter(([d]) => d < today), inMo = prevDays.filter(([d]) => d.startsWith(mo)), pool = inMo.length ? inMo : prevDays;
    const best = pool.reduce((b, e) => e[1] > b[1] ? e : b, ["", 0]), topM = Object.entries(byMod).sort((x, y) => y[1] - x[1])[0];
    const cheval = { today: r2(byDay[today] || 0), rec: r2(best[1]), recDay: best[0], recMonth: !!inMo.length, top: topM ? { model: topM[0], net: r2(topM[1]) } : null };
    res.json({ per, jour, from, to, count: good.length, cheval, total: r2(good.reduce((t, r) => t + r.net, 0)), refunds: L.filter(r => r.refund).length, cats, fil,
      dayStart: Date.parse(today + "T01:00:00+01:00"),
      items: L.slice(0, 300).map(r => { const f = nth[r.fan_id]; return { id: r.id, at: r.at, model: r.model || "Sans modèle", model_id: r.model_id, cat: cat(r.type), type: lbl(r.type), fan: r.fan_name || "Fan", net: r2(r.net), refund: !!r.refund,
        n: f ? f.n : 1, ltv: f ? r2(f.s) : r2(r.net), link: r.conv_id && r.creator_id ? "/messagerie?" + new URLSearchParams({ cr: r.creator_id, conv: r.conv_id, fan: r.fan_id || "", name: r.fan_name || "" }) : null }; }),
      more: Math.max(0, L.length - 300) });
  });
  // Pilotage (accueil du fondateur) : ventes Twizz nettes d'aujourd'hui, des 7 ou des 15 derniers jours
  app.get("/api/admin/pilotage", auth, admin, (req, res) => {
    const P = ms => compta.parisDate(ms - 3600e3), now = Date.now();   // une journée va de 1 h à 1 h (heure de Paris)
    const dayKey = n => P(now - n * 864e5), today = dayKey(0), from15 = dayKey(14);
    // période : ?per=jour | quinzaine (1–15 ou 16–fin du mois en cours) | mois (mois en cours) | mois-1 (mois dernier) ; sinon ?days=N jours glissants
    const PER = String(req.query.per || ""), pad = n => String(n).padStart(2, "0"), [yy, mm, dd] = today.split("-").map(Number);
    const prevM = mm === 1 ? `${yy - 1}-12` : `${yy}-${pad(mm - 1)}`, lastOf = k => { const [y, m] = k.split("-").map(Number); return `${k}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`; };
    const jour = jourOk(req.query.jour, today);
    let from, to = today;
    if (jour) from = to = jour;
    else if (PER === "jour") from = today;
    else if (PER === "quinzaine") from = dd <= 15 ? today.slice(0, 8) + "01" : today.slice(0, 8) + "16";
    else if (PER === "mois") from = today.slice(0, 8) + "01";
    else if (PER === "mois-1") { from = prevM + "-01"; to = lastOf(prevM); }
    else { const days = Math.max(1, Math.min(62, +req.query.days || 15)); from = dayKey(days - 1); }
    const days = PER || +req.query.days || 15;
    const cat = t => { t = String(t || "").toLowerCase(); return t.includes("private") ? "chat" : t.includes("collection") ? "coll" : t.includes("subscription") ? "abo"
      : t.includes("push") ? "push" : t.includes("stream") || t.includes("tip") ? "live" : "autre"; };
    let rows = []; try { rows = db.prepare("SELECT model_id, type, net, at FROM twizz_tx WHERE refund = 0 AND net > 0 AND at >= ?").all(Math.min(now - 64 * 864e5, Date.parse(from) - 20 * 864e5)); } catch (e) {}
    const M = {}; db.prepare("SELECT id, name, creator_pct, archived FROM models").all().forEach(m => { M[m.id] = m; });
    const p = pct(), sums = { chat: 0, coll: 0, abo: 0, live: 0, push: 0, autre: 0 }, per = {}, series = {};
    const old = jour && jour < from15; for (let i = 14; i >= 0; i--) series[old ? jourPlus(jour, -i) : dayKey(i)] = 0;   // journée ancienne : la courbe finit sur elle
    let debut = today; try { const m = db.prepare("SELECT MIN(at) a FROM twizz_tx WHERE refund = 0 AND net > 0").get(); if (m && m.a) debut = P(m.a); } catch (e) {}
    let net = 0, todayNet = 0, todayN = 0, last = 0;
    rows.forEach(r => { const d = P(r.at); if (r.at > last) last = r.at;
      if (d in series) series[d] = r2(series[d] + r.net);
      if (d === today) { todayNet += r.net; todayN++; }
      if (d < from || d > to) return; const c = cat(r.type); net += r.net; sums[c] += r.net;
      const o = per[r.model_id] || (per[r.model_id] = { id: r.model_id, name: (M[r.model_id] || {}).name || "Sans modèle", net: 0, chat: 0, src: {} });
      o.net += r.net; if (c === "chat") o.chat += r.net; o.src[c] = (o.src[c] || 0) + r.net; });
    const spark = {}; rows.forEach(r => { const d = P(r.at); if (!(d in series)) return; const o = spark[r.model_id] || (spark[r.model_id] = {}); o[d] = (o[d] || 0) + r.net; });
    if (req.query.all) Object.values(M).forEach(m => { if (!per[m.id] && !m.archived) per[m.id] = { id: m.id, name: m.name, net: 0, chat: 0, src: {} }; });
    const models = Object.values(per).map(o => ({ ...o, net: r2(o.net), chat: r2(o.chat), part: r2(o.net * (((M[o.id] || {}).creator_pct) ?? 50) / 100), pct: ((M[o.id] || {}).creator_pct) ?? 50, archived: !!(M[o.id] || {}).archived,
      src: Object.fromEntries(Object.entries(o.src).map(([k, v]) => [k, r2(v)])), spark: Object.keys(series).map(d => r2(((spark[o.id] || {})[d]) || 0)) })).sort((a, b) => b.net - a.net);
    const part = r2(models.reduce((t, m) => t + m.part, 0)), commission = r2(sums.chat * p / 100);
    Object.keys(sums).forEach(k => { sums[k] = r2(sums[k]); });
    res.json({ days, from, to, jour, debut, auj: today, pct: p, net: r2(net), today: { net: r2(todayNet), n: todayN }, sums, part, commission, reste: r2(net - part - commission),
      models: req.query.all ? models.filter(m => !m.archived) : models, archived: req.query.all ? Object.values(M).filter(m => m.archived).map(m => ({ id: m.id, name: m.name })) : undefined, series: Object.entries(series).map(([d, v]) => ({ d, v })), last: last || null });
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
