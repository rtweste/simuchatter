// Modèles (fondateur, maquette « Refonte CRM ») : cartes des modèles et fiche de la modèle choisie
window.MODELES2 = (() => {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const eur = x => (Math.round((x || 0) * 100) / 100).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
  const SRC = { chat: "Chatting", coll: "Collections", abo: "Abonnements", live: "Lives", push: "Push", autre: "Autres" };
  const CSS = `
.m2{box-sizing:border-box;width:100%;max-width:1320px;margin:0 auto;padding:34px 40px 70px;color:#f5f5f5;font-family:Inter,system-ui,sans-serif}
.m2-rise{animation:m2Rise .9s cubic-bezier(.16,1,.3,1) both}@keyframes m2Rise{from{opacity:0;transform:translateY(16px)}}
.m2-hd{display:flex;align-items:flex-end;justify-content:space-between;gap:20px;flex-wrap:wrap}.m2-hd h1{margin:0;font:900 38px/1 Inter;letter-spacing:-.04em}
.m2-sub{display:flex;align-items:center;gap:8px;margin-top:10px;color:#8f8f8f;font-size:13.5px}.m2-sub i{width:7px;height:7px;border-radius:50%;background:#f5f5f5}
.m2-act{display:flex;gap:10px;flex-wrap:wrap}
.m2-seg{display:flex;gap:4px;padding:5px;border-radius:18px;background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.08)}
.m2-seg button{min-height:44px;padding:0 18px;border:0;border-radius:13px;background:transparent;color:#a8a8a8;font:600 14px Inter;cursor:pointer;transition:all .3s}.m2-seg button.on{background:linear-gradient(135deg,#fff,#d9d9d9);color:#0a0a0a;font-weight:800}
.m2-add{background:transparent!important;cursor:pointer;display:inline-flex;align-items:center;gap:8px;min-height:54px;padding:0 20px;border-radius:16px;border:1px solid #262626;color:#f5f5f5;font:700 14px Inter;text-decoration:none;transition:border-color .3s,background .3s}.m2-add:hover{border-color:#555;background:rgba(255,255,255,.04)}
.m2-g{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);gap:22px;margin-top:30px;align-items:start}
.m2-cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
.m2-c{position:relative;display:flex;flex-direction:column;gap:14px;min-width:0;padding:20px;border-radius:24px;text-align:left;cursor:pointer;color:#f5f5f5;font:inherit;background:linear-gradient(180deg,rgba(255,255,255,.05),rgba(255,255,255,.012));border:1px solid rgba(255,255,255,.085);transition:transform .5s cubic-bezier(.16,1,.3,1),border-color .3s,background .4s,color .3s}
.m2-c:hover{transform:translateY(-3px);border-color:rgba(255,255,255,.22)}
.m2-c.on{background:linear-gradient(135deg,#fff 0%,#e6e6e6 55%,#b4b4b4 100%);color:#0a0a0a;border-color:#f5f5f5;box-shadow:0 30px 70px -30px rgba(255,255,255,.35)}
.m2-c .top{display:flex;align-items:center;gap:12px}.m2-av{width:42px;height:42px;flex:none;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:800;background:#1c1c1c;color:#f5f5f5;border:1px solid rgba(255,255,255,.12)}.m2-c.on .m2-av{background:#0a0a0a}
.m2-c .nm{font:800 15px Inter;letter-spacing:.02em}.m2-c .dl{display:block;font-size:12px;color:#8f8f8f}.m2-c.on .dl,.m2-c.on .ft{color:#3a3a3a}
.m2-c .nt{font:900 30px/1 Inter;letter-spacing:-.04em;font-variant-numeric:tabular-nums}
.m2-c svg{width:100%;height:34px;color:#8f8f8f}.m2-c.on svg{color:#3a3a3a}
.m2-c .ft{display:flex;justify-content:space-between;gap:8px;font-size:12px;color:#8f8f8f}
.m2-f{position:sticky;top:20px;padding:26px;border-radius:26px;background:linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.012));border:1px solid rgba(255,255,255,.09)}
.m2-lb{color:#8f8f8f;font:500 11px "JetBrains Mono",monospace;letter-spacing:.16em;text-transform:uppercase}
.m2-f h2{margin:10px 0 4px;font:900 32px/1 Inter;letter-spacing:-.04em}.m2-f .dl{color:#8f8f8f;font-size:13px}
.m2-kv{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:22px}.m2-kv>div{padding:14px 16px;border-radius:16px;background:rgba(0,0,0,.3);border:1px solid rgba(255,255,255,.06)}
.m2-kv b{display:block;margin-top:8px;font:800 20px Inter;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.m2-src{margin-top:12px}.m2-src>div{padding:10px 0}.m2-src .t{display:flex;justify-content:space-between;font-size:13.5px;font-weight:600}.m2-src .t span:last-child{font-variant-numeric:tabular-nums}
.m2-src .bar{height:6px;margin-top:8px;border-radius:9px;background:rgba(255,255,255,.07);overflow:hidden}.m2-src .bar i{display:block;height:100%;width:0;border-radius:9px;background:#f5f5f5;transition:width 1.1s cubic-bezier(.16,1,.3,1)}
.m2-src>div+div .bar i{background:#8f8f8f}
.m2-go{display:flex;align-items:center;justify-content:center;gap:8px;min-height:50px;margin-top:20px;border-radius:15px;background:#f5f5f5;color:#0a0a0a;font:800 14px Inter;text-decoration:none}
.m2-old{margin-top:34px}
.m2-rm{width:100%;min-height:46px;margin-top:10px;border-radius:15px;border:1px solid rgba(255,90,90,.35);background:transparent!important;color:#ff6b6b;font:700 13.5px Inter;cursor:pointer;transition:background .25s}.m2-rm:hover{background:rgba(255,90,90,.08)!important}
.m2-arc{margin-top:22px}.m2-arc:empty{display:none}.m2-ar{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 4px;border-bottom:1px solid rgba(255,255,255,.06);color:#8f8f8f;font-weight:700}
.m2-ar button{min-height:38px;padding:0 14px;border-radius:11px;border:1px solid #2a2a2a;background:transparent!important;color:#f5f5f5;font:700 12.5px Inter;cursor:pointer}
@media(max-width:1100px){.m2-g{grid-template-columns:1fr}.m2-f{position:static}}
@media(max-width:640px){.m2{padding:20px 14px 90px}.m2-cards{grid-template-columns:1fr}}
@media(prefers-reduced-motion:reduce){.m2-rise{animation:none}.m2-c,.m2-src .bar i{transition:none}}`;
  let D = null, L = {}, SEL = null, DAYS = "mois", root = null;
  const sparkPath = v => { const n = v.length, max = Math.max(1, ...v), X = i => i / (n - 1) * 100, Y = x => 30 - x / max * 26;
    let d = "M0 " + Y(v[0]).toFixed(1); for (let i = 1; i < n; i++) { const xm = (X(i - 1) + X(i)) / 2; d += ` C${xm.toFixed(1)} ${Y(v[i - 1]).toFixed(1)} ${xm.toFixed(1)} ${Y(v[i]).toFixed(1)} ${X(i).toFixed(1)} ${Y(v[i]).toFixed(1)}`; } return d; };
  function paint() {
    const ms = D.models, tot = D.net || 1, q = s => root.querySelector(s);
    q(".m2-sub span").textContent = ms.length + " modèle" + (ms.length > 1 ? "s" : "") + " · " + (DAYS === "mois" ? "ce mois-ci" : "le mois dernier");
    root.querySelectorAll(".m2-seg button").forEach(b => b.classList.toggle("on", b.dataset.d === DAYS));
    if (!ms.find(m => m.id === SEL)) SEL = ms.length ? ms[0].id : null;
    const ar = D.archived || [], ab = q(".m2-arc"); ab.innerHTML = ar.length ? `<div class="m2-lb">Retirées</div>${ar.map(a => `<div class="m2-ar"><span>${esc(a.name)}</span><button data-back="${a.id}">Remettre</button></div>`).join("")}` : "";
    ab.querySelectorAll("[data-back]").forEach(b => b.onclick = async () => { try { await api(`/api/admin/models/${b.dataset.back}/archive`, { body: { on: false } }); notify("Modèle remise", "", "ok"); load(); } catch (e) { notify("Impossible", e.message, "err"); } });
    q(".m2-cards").innerHTML = ms.map(m => { const l = L[m.id] || {};
      return `<button class="m2-c ${m.id === SEL ? "on" : ""}" data-id="${m.id}" aria-pressed="${m.id === SEL}"><span class="top"><span class="m2-av">${esc((m.name || "?")[0])}</span><span><span class="nm">${esc(m.name)}</span><span class="dl">${m.pct ? String(m.pct).replace(".", ",") + " % pour elle" : "100 % agence"}</span></span></span>
        <span class="nt">${eur(m.net)}</span><svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true"><path d="${sparkPath(m.spark || [0, 0])}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>
        <span class="ft"><span>${(m.net / tot * 100).toFixed(1).replace(".", ",")} % du net</span><span>LTV ${l.ltv ? eur(l.ltv) : "–"}</span></span></button>`; }).join("") || `<div style="color:#8f8f8f">Aucune modèle.</div>`;
    root.querySelectorAll(".m2-c").forEach(b => b.onclick = () => { SEL = +b.dataset.id; paint(); });
    const m = ms.find(x => x.id === SEL), f = q(".m2-f"); if (!m) { f.innerHTML = ""; return; }
    const l = L[m.id] || {}, com = (m.chat || 0) * D.pct / 100, src = Object.entries(m.src || {}).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]), top = src.length ? src[0][1] : 1;
    f.innerHTML = `<div class="m2-lb">Fiche</div><h2>${esc(m.name)}</h2><div class="dl">${m.pct ? String(m.pct).replace(".", ",") + " % pour elle" : "100 % agence"}</div>
      <div class="m2-kv"><div><div class="m2-lb">Sa part</div><b>${eur(m.part)}</b></div><div><div class="m2-lb">Il vous reste</div><b>${eur(m.net - m.part - com)}</b></div>
        <div><div class="m2-lb">LTV par fan</div><b>${l.ltv ? eur(l.ltv) : "–"}</b></div><div><div class="m2-lb">Fans payants</div><b>${l.fans != null ? l.fans : "–"}</b></div></div>
      <div class="m2-lb" style="margin-top:24px">D'où vient son net</div>
      <div class="m2-src">${src.length ? src.map(([k, v]) => `<div><div class="t"><span>${SRC[k] || k}</span><span>${eur(v)}</span></div><div class="bar"><i data-w="${Math.max(2, v / top * 100).toFixed(1)}%"></i></div></div>`).join("") : `<div style="color:#8f8f8f;font-size:13px">Aucune vente sur la période.</div>`}</div>
      <a class="m2-go" href="/messagerie">Voir ses conversations →</a><button class="m2-rm" id="m2Rm">Retirer de partout</button>`;
    f.querySelector("#m2Rm").onclick = async () => { if (!confirm(`Retirer ${m.name} de partout ?\n\nElle disparaît de l'accueil, de la messagerie, de Contenu, de Modèles et des réglages. Ses ventes passées restent dans la compta, et tu peux la remettre plus tard.`)) return;
      try { await api(`/api/admin/models/${m.id}/archive`, { body: { on: true } }); notify(m.name + " retirée", "Ses ventes passées restent dans la compta", "ok"); SEL = null; load(); } catch (e) { notify("Impossible", e.message, "err"); } };
    requestAnimationFrame(() => requestAnimationFrame(() => f.querySelectorAll(".bar i").forEach(i => i.style.width = i.dataset.w)));
  }
  async function load() {
    try { [D, L] = await Promise.all([api("/api/admin/pilotage?all=1&per=" + DAYS), api("/api/admin/ltv").catch(() => ({}))]); D.models = D.models.filter(m => m.id != null); paint(); }
    catch (e) { root.querySelector(".m2-sub span").textContent = "Les modèles ne se chargent pas : " + (e.message || "erreur"); }
  }
  function mount() {
    if (!document.getElementById("m2Css")) { const st = document.createElement("style"); st.id = "m2Css"; st.textContent = CSS; document.head.appendChild(st); }
    const old = document.getElementById("cr"); root = document.createElement("div"); root.className = "m2"; old.parentNode.insertBefore(root, old); old.hidden = true; old.classList.add("m2-old");
    root.innerHTML = `<div class="m2-hd m2-rise"><div><h1>Modèles</h1><div class="m2-sub"><i></i><span>Chargement…</span></div></div>
      <div class="m2-act"><div class="m2-seg" role="group" aria-label="Période"><button data-d="mois-1">Mois dernier</button><button data-d="mois">Ce mois</button></div><button class="m2-add" id="m2Det" aria-expanded="false">Fiches détaillées</button><a class="m2-add" href="/admin#crea">+ Ajouter une modèle</a></div></div>
      <div class="m2-g m2-rise" style="animation-delay:.1s"><div><div class="m2-cards"></div><div class="m2-arc"></div></div><section class="m2-f" aria-live="polite"></section></div>`;
    root.querySelectorAll(".m2-seg button").forEach(b => b.onclick = () => { DAYS = b.dataset.d; load(); });
    const det = root.querySelector("#m2Det"); det.onclick = () => { old.hidden = !old.hidden; det.setAttribute("aria-expanded", !old.hidden); det.textContent = old.hidden ? "Fiches détaillées" : "Masquer les fiches"; if (!old.hidden) old.scrollIntoView({ behavior: "smooth" }); };
    load();
  }
  return { mount };
})();
