// Accueil du fondateur : pilotage (maquette « Refonte CRM »), noir et blanc, chiffres Twizz nets
(function () {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const eur = x => (Math.round((x || 0) * 100) / 100).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
  const svg = (d, s = 18) => `<svg aria-hidden="true" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const IC = {
    euro: '<circle cx="12" cy="12" r="8"/><path d="M14.5 9.5c-.5-1-1.5-1.5-2.6-1.5-1.6 0-2.7 1.8-2.7 4s1.1 4 2.7 4c1.1 0 2.1-.5 2.6-1.5M8 11h5M8 13h5"/>',
    sun: '<circle cx="12" cy="12" r="3.5"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>',
    star: '<path d="M12 3c.4 5 2.6 7.4 9 9-6.4 1.6-8.6 4-9 9-.4-5-2.6-7.4-9-9 6.4-1.6 8.6-4 9-9Z"/>',
    chat: '<path d="M4 5h16v11H9l-5 4Z"/>', coll: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z"/>', live: '<circle cx="12" cy="12" r="2.5"/><path d="M7 7a7 7 0 0 0 0 10M17 7a7 7 0 0 1 0 10"/>',
    push: '<path d="M4 12 20 5l-5 15-3-6Z"/>', clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>', shield: '<path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6Z"/>'
  };
  const CSS = `
.plt{box-sizing:border-box;width:100%;max-width:1320px;margin:0 auto;padding:34px 40px 60px;color:#f5f5f5;font-family:Inter,system-ui,sans-serif}
.pl-rise{animation:plRise .9s cubic-bezier(.16,1,.3,1) both}@keyframes plRise{from{opacity:0;transform:translateY(16px)}}
.pl-hd{display:flex;align-items:flex-end;justify-content:space-between;gap:20px;flex-wrap:wrap}
.pl-hd h1{margin:0;font:900 38px/1 Inter;letter-spacing:-.04em}
.pl-sub{display:flex;align-items:center;gap:8px;margin-top:10px;color:#8f8f8f;font-size:13.5px}
.pl-sub i{width:7px;height:7px;border-radius:50%;background:#f5f5f5;animation:plPing 2.4s ease-out infinite}
@keyframes plPing{0%{box-shadow:0 0 0 0 rgba(255,255,255,.45)}70%,100%{box-shadow:0 0 0 9px rgba(255,255,255,0)}}
.pl-rf{display:inline-flex;align-items:center;gap:8px;min-height:54px;padding:0 18px;border-radius:18px;border:1px solid rgba(255,255,255,.08);background:rgba(255,255,255,.035);color:#f5f5f5;font:700 14px Inter;cursor:pointer;transition:border-color .25s}.pl-rf:hover{border-color:#555}.pl-rf[disabled]{opacity:.6;cursor:default}.pl-rf.go svg{animation:plSpin .9s linear infinite}@keyframes plSpin{to{transform:rotate(360deg)}}
.pl-rf[aria-pressed=true]{color:#8f8f8f}
.pl-nav{display:flex;align-items:center;gap:2px;box-sizing:border-box;min-height:54px;padding:4px;border-radius:18px;border:1px solid rgba(255,255,255,.08);background:rgba(255,255,255,.035)}.pl-nav.past{border-color:rgba(255,255,255,.4)}
.pl-nav button{width:42px;height:44px;border:0;border-radius:13px;background:transparent;color:#f5f5f5;display:grid;place-items:center;cursor:pointer;transition:background .25s}.pl-nav button:hover:not(:disabled){background:rgba(255,255,255,.1)}.pl-nav button:disabled{opacity:.25;cursor:default}
.pl-nav label{position:relative;margin:0!important;color:#f5f5f5;letter-spacing:0;text-transform:none;min-width:128px;height:44px;border-radius:13px;display:grid;place-items:center;padding:0 8px;font:700 14px Inter;white-space:nowrap;cursor:pointer}.pl-nav label:hover{background:rgba(255,255,255,.06)}.pl-nav input{position:absolute;inset:0;width:100%;height:100%;margin:0;padding:0;border:0;min-height:0;opacity:0;cursor:pointer;color-scheme:dark}.pl-nav label:focus-within{outline:2px solid #f5f5f5}
.pl-seg{display:flex;gap:4px;padding:5px;border-radius:18px;background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.08)}
.pl-seg button{min-height:44px;padding:0 20px;border:0;border-radius:13px;background:transparent;color:#a8a8a8;font:600 14.5px Inter;cursor:pointer;transition:background .3s,color .3s,box-shadow .3s}
.pl-seg button:hover{color:#f5f5f5}.pl-seg button.on{background:linear-gradient(135deg,#fff,#d9d9d9);color:#0a0a0a;font-weight:800;box-shadow:0 8px 26px -8px rgba(255,255,255,.45)}
.pl-cd{position:relative;min-width:0;border-radius:24px;background:linear-gradient(180deg,rgba(255,255,255,.05),rgba(255,255,255,.012));border:1px solid rgba(255,255,255,.085);box-shadow:inset 0 1px 0 rgba(255,255,255,.06),0 30px 70px -40px #000;transition:transform .5s cubic-bezier(.16,1,.3,1),border-color .3s}
.pl-cd:hover{transform:translateY(-3px);border-color:rgba(255,255,255,.2)}
.pl-cd::after{content:"";position:absolute;inset:0;border-radius:inherit;background:radial-gradient(420px circle at var(--mx,-500px) var(--my,-500px),rgba(255,255,255,.05),transparent 60%) fixed;pointer-events:none}
.pl-lb{display:flex;justify-content:space-between;align-items:center;gap:8px;color:#8f8f8f;font:500 11px "JetBrains Mono",monospace;letter-spacing:.16em;text-transform:uppercase}
.pl-lb span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pl-r1{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px;margin-top:30px}
.pl-r1 .pl-cd{padding:28px 28px 26px;min-height:150px}
.pl-big{margin-top:24px;font:900 46px/1 Inter;letter-spacing:-.045em;font-variant-numeric:tabular-nums;white-space:nowrap}
.pl-note{margin-top:14px;color:#8f8f8f;font-size:13.5px}
.pl-hero{background:linear-gradient(135deg,#fafafa,#d4d4d4 70%,#b5b5b5)!important;color:#0a0a0a;border-color:#fff!important;box-shadow:0 30px 80px -30px rgba(255,255,255,.35)!important;overflow:hidden}
.pl-hero .pl-lb{color:#3a3a3a}.pl-hero .pl-note{color:#3a3a3a}.pl-hero svg.sp{position:absolute;right:22px;bottom:20px;width:46%;height:46px;color:#555}
.pl-r2{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:16px;margin-top:20px}
.pl-r2 .pl-cd{padding:20px 20px 22px}.pl-r2 b{display:block;margin-top:18px;font:800 25px/1 Inter;letter-spacing:-.03em;font-variant-numeric:tabular-nums;white-space:nowrap}
.pl-r2 small{display:block;margin-top:8px;color:#6f6f6f;font-size:12px}
.pl-r3{display:grid;grid-template-columns:minmax(0,1.75fr) minmax(0,1fr);gap:20px;margin-top:20px}
.pl-sec{padding:24px 26px}.pl-sec h2{margin:0;font:800 17px Inter;letter-spacing:-.02em}
.pl-ch{position:relative;height:250px;margin-top:20px;cursor:crosshair}.pl-ch svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.pl-ax{display:flex;justify-content:space-between;margin-top:10px;color:#6f6f6f;font:500 10.5px 'JetBrains Mono',monospace}
.pl-tip{position:absolute;top:0;padding:9px 12px;border-radius:12px;background:#f5f5f5;color:#0a0a0a;font-size:12px;white-space:nowrap;pointer-events:none;opacity:0;transition:opacity .2s;box-shadow:0 12px 30px rgba(0,0,0,.5)}
.pl-tip b{display:block;font:800 15px Inter}.pl-dot{position:absolute;width:10px;height:10px;margin:-5px 0 0 -5px;border-radius:50%;background:#fff;box-shadow:0 0 0 5px rgba(255,255,255,.18);opacity:0;transition:opacity .2s;pointer-events:none}
.pl-vl{position:absolute;top:0;bottom:0;width:1px;background:linear-gradient(rgba(255,255,255,.35),transparent);opacity:0;transition:opacity .2s;pointer-events:none}
.pl-md{margin-top:14px}.pl-md>div{padding:14px 0;border-bottom:1px solid rgba(255,255,255,.06)}.pl-md>div:last-child{border-bottom:0}
.pl-md .t{display:flex;justify-content:space-between;gap:10px;font-weight:700;font-size:14px}.pl-md .t span:last-child{font-variant-numeric:tabular-nums}
.pl-md .bar{height:6px;margin-top:10px;border-radius:9px;background:rgba(255,255,255,.07);overflow:hidden}.pl-md .bar i{display:block;height:100%;width:0;border-radius:9px;transition:width 1.1s cubic-bezier(.16,1,.3,1)}
.pl-md small{display:block;margin-top:8px;color:#8f8f8f;font-size:12px}
.pl-empty{padding:30px 0;color:#8f8f8f;font-size:14px}
@media(max-width:1250px){.pl-r2{grid-template-columns:repeat(3,minmax(0,1fr))}.pl-big{font-size:38px}}
@media(max-width:980px){.plt{padding:20px 16px 90px}.pl-r1,.pl-r3{grid-template-columns:1fr}.pl-r2{grid-template-columns:repeat(2,minmax(0,1fr))}.pl-hd h1{font-size:30px}}
@media(max-width:640px){.pl-hd>div:last-child{width:100%}.pl-nav,.pl-seg{width:100%;box-sizing:border-box}.pl-nav{order:-2;border-color:rgba(255,255,255,.2)}.pl-nav label{flex:1;font-size:16px}.pl-nav button{width:56px}.pl-seg{order:-1}.pl-seg button{flex:1}.pl-rf{flex:1;justify-content:center;padding-left:10px!important;padding-right:10px!important;white-space:nowrap;font-size:13.5px!important}}
@media(prefers-reduced-motion:reduce){.pl-rise,.pl-sub i{animation:none}.pl-cd,.pl-md .bar i{transition:none}}`;
  let D = null, DAYS = "jour", JOUR = null, root = null, SEQ = 0;   // JOUR : journée passée affichée (AAAA-MM-JJ), null = aujourd'hui
  const plus = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
  const jl = (d, o) => new Date(d + "T12:00:00Z").toLocaleDateString("fr-FR", { timeZone: "UTC", ...o });
  function goto(d) { if (!D) return; if (d < D.debut) d = D.debut; JOUR = d >= D.auj ? null : d; DAYS = "jour"; load(); if (window.VENTES) VENTES.load("jour", JOUR); }
  const ago = t => { if (!t) return "aucune vente Twizz lue pour l'instant"; const m = Math.round((Date.now() - t) / 60e3); return "Dernière vente lue sur Twizz " + (m < 1 ? "à l'instant" : m < 60 ? "il y a " + m + " min" : m < 1440 ? "il y a " + Math.round(m / 60) + " h" : "il y a " + Math.round(m / 1440) + " j"); };
  function count(el, to) {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches, from = +el.dataset.v || 0; el.dataset.v = to;
    if (still) { el.textContent = (el.dataset.pre || "") + eur(to); return; }
    const t0 = performance.now(), step = now => { const p = Math.min(1, (now - t0) / 1000), e = 1 - Math.pow(1 - p, 4); el.textContent = (el.dataset.pre || "") + eur(from + (to - from) * e); if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
  function chart() {
    const S = D.series, n = S.length, max = Math.max(50, ...S.map(x => x.v)) * 1.15, X = i => i / (n - 1) * 100, Y = v => 100 - v / max * 100;
    let line = "M0 " + Y(S[0].v).toFixed(2);
    for (let i = 0; i < n - 1; i++) { const p0 = S[Math.max(0, i - 1)].v, p1 = S[i].v, p2 = S[i + 1].v, p3 = S[Math.min(n - 1, i + 2)].v, dx = X(1) / 3;
      line += ` C${(X(i) + dx).toFixed(2)} ${Y(p1 + (p2 - p0) / 6).toFixed(2)} ${(X(i + 1) - dx).toFixed(2)} ${Y(p2 - (p3 - p1) / 6).toFixed(2)} ${X(i + 1).toFixed(2)} ${Y(p2).toFixed(2)}`; }
    const grid = [25, 50, 75].map(y => `<line x1="0" x2="100" y1="${y}" y2="${y}" stroke="rgba(255,255,255,.06)" stroke-width="1" vector-effect="non-scaling-stroke"/>`).join("");
    const box = root.querySelector(".pl-ch");
    box.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="plA" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>${grid}
      <path d="${line} L100 100 L0 100 Z" fill="url(#plA)"/><path class="ln" d="${line}" fill="none" stroke="#f5f5f5" stroke-width="2.2" vector-effect="non-scaling-stroke"/></svg>
      <span class="pl-vl"></span><span class="pl-dot"></span><div class="pl-tip"><span></span><b></b></div>`;
    const ln = box.querySelector(".ln"); try { const L = ln.getTotalLength(); if (L && !matchMedia("(prefers-reduced-motion: reduce)").matches) { ln.style.strokeDasharray = L; ln.style.strokeDashoffset = L; ln.getBoundingClientRect(); ln.style.transition = "stroke-dashoffset 1.6s cubic-bezier(.16,1,.3,1)"; ln.style.strokeDashoffset = 0; } } catch (e) {}
    const tip = box.querySelector(".pl-tip"), dot = box.querySelector(".pl-dot"), vl = box.querySelector(".pl-vl");
    box.onmousemove = e => { const b = box.getBoundingClientRect(), i = Math.max(0, Math.min(n - 1, Math.round((e.clientX - b.left) / b.width * (n - 1)))), x = X(i), y = Y(S[i].v);
      [tip, dot, vl].forEach(el => el.style.opacity = 1); dot.style.left = vl.style.left = x + "%"; dot.style.top = y + "%";
      tip.style.left = x + "%"; tip.style.top = Math.max(0, y - 22) + "%"; tip.style.transform = `translate(${i > n - 3 ? "-100%" : i < 2 ? "0" : "-50%"},-100%)`;
      tip.querySelector("span").textContent = S[i].d.slice(8) + "/" + S[i].d.slice(5, 7); tip.querySelector("b").textContent = eur(S[i].v); };
    box.onclick = e => { const b = box.getBoundingClientRect(); goto(S[Math.max(0, Math.min(n - 1, Math.round((e.clientX - b.left) / b.width * (n - 1))))].d); };   // clic sur la courbe : ouvre cette journée
    box.onmouseleave = () => [tip, dot, vl].forEach(el => el.style.opacity = 0);
    root.querySelector(".pl-ax").innerHTML = S.filter((x, i) => i % 2 === 0).map(x => `<span>${x.d.slice(8)}/${x.d.slice(5, 7)}</span>`).join("");
  }
  function paint() {
    const q = s => root.querySelector(s), S = D.sums;
    q(".pl-sub span").textContent = ago(D.last);
    root.querySelectorAll(".pl-seg button").forEach(b => { const on = b.dataset.d === DAYS && !JOUR; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
    const cur = JOUR || D.auj, y = plus(D.auj, -1), nv = q(".pl-nav"); q("#plDay").textContent = DAYS !== "jour" ? "Voir un jour" : cur === D.auj ? jl(cur, { weekday: "short", day: "numeric", month: "short" }) : (cur === y ? "Hier · " : "") + jl(cur, { weekday: "short", day: "numeric", month: "short" });
    nv.classList.toggle("past", !!JOUR); q("#plPrev").disabled = cur <= D.debut; q("#plNext").disabled = !JOUR; const pk = q("#plPick"); pk.min = D.debut; pk.max = D.auj; pk.value = cur;
    q("[data-n=net]").textContent = JOUR ? jl(JOUR, { weekday: "long", day: "numeric", month: "long" }) : "";
    count(q("[data-k=net]"), D.net); count(q("[data-k=today]"), D.today.net); count(q("[data-k=reste]"), D.reste);
    q("[data-n=today]").textContent = D.today.n ? D.today.n + " vente" + (D.today.n > 1 ? "s" : "") + " depuis 1 h du matin" : "pas encore de vente aujourd'hui";
    q("[data-n=reste]").textContent = "après les modèles (" + eur(D.part) + ") et l'agence (" + eur(D.commission) + ")";
    [["chat", S.chat], ["coll", S.coll], ["abo", S.abo], ["live", S.live], ["push", S.push], ["part", D.part]].forEach(([k, v]) => count(q(`[data-k=${k}]`), v));
    q("[data-n=chat]").textContent = "dont " + eur(D.commission) + " pour l'agence (" + String(D.pct).replace(".", ",") + " %)";
    const MS = D.models.filter(m => !m.archived), top = Math.max(1, ...MS.map(m => m.net));   // modèles retirées : cachées (leurs ventes restent dans les totaux)
    q(".pl-md").innerHTML = MS.length ? MS.map((m, i) => `<div><div class="t"><span>${esc(m.name)}</span><span>${eur(m.net)}</span></div><div class="bar"><i style="background:${i ? "#8f8f8f" : "#f5f5f5"}" data-w="${Math.max(1.5, m.net / top * 100).toFixed(1)}%"></i></div><small>${m.chat > 0 ? "dont " + eur(m.chat) + " de chatting" : "aucune vente de chatting"} · sa part ${eur(m.part)}</small></div>`).join("")
      : `<div class="pl-empty">Aucune vente sur cette période.</div>`;
    requestAnimationFrame(() => requestAnimationFrame(() => root.querySelectorAll(".pl-md .bar i").forEach(i => i.style.width = i.dataset.w)));
    chart();
  }
  async function load() { const n = ++SEQ; try { const r = await api("/api/admin/pilotage?per=" + DAYS + (JOUR ? "&jour=" + JOUR : "")); if (n !== SEQ) return; D = r; paint(); if (window.VENTES) VENTES.setModels(D.models); } catch (e) { root.querySelector(".pl-sub span").textContent = "Les chiffres ne se chargent pas : " + (e.message || "erreur"); } }
  const card = (k, l, i, extra = "") => `<div class="pl-cd"><div class="pl-lb"><span>${l}</span>${svg(IC[i], 16)}</div><b data-k="${k}">–</b>${extra}</div>`;
  async function mount(host) {
    if (!document.getElementById("plCss")) { const st = document.createElement("style"); st.id = "plCss"; st.textContent = CSS; document.head.appendChild(st);
      const f = document.createElement("link"); f.rel = "stylesheet"; f.href = "https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500&display=swap"; document.head.appendChild(f); }
    host.innerHTML = `<div class="plt">
      <div class="pl-hd pl-rise"><div><h1>Accueil</h1><div class="pl-sub"><i></i><span>Lecture de Twizz…</span></div></div>
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><button class="pl-rf" id="plRf" aria-label="Rafraîchir les chiffres" title="Rafraîchir les chiffres"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 0 0-14.500-4.300L4 8.500M4 4v4.500h4.500M4 13a8 8 0 0 0 14.500 4.300L20 15.500M20 20v-4.500h-4.500"/></svg><span>Rafraîchir</span></button><button class="pl-rf" id="plAn" aria-pressed="false"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12Z"/><circle cx="12" cy="12" r="2.800"/><path class="ba" d="M4 4l16 16"/></svg><span></span></button><div class="pl-nav" role="group" aria-label="Journée affichée"><button id="plPrev" aria-label="Jour précédent" title="Jour précédent">${svg('<path d="m14 6-6 6 6 6"/>')}</button><label title="Choisir une date"><span id="plDay">–</span><input type="date" id="plPick" aria-label="Choisir une date"></label><button id="plNext" aria-label="Jour suivant" title="Jour suivant">${svg('<path d="m10 6 6 6-6 6"/>')}</button></div><div class="pl-seg" role="group" aria-label="Période"><button data-d="jour">Aujourd'hui</button><button data-d="quinzaine">Quinzaine</button><button data-d="mois">Mois</button></div></div></div>
      <div class="pl-r1 pl-rise" style="animation-delay:.08s">
        <div class="pl-cd pl-hero"><div class="pl-lb"><span>Net encaissé</span>${svg(IC.euro)}</div><div class="pl-big" data-k="net">–</div><div class="pl-note" data-n="net"></div>
          <svg class="sp" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><path d="M0 34 C12 30 18 26 28 27 S44 16 56 19 S74 8 84 11 S94 4 100 3" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/></svg></div>
        <div class="pl-cd"><div class="pl-lb"><span>Aujourd'hui</span>${svg(IC.sun)}</div><div class="pl-big" data-k="today" data-pre="+ ">–</div><div class="pl-note" data-n="today"></div></div>
        <div class="pl-cd"><div class="pl-lb"><span>Il vous reste</span>${svg(IC.star)}</div><div class="pl-big" data-k="reste">–</div><div class="pl-note" data-n="reste"></div></div></div>
      <div class="pl-r2 pl-rise" style="animation-delay:.16s">${card("chat", "Chatting", "chat", '<small data-n="chat"></small>')}${card("coll", "Collections", "coll")}${card("abo", "Abonnements", "heart")}${card("live", "Lives", "live")}${card("push", "Push", "push")}${card("part", "Part modèles", "clock")}</div>
      <div class="pl-r3 pl-rise" style="animation-delay:.24s">
        <section class="pl-cd pl-sec"><h2>Tendance — net par jour</h2><div class="pl-ch"></div><div class="pl-ax"></div></section>
        <section class="pl-cd pl-sec"><h2>Modèles</h2><div class="pl-md"></div></section></div></div>`;
    host.style.maxWidth = "none"; host.style.padding = "0"; root = host.firstElementChild;
    root.querySelectorAll(".pl-seg button").forEach(b => b.onclick = () => { DAYS = b.dataset.d; JOUR = null; load(); if (window.VENTES) VENTES.load(DAYS, null); });
    root.querySelector("#plPrev").onclick = () => D && goto(plus(JOUR || D.auj, -1)); root.querySelector("#plNext").onclick = () => D && JOUR && goto(plus(JOUR, 1));
    const pk = root.querySelector("#plPick"); pk.onclick = () => { try { pk.showPicker(); } catch (e) {} }; pk.onchange = () => { if (/^20\d\d-/.test(pk.value)) goto(pk.value); };
    const an = root.querySelector("#plAn"), anim = () => { const off = !!window.VENTES && VENTES.anim() === false; an.setAttribute("aria-pressed", off); an.querySelector("span").textContent = off ? "Afficher l'animation" : "Masquer l'animation"; an.querySelector(".ba").style.display = off ? "none" : ""; };
    an.onclick = () => { if (window.VENTES) VENTES.anim(!VENTES.anim()); anim(); }; anim();
    const rf = root.querySelector("#plRf"); rf.onclick = async () => { if (rf.disabled) return; rf.disabled = true; rf.classList.add("go"); const lab = rf.querySelector("span"); lab.textContent = "Lecture de Twizz…"; let ok = true;
      try { await api("/api/admin/twizz/sync", { body: {} }); } catch (e) { ok = false; }   // relit Twizz tout de suite, puis recharge les chiffres
      await load(); if (window.VENTES) VENTES.load(DAYS, JOUR); rf.classList.remove("go"); lab.textContent = ok ? "À jour" : "Twizz ne répond pas"; setTimeout(() => { lab.textContent = "Rafraîchir"; rf.disabled = false; }, ok ? 1800 : 3500); };
    if (window.VENTES) VENTES.mount(root, DAYS, []);
    addEventListener("mousemove", e => { document.documentElement.style.setProperty("--mx", e.clientX + "px"); document.documentElement.style.setProperty("--my", e.clientY + "px"); }, { passive: true });
    await load(); setInterval(() => { if (!document.hidden) load(); }, 60000);
  }
  window.PILOT = { mount };
})();
