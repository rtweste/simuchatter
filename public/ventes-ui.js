// Accueil du fondateur : détail des ventes (maquette « Refonte CRM ») — le fil de la journée, d'où vient l'argent (cartes),
// la liste des ventes (lignes avec la bande de type) et la comète qui arrive à chaque nouvelle vente
window.VENTES = (() => {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const eur = x => (Math.round((x || 0) * 100) / 100).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
  const pc = x => (Math.round(x * 1000) / 10).toLocaleString("fr-FR") + " %";
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const CAT = { chat: ["Média privé", "#f5f5f5"], coll: ["Collections", "#c4c4c4"], abo: ["Abonnements", "#8f8f8f"], live: ["Lives", "#5c5c5c"], push: ["Push", "#3a3a3a"] };
  const ICON = { chat: '<path d="M4 5h16v11H9l-5 4Z"/>', coll: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    abo: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z"/>', live: '<circle cx="12" cy="12" r="2.5"/><path d="M7 7a7 7 0 0 0 0 10M17 7a7 7 0 0 1 0 10"/>', push: '<path d="M4 12 20 5l-5 15-3-6Z"/>', autre: '<circle cx="12" cy="12" r="8"/>' };
  const svg = (k, s = 15) => `<svg aria-hidden="true" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON[k] || ICON.autre}</svg>`;
  // minutes depuis 1 h du matin (heure de Paris) : place d'une vente dans la journée
  const fmtHM = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hour12: false });
  const fmtDay = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", weekday: "long", day: "numeric", month: "long" });
  const dayMin = ms => { const [h, m] = fmtHM.format(new Date(ms)).split(":").map(Number); return ((h + 23) % 24) * 60 + m; };
  const STYLE = `
.vt{margin-top:34px}
.vt-hd{display:flex;align-items:flex-end;justify-content:space-between;gap:16px 24px;flex-wrap:wrap}
.vt-hd h2{margin:0;font:500 11px 'JetBrains Mono',monospace;letter-spacing:.2em;text-transform:uppercase;color:#8f8f8f}
.vt-tot{margin-top:10px;display:flex;align-items:baseline;gap:12px;flex-wrap:wrap}.vt-tot b{font:900 34px Inter;letter-spacing:-.04em;font-variant-numeric:tabular-nums}.vt-tot span{color:#8f8f8f;font-size:14px}
.vt-tools{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.vt-q{display:flex;align-items:center;gap:10px;height:44px;padding:0 14px;border-radius:13px;background:#0f0f0f;border:1px solid #222;min-width:220px;color:#8f8f8f;transition:border-color .25s}.vt-q:focus-within{border-color:#8f8f8f}
.vt-q input{flex:1;min-width:0;background:none;border:0;outline:none;color:#f5f5f5;font:500 14px Inter}
.vt-ms{display:flex;gap:6px;flex-wrap:wrap}
.vt-m{display:inline-flex;align-items:center;gap:8px;height:40px;padding:0 13px 0 4px;border-radius:99px;border:1px solid #262626;background:rgba(255,255,255,.03);color:#f5f5f5;font:800 12.5px Inter;letter-spacing:.04em;cursor:pointer;transition:all .3s}
.vt-m i{width:30px;height:30px;border-radius:50%;display:grid;place-items:center;background:#1c1c1c;font-style:normal;font-size:11.5px}
.vt-m:hover{border-color:#555}.vt-m.on{background:linear-gradient(135deg,#fff,#d9d9d9);color:#0a0a0a;border-color:#f5f5f5}.vt-m.on i{background:#0a0a0a;color:#f5f5f5}
.vt-fil{margin-top:18px;padding:22px 24px 16px}
.vt-fil .tp{display:flex;justify-content:space-between;align-items:baseline;gap:10px}.vt-info{font:500 11px 'JetBrains Mono',monospace;color:#8f8f8f}
.vt-box{position:relative;height:172px;margin-top:14px}.vt-box svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.vt-dot{position:absolute;bottom:0;width:12px;margin-left:-6px;display:flex;flex-direction:column;align-items:center;border:0;background:none;padding:0;cursor:pointer;animation:vtDot .9s cubic-bezier(.16,1,.3,1) both}
.vt-dot b{flex:none;border-radius:50%;transition:transform .3s cubic-bezier(.16,1,.3,1),box-shadow .3s}.vt-dot i{flex:1;width:1px;opacity:.5}
.vt-dot:hover b,.vt-dot.hi b{transform:scale(1.4);box-shadow:0 0 0 6px rgba(255,255,255,.16),0 0 22px rgba(255,255,255,.7)!important}
@keyframes vtDot{from{opacity:0;transform:translateY(30px)}}
.vt-ax{margin-top:10px;display:flex;justify-content:space-between;font:500 10.5px 'JetBrains Mono',monospace;color:#6f6f6f}
.vt-line{stroke-dasharray:1600;stroke-dashoffset:1600;animation:vtDash 2s cubic-bezier(.3,.6,.2,1) .2s forwards}@keyframes vtDash{to{stroke-dashoffset:0}}
.vt-cards{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:14px;margin-top:18px}
.vt-c{text-align:left;padding:18px 18px 16px;border-radius:22px;cursor:pointer;color:#f5f5f5;font:inherit;background:linear-gradient(180deg,rgba(255,255,255,.05),rgba(255,255,255,.012));border:1px solid rgba(255,255,255,.085);transition:transform .5s cubic-bezier(.16,1,.3,1),background .35s,border-color .3s,color .3s;animation:vtIn .9s cubic-bezier(.16,1,.3,1) both}
.vt-c:hover{transform:translateY(-4px);border-color:rgba(255,255,255,.22)}
.vt-c.on{background:linear-gradient(135deg,#fff,#d4d4d4);color:#0a0a0a;border-color:#fff}
.vt-c .t{display:flex;justify-content:space-between;align-items:center;gap:6px}.vt-c .t span:first-child{font:500 10px 'JetBrains Mono',monospace;letter-spacing:.16em;text-transform:uppercase;opacity:.7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.vt-c .tr{font:500 11px 'JetBrains Mono',monospace;white-space:nowrap}.vt-c .tr.dn{color:#ff6b6b}.vt-c.on .tr.dn{color:#c62828}
.vt-c b{display:block;margin-top:16px;font:900 25px Inter;letter-spacing:-.03em;white-space:nowrap;font-variant-numeric:tabular-nums}
.vt-c svg{display:block;width:100%;height:40px;margin-top:12px;overflow:visible}
.vt-c .br{display:block;margin-top:12px;height:4px;border-radius:4px;background:rgba(255,255,255,.07);overflow:hidden}.vt-c.on .br{background:rgba(0,0,0,.12)}
.vt-c .br i{display:block;height:100%;width:0;background:currentColor;transition:width 1.1s cubic-bezier(.16,1,.3,1)}
.vt-c small{display:block;margin-top:8px;font-size:12px;opacity:.65}
.vt-list{margin-top:18px;display:flex;flex-direction:column;gap:6px}
.vt-day{display:flex;justify-content:space-between;align-items:baseline;padding:14px 6px 6px}.vt-day b{font-size:14px;font-weight:800}.vt-day span{font:500 11.5px 'JetBrains Mono',monospace;color:#8f8f8f}
.vt-r{position:relative;overflow:hidden;display:grid;grid-template-columns:44px 64px 160px minmax(0,1fr) auto 130px;gap:16px;align-items:center;min-height:62px;padding:0 20px 0 26px;border-radius:16px;color:#f5f5f5;text-decoration:none;background:linear-gradient(180deg,rgba(255,255,255,.045),rgba(255,255,255,.01));border:1px solid rgba(255,255,255,.075);transition:transform .45s cubic-bezier(.16,1,.3,1),border-color .3s,background .3s;animation:vtIn .7s cubic-bezier(.16,1,.3,1) both}
.vt-r:hover{transform:translateX(3px);border-color:rgba(255,255,255,.2)}
.vt-r .st{position:absolute;left:0;top:0;bottom:0;width:4px;transition:width .45s cubic-bezier(.16,1,.3,1)}.vt-r:hover .st{width:8px}
.vt-r .ic{width:36px;height:36px;border-radius:11px;display:grid;place-items:center}
.vt-r .hm{font:500 13px 'JetBrains Mono',monospace;color:#a8a8a8}
.vt-r .md b{display:block;font-size:13.5px;letter-spacing:.04em}.vt-r .md span{font-size:12px;color:#8f8f8f}
.vt-r .fn{display:flex;align-items:center;gap:10px;min-width:0}.vt-r .fn span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14.5px}.vt-r .fn span+span{font:500 10.5px 'JetBrains Mono',monospace;color:#6f6f6f;white-space:nowrap}
.vt-r .go{opacity:0;transform:translateX(-6px);transition:all .3s;height:30px;padding:0 12px;border-radius:10px;border:1px solid #2a2a2a;display:inline-flex;align-items:center;font-size:12px;font-weight:700;white-space:nowrap}.vt-r:hover .go{opacity:1;transform:none}
.vt-r .nt{text-align:right}.vt-r .nt b{font:900 17px Inter;letter-spacing:-.02em;font-variant-numeric:tabular-nums}.vt-r .nt small{display:block;font-size:11px;font-weight:700;color:#ff6b6b}
.vt-r.rf .nt b{color:#6f6f6f;text-decoration:line-through}
.vt-r.fresh{border-color:rgba(255,255,255,.35);background:linear-gradient(180deg,rgba(255,255,255,.09),rgba(255,255,255,.03))}
.vt-r.fresh::after{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;background:linear-gradient(100deg,transparent 30%,rgba(255,255,255,.16) 50%,transparent 70%);background-size:260% 100%;animation:vtSw 1.5s cubic-bezier(.3,.6,.2,1) .2s both}
@keyframes vtSw{from{background-position:130% 0}to{background-position:-30% 0}}
@keyframes vtIn{from{opacity:0;transform:translateY(10px)}}
.vt-more{align-self:center;margin-top:10px;height:44px;padding:0 22px;border-radius:13px;border:1px solid #262626;background:transparent;color:#f5f5f5;font:700 13.5px Inter;cursor:pointer}.vt-more:hover{border-color:#555}
.vt-empty{padding:30px 6px;color:#8f8f8f;font-size:14px}
@media(max-width:1250px){.vt-cards{grid-template-columns:repeat(3,minmax(0,1fr))}.vt-r{grid-template-columns:44px 56px 130px minmax(0,1fr) 120px}.vt-r .go{display:none}}
@media(max-width:760px){.vt-cards{grid-template-columns:repeat(2,minmax(0,1fr))}.vt-r{grid-template-columns:36px minmax(0,1fr) auto;padding-left:20px}.vt-r .hm,.vt-r .md{display:none}.vt-r .ic{width:30px;height:30px}}
@media(prefers-reduced-motion:reduce){.vt-dot,.vt-c,.vt-r,.vt-line,.vt-r.fresh::after{animation:none!important}.vt-line{stroke-dashoffset:0}}`;
  let host = null, V = null, PER = "quinzaine", CAT0 = "", MOD = null, Q = "", LIMIT = 60, SEEN = null, FRESH = new Set(), HI = null, models = [], qT = 0;
  const q = s => host.querySelector(s);
  async function load(per) {
    if (per) PER = per; if (!host) return;
    let d; try { d = await api(`/api/admin/ventes?per=${PER}${MOD ? "&model=" + MOD : ""}${Q ? "&q=" + encodeURIComponent(Q) : ""}`); } catch (e) { q(".vt-tot span").textContent = "Les ventes ne se chargent pas : " + (e.message || "erreur"); return; }
    // nouvelles ventes depuis le dernier passage : la comète part pour chacune
    const ids = new Set((d.fil || []).map(x => x.id)); let news = [];
    if (SEEN) news = (d.fil || []).filter(x => !SEEN.has(x.id) && Date.now() - x.at < 15 * 60e3).sort((a, b) => a.at - b.at);
    SEEN = SEEN ? new Set([...SEEN, ...ids]) : ids; news.forEach(n => FRESH.add(n.id)); V = d; paint();
    news.slice(-4).forEach((n, i) => setTimeout(() => comet(n), 400 + i * 1900));
  }
  function paint() {
    const d = V, C = d.cats, tot = Object.values(C).reduce((t, c) => t + c.v, 0) || 1;
    q(".vt-tot").innerHTML = `<b>+ ${eur(d.total)}</b><span>${d.count} vente${d.count > 1 ? "s" : ""}${d.refunds ? ` · ${d.refunds} remboursée${d.refunds > 1 ? "s" : ""}` : ""} · ${PER === "jour" ? "depuis 1 h du matin" : PER === "quinzaine" ? "sur la quinzaine" : "sur le mois"}</span>`;
    q(".vt-ms").innerHTML = [[null, "Toutes"], ...models.map(m => [m.id, m.name])].map(([id, n]) => `<button class="vt-m ${MOD === id ? "on" : ""}" data-m="${id == null ? "" : id}" aria-pressed="${MOD === id}"><i>${id == null ? "∗" : esc(n[0])}</i>${esc(n)}</button>`).join("");
    host.querySelectorAll(".vt-m").forEach(b => b.onclick = () => { MOD = b.dataset.m ? +b.dataset.m : null; SEEN = null; load(); });
    // le fil de la journée
    const F = [...(d.fil || [])].sort((a, b) => a.at - b.at), ft = F.reduce((t, x) => t + x.net, 0) || 1, mx = Math.max(1, ...F.map(x => x.net)), nowX = dayMin(Date.now()) / 1440 * 100;
    let cum = 0, line = "M0 100"; F.forEach(x => { line += " H" + (dayMin(x.at) / 1440 * 100).toFixed(2); cum += x.net; line += " V" + (100 - cum / ft * 82).toFixed(2); }); line += " H" + nowX.toFixed(2);
    q(".vt-box").innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="vtCum" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
      <path d="M0 25H100M0 50H100M0 75H100" stroke="#232323" stroke-width="1" stroke-dasharray="3 5" vector-effect="non-scaling-stroke" fill="none"/>${F.length ? `<path d="${line} V100 Z" fill="url(#vtCum)"/><path class="vt-line" d="${line}" fill="none" stroke="#f5f5f5" stroke-width="2" vector-effect="non-scaling-stroke" style="filter:drop-shadow(0 0 6px rgba(255,255,255,.45))"/>` : ""}</svg>
      ${F.map((x, i) => { const s = 8 + x.net / mx * 10, c = (CAT[x.cat] || CAT.push)[1]; return `<button class="vt-dot ${HI === x.id ? "hi" : ""}" data-id="${x.id}" aria-label="${fmtHM.format(new Date(x.at))}, ${esc(x.model)}, ${esc(x.fan)}, ${eur(x.net)}" style="left:${(dayMin(x.at) / 1440 * 100).toFixed(2)}%;height:${(24 + x.net / mx * 62).toFixed(1)}%;animation-delay:${(.3 + i * .05).toFixed(2)}s"><b style="width:${s.toFixed(1)}px;height:${s.toFixed(1)}px;background:${c};box-shadow:0 0 12px rgba(255,255,255,.35)"></b><i style="background:linear-gradient(${c},transparent)"></i></button>`; }).join("")}
      ${F.length ? "" : `<div class="vt-empty" style="position:absolute;inset:0;display:grid;place-items:center">Pas encore de vente depuis 1 h du matin.</div>`}`;
    const info = q(".vt-info"); info.textContent = F.length ? "Survole un point" : "";
    host.querySelectorAll(".vt-dot").forEach(b => { const x = F.find(y => y.id === b.dataset.id); b.onmouseenter = b.onfocus = () => { info.textContent = `${fmtHM.format(new Date(x.at))} · ${x.model} · ${x.fan} · ${eur(x.net)}`; }; });
    // d'où vient l'argent : une carte par type
    const sp = v => { const n = v.length; if (n < 2) return ""; const m = Math.max(...v, 1), X = i => i / (n - 1) * 100, Y = y => 32 - y / m * 28; let p = "M0 " + Y(v[0]).toFixed(1);
      for (let i = 1; i < n; i++) { const xm = (X(i - 1) + X(i)) / 2; p += ` C${xm.toFixed(1)} ${Y(v[i - 1]).toFixed(1)} ${xm.toFixed(1)} ${Y(v[i]).toFixed(1)} ${X(i).toFixed(1)} ${Y(v[i]).toFixed(1)}`; } return p; };
    q(".vt-cards").innerHTML = Object.keys(CAT).map((k, i) => { const c = C[k], on = CAT0 === k, tr = c.prev > 0 ? (c.v - c.prev) / c.prev : null, l = sp(c.spark);
      return `<button class="vt-c ${on ? "on" : ""}" data-c="${k}" aria-pressed="${on}" style="animation-delay:${(i * .06).toFixed(2)}s"><span class="t"><span>${CAT[k][0]}</span><span class="tr ${tr != null && tr < 0 ? "dn" : ""}">${tr == null ? "" : (tr >= 0 ? "▲ " : "▼ ") + pc(Math.abs(tr))}</span></span>
        <b>${eur(c.v)}</b>${l ? `<svg viewBox="0 0 100 34" preserveAspectRatio="none" aria-hidden="true"><path d="${l} L100 34 L0 34 Z" fill="${on ? "rgba(0,0,0,.08)" : "rgba(255,255,255,.06)"}"/><path d="${l}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>` : ""}
        <span class="br"><i data-w="${(c.v / tot * 100).toFixed(1)}%"></i></span><small>${pc(c.v / tot)} du net${tr == null ? "" : " · comparé à la période d'avant"}</small></button>`; }).join("");
    host.querySelectorAll(".vt-c").forEach(b => b.onclick = () => { CAT0 = CAT0 === b.dataset.c ? "" : b.dataset.c; LIMIT = 60; paint(); });
    requestAnimationFrame(() => requestAnimationFrame(() => host.querySelectorAll(".vt-c .br i").forEach(i => i.style.width = i.dataset.w)));
    // la liste, rangée par jour
    const items = d.items.filter(x => !CAT0 || x.cat === CAT0), shown = items.slice(0, LIMIT), G = [];
    shown.forEach(x => { const k = fmtDay.format(new Date(x.at - 3600e3)); let g = G[G.length - 1]; if (!g || g.k !== k) G.push(g = { k, L: [] }); g.L.push(x); });
    const today = fmtDay.format(new Date(Date.now() - 3600e3)), yest = fmtDay.format(new Date(Date.now() - 3600e3 - 864e5)), cap = s => s[0].toUpperCase() + s.slice(1);
    let k = 0;
    q(".vt-list").innerHTML = G.length ? G.map(g => { const sum = g.L.filter(x => !x.refund).reduce((t, x) => t + x.net, 0);
      return `<div class="vt-day"><b>${g.k === today ? "Aujourd'hui · " + g.k : g.k === yest ? "Hier · " + g.k : cap(g.k)}</b><span>${g.L.length} vente${g.L.length > 1 ? "s" : ""} · ${eur(sum)}</span></div>` +
        g.L.map(x => { const c = CAT[x.cat] || ["Autre", "#3a3a3a"], light = ["chat", "coll"].includes(x.cat), tag = x.link ? "a" : "div";
          return `<${tag} class="vt-r ${x.refund ? "rf" : ""} ${FRESH.has(x.id) ? "fresh" : ""}" ${x.link ? `href="${esc(x.link)}"` : ""} style="animation-delay:${Math.min(.6, k++ * .03).toFixed(2)}s">
            <i class="st" style="background:${c[1]}"></i><span class="ic" title="${esc(x.type)}" style="background:${light ? c[1] : "rgba(255,255,255,.05)"};color:${light ? "#0a0a0a" : "#d6d6d6"}">${svg(x.cat)}</span>
            <span class="hm">${fmtHM.format(new Date(x.at))}</span><span class="md"><b>${esc(x.model)}</b><span>${esc(x.type)}</span></span>
            <span class="fn"><span>${esc(x.fan)}</span><span>${x.n > 1 ? x.n + "e achat" : "1er achat"}</span></span><span class="go">${x.link ? "Conversation →" : ""}</span>
            <span class="nt"><b>${x.refund ? "" : "+ "}${eur(x.net)}</b>${x.refund ? "<small>Remboursée</small>" : ""}</span></${tag}>`; }).join(""); }).join("")
      + (items.length > LIMIT || d.more ? `<button class="vt-more">Afficher plus de ventes</button>` : "")
      : `<div class="vt-empty">Aucune vente sur cette période${CAT0 ? " pour ce type" : ""}.</div>`;
    const mb = q(".vt-more"); if (mb) mb.onclick = () => { LIMIT += 60; paint(); };
  }
  /* ---------- la comète : la tête traverse l'écran et se pose sur le point de la vente ---------- */
  const E = { cv: null, g: null, img: null, parts: [], rings: [], comets: [], flashes: [], run: false };
  function ensure() {
    if (E.cv) return; const c = document.createElement("canvas"); c.setAttribute("aria-hidden", "true"); c.style.cssText = "position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:9000";
    document.body.appendChild(c); E.cv = c; E.g = c.getContext("2d"); E.img = new Image(); E.img.src = "/img/tete.png";
    const rs = () => { const d = Math.min(2, devicePixelRatio || 1); c.width = innerWidth * d; c.height = innerHeight * d; E.g.setTransform(d, 0, 0, d, 0, 0); }; rs(); addEventListener("resize", rs);
  }
  function comet(n) {
    const b = host && host.querySelector(`.vt-dot[data-id="${CSS.escape(n.id)}"]`); if (!b) return;
    const r = b.getBoundingClientRect(), tx = r.left + r.width / 2, ty = r.top + 9;
    if (ty < -50 || ty > innerHeight + 50) return;   // le fil n'est pas à l'écran : pas de comète
    ensure(); const big = n.net >= 50, H = innerHeight, st = still();
    E.comets.push({ sx: -180, sy: H + 180, cx: Math.max(80, tx * .18), cy: Math.max(-120, Math.min(ty - 380, 60)), tx, ty, amt: n.net, big, model: n.model, fan: n.fan, id: n.id, t0: performance.now(), pre: st ? 0 : 380, dur: st ? 0 : (big ? 1500 : 1250), size: big ? 150 : 108, hist: [], hit: false, still: st });
    if (!E.run) { E.run = true; requestAnimationFrame(loop); }
  }
  const bez = (c, e) => { const u = 1 - e; return [u * u * c.sx + 2 * u * e * c.cx + e * e * c.tx, u * u * c.sy + 2 * u * e * c.cy + e * e * c.ty]; };
  function impact(c, now) {
    c.hit = true; c.ti = now; HI = c.id; const dot = host.querySelector(`.vt-dot[data-id="${CSS.escape(c.id)}"]`); if (dot) dot.classList.add("hi");
    setTimeout(() => { if (HI === c.id) HI = null; const d2 = host.querySelector(`.vt-dot[data-id="${CSS.escape(c.id)}"]`); if (d2) d2.classList.remove("hi"); }, 2600);
    if (c.still) return;
    for (let i = 0, n = c.big ? 120 : 70; i < n; i++) { const a = Math.random() * Math.PI * 2, v = (2 + Math.random() * 7) * (c.big ? 1.35 : 1);
      E.parts.push({ x: c.tx, y: c.ty, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, g: .2, dr: .965, t0: now, life: 700 + Math.random() * 700, r: 1.2 + Math.random() * 2.6, c: Math.random() < .7 ? 255 : 170 }); }
    [0, 110, 240].slice(0, c.big ? 3 : 2).forEach((d, i) => E.rings.push({ x: c.tx, y: c.ty, t0: now + d, dur: 900 + i * 150, max: (c.big ? 230 : 150) * (1 - i * .18), w: 3 - i }));
    E.flashes.push({ x: c.tx, y: c.ty, t0: now, dur: c.big ? 650 : 420, r: c.big ? 420 : 260 });
    const m = document.querySelector(".plt"); if (m && m.animate) m.animate([{ transform: "none" }, { transform: "translate(-7px,4px)" }, { transform: "translate(6px,-5px)" }, { transform: "translate(-4px,3px)" }, { transform: "translate(2px,-1px)" }, { transform: "none" }], { duration: c.big ? 480 : 340, easing: "ease-out" });
  }
  function pill(x, y, txt, sub, k, a) {
    const g = E.g; g.save(); g.globalAlpha = a; g.translate(x, y); g.scale(k, k);
    g.font = "900 24px Inter, sans-serif"; const w1 = g.measureText(txt).width; g.font = "600 12px Inter, sans-serif"; const w = Math.max(w1, g.measureText(sub).width) + 34, h = 62;
    g.shadowColor = "rgba(0,0,0,.55)"; g.shadowBlur = 30; g.shadowOffsetY = 14; g.fillStyle = "#f5f5f5"; g.beginPath(); g.roundRect ? g.roundRect(-w / 2, -h, w, h, 16) : g.rect(-w / 2, -h, w, h); g.fill();
    g.shadowColor = "transparent"; g.beginPath(); g.moveTo(-8, 0); g.lineTo(8, 0); g.lineTo(0, 9); g.fill();
    g.fillStyle = "#0a0a0a"; g.textAlign = "center"; g.font = "900 24px Inter, sans-serif"; g.fillText(txt, 0, -h + 31); g.fillStyle = "#5a5a5a"; g.font = "600 12px Inter, sans-serif"; g.fillText(sub, 0, -h + 50); g.restore();
  }
  function head(x, y, size, rot, sx, sy, a, glow) {
    const g = E.g, im = E.img; if (!im.complete || !im.naturalWidth) return; const w = size, h = size * im.naturalHeight / im.naturalWidth;
    g.save(); g.globalAlpha = a; g.translate(x, y); g.rotate(rot); g.scale(sx, sy);
    if (glow) { const rg = g.createRadialGradient(0, 0, 0, 0, 0, w * .95); rg.addColorStop(0, `rgba(255,255,255,${.42 * glow})`); rg.addColorStop(1, "rgba(255,255,255,0)"); g.globalCompositeOperation = "lighter"; g.fillStyle = rg; g.beginPath(); g.arc(0, 0, w * .95, 0, 7); g.fill(); g.globalCompositeOperation = "source-over"; }
    g.drawImage(im, -w / 2, -h * .45, w, h); g.restore();
  }
  function arc(c, p, alpha) { const g = E.g; g.save(); g.setLineDash([2, 9]); g.lineCap = "round"; g.strokeStyle = `rgba(255,255,255,${alpha})`; g.lineWidth = 2; g.beginPath(); for (let i = 0; i <= 40 * p; i++) { const [x, y] = bez(c, i / 40); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); g.restore(); }
  function loop(now) {
    const g = E.g, W = innerWidth, H = innerHeight, ez = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; g.clearRect(0, 0, W, H);
    g.globalCompositeOperation = "lighter";
    E.flashes = E.flashes.filter(f => { const p = (now - f.t0) / f.dur; if (p >= 1) return false; const rg = g.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r); rg.addColorStop(0, `rgba(255,255,255,${.55 * (1 - p)})`); rg.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = rg; g.fillRect(f.x - f.r, f.y - f.r, f.r * 2, f.r * 2); return true; });
    E.rings = E.rings.filter(r => { const p = (now - r.t0) / r.dur; if (p < 0) return true; if (p >= 1) return false; const e = 1 - Math.pow(1 - p, 3); g.strokeStyle = `rgba(255,255,255,${(1 - p) * .9})`; g.lineWidth = r.w * (1 - p) + .5; g.beginPath(); g.arc(r.x, r.y, 10 + e * r.max, 0, 7); g.stroke(); return true; });
    E.parts = E.parts.filter(q => { const p = (now - q.t0) / q.life; if (p >= 1) return false; q.vx *= q.dr; q.vy = q.vy * q.dr + q.g; q.x += q.vx; q.y += q.vy; const a = (1 - p) * (1 - p); g.fillStyle = `rgba(${q.c},${q.c},${q.c},${a})`; g.beginPath(); g.arc(q.x, q.y, q.r * (1 - p * .5), 0, 7); g.fill(); return true; });
    g.globalCompositeOperation = "source-over";
    E.comets = E.comets.filter(c => {
      const t = now - c.t0; if (t < c.pre) { arc(c, t / c.pre, .28 * t / c.pre); return true; }
      const fp = c.dur ? Math.min(1, (t - c.pre) / c.dur) : 1;
      if (fp < 1) { const e = ez(fp), [x, y] = bez(c, e), [x2, y2] = bez(c, Math.min(1, e + .01)), ang = Math.atan2(y2 - y, x2 - x); c.hist.push([x, y]); if (c.hist.length > 18) c.hist.shift();
        arc(c, 1, .28 * (1 - fp)); g.globalCompositeOperation = "lighter";
        for (let i = 1; i < c.hist.length; i++) { const k = i / c.hist.length; g.strokeStyle = `rgba(255,255,255,${k * .5})`; g.lineWidth = c.size * .42 * k; g.lineCap = "round"; g.beginPath(); g.moveTo(c.hist[i - 1][0], c.hist[i - 1][1]); g.lineTo(c.hist[i][0], c.hist[i][1]); g.stroke(); }
        for (let i = 0; i < (c.big ? 7 : 5); i++) E.parts.push({ x: x + (Math.random() - .5) * c.size * .5, y: y + (Math.random() - .5) * c.size * .5, vx: -Math.cos(ang) * (1 + Math.random() * 2) + (Math.random() - .5) * 1.5, vy: -Math.sin(ang) * (1 + Math.random() * 2) + (Math.random() - .5) * 1.5, g: .02, dr: .95, t0: now, life: 420 + Math.random() * 520, r: 1 + Math.random() * 3, c: 255 });
        g.globalCompositeOperation = "source-over"; head(x, y, c.size * (.55 + .5 * e), (1 - e) * (c.big ? -5.5 : -4.2) * Math.PI, 1, 1, 1, 1); return true; }
      if (!c.hit) impact(c, now);
      const tau = (now - c.ti) / 1000, hold = c.big ? 2.5 : 1.9, out = .6; if (tau > hold + out) return false;
      const k = Math.exp(-6 * tau) * Math.cos(19 * tau), sx = c.still ? 1 : 1 + .3 * k, sy = c.still ? 1 : 1 - .26 * k, bob = c.still ? 0 : Math.sin(tau * 4) * 4 * Math.min(1, tau * 2);
      let a = 1, sc = 1, up = 0; if (tau > hold) { const p = (tau - hold) / out; a = 1 - p; sc = 1 - .35 * p; up = -40 * p;
        if (!c.still) for (let i = 0; i < 4; i++) E.parts.push({ x: c.tx + (Math.random() - .5) * c.size * .8, y: c.ty + up + (Math.random() - .3) * c.size * .9, vx: (Math.random() - .5) * .8, vy: -1 - Math.random() * 1.6, g: -.01, dr: .98, t0: now, life: 600 + Math.random() * 500, r: 1 + Math.random() * 2, c: 230 }); }
      head(c.tx, c.ty + bob + up, c.size * 1.05 * sc, Math.sin(tau * 3) * .05, sx, sy, a, Math.max(0, 1 - tau * .8) + .25);
      const lp = Math.max(0, Math.min(1, (tau - .12) / .5)), ls = c.still ? 1 : (lp < 1 ? 1 + .18 * Math.sin(lp * Math.PI) - .18 * (1 - lp) : 1), cnt = c.still ? 1 : 1 - Math.pow(1 - Math.min(1, Math.max(0, (tau - .12) / .7)), 3);
      if (tau > .12) pill(c.tx, Math.max(76, c.ty + up - c.size * .62), "+ " + eur(c.amt * cnt), `${c.model} · ${c.fan}`, Math.max(.01, ls), a * Math.min(1, lp * 2.2));
      return true; });
    if (E.comets.length || E.parts.length || E.rings.length || E.flashes.length) requestAnimationFrame(loop); else { E.run = false; g.clearRect(0, 0, W, H); }
  }
  function mount(el, per, mods) {
    if (!document.getElementById("vtCss")) { const st = document.createElement("style"); st.id = "vtCss"; st.textContent = STYLE; document.head.appendChild(st); }
    PER = per || PER; models = (mods || []).filter(m => m.id != null);
    host = document.createElement("section"); host.className = "vt pl-rise"; host.style.animationDelay = ".3s"; el.appendChild(host);
    host.innerHTML = `<div class="vt-hd"><div><h2>Détail des ventes</h2><div class="vt-tot"><b>–</b><span>Chargement…</span></div></div>
      <div class="vt-tools"><label class="vt-q"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input placeholder="Chercher un fan" aria-label="Chercher un fan"></label></div></div>
      <div class="vt-ms" role="group" aria-label="Modèle" style="margin-top:14px"></div>
      <div class="pl-cd vt-fil"><div class="tp"><span class="pl-lb" style="display:inline"><span>Le fil de la journée</span></span><span class="vt-info"></span></div><div class="vt-box"></div>
        <div class="vt-ax" aria-hidden="true"><span>1 h</span><span>5 h</span><span>9 h</span><span>13 h</span><span>17 h</span><span>21 h</span><span>1 h</span></div></div>
      <div class="vt-cards" role="group" aria-label="D'où vient l'argent"></div>
      <div class="vt-list"></div>`;
    q(".vt-q input").oninput = e => { clearTimeout(qT); qT = setTimeout(() => { Q = e.target.value.trim(); LIMIT = 60; SEEN = null; load(); }, 300); };
    load(); setInterval(() => { if (!document.hidden) load(); }, 30000);
  }
  return { mount, load, setModels: m => { models = (m || []).filter(x => x.id != null && !x.archived); if (V) paint(); }, _comet: comet };
})();
