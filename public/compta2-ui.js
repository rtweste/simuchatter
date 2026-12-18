// Compta du fondateur (maquette « Refonte CRM ») : net, part des modèles, agence, reste, où va l'argent, par modèle, partage entre associés
window.COMPTA2 = (() => {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const eur = x => (Math.round((x || 0) * 100) / 100).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
  const pc = x => (Math.round(x * 10) / 10).toLocaleString("fr-FR") + " %";
  const CSS = `
.c2{box-sizing:border-box;width:100%;max-width:1320px;margin:0 auto;padding:34px 40px 70px;color:#f5f5f5;font-family:Inter,system-ui,sans-serif}
.c2-rise{animation:c2Rise .9s cubic-bezier(.16,1,.3,1) both}@keyframes c2Rise{from{opacity:0;transform:translateY(16px)}}
.c2-hd{display:flex;align-items:flex-end;justify-content:space-between;gap:20px;flex-wrap:wrap}
.c2-hd h1{margin:0;font:900 38px/1 Inter;letter-spacing:-.04em}
.c2-sub{display:flex;align-items:center;gap:8px;margin-top:10px;color:#8f8f8f;font-size:13.5px}.c2-sub i{width:7px;height:7px;border-radius:50%;background:#f5f5f5}
.c2-mn{display:flex;align-items:center;gap:6px;padding:5px;border-radius:18px;background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.08)}
.c2-mn button{width:44px;height:44px;border:0;border-radius:13px;background:transparent;color:#a8a8a8;font-size:18px;cursor:pointer}.c2-mn button:hover{background:rgba(255,255,255,.06);color:#fff}
.c2-mn b{min-width:150px;text-align:center;font:800 15px Inter}
.c2-mn .det{width:auto;padding:0 14px;font:600 13px Inter;border-left:1px solid rgba(255,255,255,.08);border-radius:0 13px 13px 0}
.c2-cd{position:relative;min-width:0;border-radius:24px;background:linear-gradient(180deg,rgba(255,255,255,.05),rgba(255,255,255,.012));border:1px solid rgba(255,255,255,.085);box-shadow:inset 0 1px 0 rgba(255,255,255,.06),0 30px 70px -40px #000;transition:transform .5s cubic-bezier(.16,1,.3,1),border-color .3s}
.c2-k .c2-cd:hover{transform:translateY(-3px);border-color:rgba(255,255,255,.2)}
.c2-k{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:18px;margin-top:30px}
.c2-k .c2-cd{padding:24px 24px 22px}.c2-lb{color:#8f8f8f;font:500 11px "JetBrains Mono",monospace;letter-spacing:.16em;text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.c2-k b{display:block;margin-top:20px;font:900 32px/1 Inter;letter-spacing:-.04em;font-variant-numeric:tabular-nums;white-space:nowrap}
.c2-k small{display:block;margin-top:10px;color:#8f8f8f;font-size:13px}
.c2-k .hero{background:linear-gradient(135deg,#fafafa,#d4d4d4 70%,#b5b5b5);color:#0a0a0a;border-color:#fff;box-shadow:0 30px 80px -30px rgba(255,255,255,.35)}.c2-k .hero .c2-lb,.c2-k .hero small{color:#3a3a3a}
.c2-flow{margin-top:18px;padding:22px 24px}.c2-bar{display:flex;gap:4px;height:14px;margin-top:16px;border-radius:9px;overflow:hidden}
.c2-bar i{display:block;height:100%;width:0;transition:width 1.2s cubic-bezier(.16,1,.3,1)}.c2-bar i:nth-child(1){background:#6f6f6f}.c2-bar i:nth-child(2){background:#a8a8a8}.c2-bar i:nth-child(3){background:#f5f5f5}
.c2-leg{display:flex;gap:22px;flex-wrap:wrap;margin-top:12px;color:#8f8f8f;font-size:13px}.c2-leg span:last-child{color:#f5f5f5;font-weight:700}
.c2-g{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);gap:20px;margin-top:18px;align-items:start}
.c2-sec{padding:24px 24px 18px}.c2-sec h2{margin:0 0 10px;font:800 17px Inter;letter-spacing:-.02em}
.c2-t{width:100%;border-collapse:collapse;font-size:14px}.c2-t th,.c2-t td{padding:14px 8px;text-align:right;border-bottom:1px solid rgba(255,255,255,.06);font-variant-numeric:tabular-nums;white-space:nowrap}
.c2-t thead th{color:#8f8f8f;font:500 10.5px "JetBrains Mono",monospace;letter-spacing:.14em;text-transform:uppercase}
.c2-t th:first-child,.c2-t td:first-child{text-align:left}.c2-t tbody th{font-weight:800;text-align:left}.c2-t tr:last-child>*{border-bottom:0}.c2-t small{color:#8f8f8f}
.c2-t tbody tr{transition:background .25s}.c2-t tbody tr:hover{background:rgba(255,255,255,.025)}
.c2-pay{min-height:36px;padding:0 14px;border-radius:11px;border:1px solid #2a2a2a;background:transparent;color:#f5f5f5;font:700 12.5px Inter;cursor:pointer;transition:all .3s}
.c2-pay.on{background:#f5f5f5;border-color:#f5f5f5;color:#0a0a0a}.c2-pay:hover{border-color:#555}
#ptHost .c-card{margin:0;padding:24px;border-radius:24px;background:linear-gradient(180deg,rgba(255,255,255,.05),rgba(255,255,255,.012));border:1px solid rgba(255,255,255,.085)}
#ptHost .c-ch{display:flex;justify-content:space-between;align-items:baseline;gap:10px;margin-bottom:8px}#ptHost .c-ch h3{margin:0;font:800 17px Inter}#ptHost .c-ch h3 em{font-style:normal}#ptHost .c-mut{color:#8f8f8f;font-size:12px}
#ptHost .pt-g{flex-direction:column}
.c2-old{margin-top:30px}
@media(max-width:1200px){.c2-k{grid-template-columns:repeat(2,minmax(0,1fr))}.c2-g{grid-template-columns:1fr}}
@media(max-width:700px){.c2{padding:20px 14px 90px}.c2-k b{font-size:26px}.c2-t{font-size:13px}.c2-t th:nth-child(4),.c2-t td:nth-child(4){display:none}}
@media(prefers-reduced-motion:reduce){.c2-rise{animation:none}.c2-bar i,.c2-cd{transition:none}}`;
  let MK = null, root = null, old = null;
  const months = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  const shift = (mk, d) => { let [y, m] = mk.split("-").map(Number); m += d; if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; } return y + "-" + String(m).padStart(2, "0"); };
  const label = mk => { const [y, m] = mk.split("-").map(Number); return months[m - 1][0].toUpperCase() + months[m - 1].slice(1) + " " + y; };
  async function load() {
    const q = s => root.querySelector(s); q(".c2-mn b").textContent = label(MK);
    let C, A; try { [C, A] = await Promise.all([api("/api/admin/compta?month=" + MK), api("/api/admin/agence?month=" + MK)]); }
    catch (e) { q(".c2-sub span").textContent = "La compta ne se charge pas : " + (e.message || "erreur"); return; }
    const com = {}; (A.models || []).forEach(m => { com[m.id] = m.commission || 0; });
    const net = C.totals.net || 0, cr = C.totals.creators || 0, ag = A.commission || 0, rest = net - cr - ag;
    q(".c2-sub span").textContent = C.running ? "Mois en cours · jour " + C.dayOf + " sur " + C.nDays : C.locked ? "Mois clôturé" : "Mois terminé";
    const K = [["hero", "Net encaissé", net, "reçu de Twizz"], ["", "Part des modèles", cr, "à reverser"], ["", "Agence de chatting", ag, String(A.pct).replace(".", ",") + " % du chatting net"], ["", "Il vous reste", rest, "après les modèles et l'agence"]];
    q(".c2-k").innerHTML = K.map(([c, l, v, s]) => `<div class="c2-cd ${c}"><div class="c2-lb">${l}</div><b>${eur(v)}</b><small>${s}</small></div>`).join("");
    const w = net > 0 ? [cr / net * 100, ag / net * 100, Math.max(0, rest / net * 100)] : [0, 0, 0];
    q(".c2-leg").innerHTML = `<span>Modèles · ${pc(w[0])}</span><span>Agence · ${pc(w[1])}</span><span>Vous · ${pc(w[2])}</span>`;
    const bars = root.querySelectorAll(".c2-bar i"); requestAnimationFrame(() => requestAnimationFrame(() => bars.forEach((b, i) => b.style.width = w[i] + "%")));
    const ms = (C.models || []).filter(m => m.net || m.creatorPay || m.creatorPaid).sort((a, b) => b.net - a.net);
    q(".c2-t tbody").innerHTML = ms.length ? ms.map(m => { const c = com[m.id] || 0, paid = !!m.creatorPaid;
      return `<tr><th scope="row">${esc(m.name)}</th><td>${eur(m.net)}</td><td>${eur(m.creatorPay)} <small>· ${String(m.creator_pct).replace(".", ",")} %</small></td><td>${eur(c)}</td><td>${eur(m.net - m.creatorPay - c)}</td>
        <td><button class="c2-pay ${paid ? "on" : ""}" data-id="${m.id}" aria-pressed="${paid}">${paid ? "Payée ✓" : "À payer"}</button></td></tr>`; }).join("")
      : `<tr><td colspan="6" style="text-align:left;color:#8f8f8f">Aucune vente ce mois-ci.</td></tr>`;
    root.querySelectorAll(".c2-pay").forEach(b => b.onclick = async () => { const on = b.classList.contains("on"); b.disabled = true;
      try { await api("/api/admin/creator-paid", { body: { month: MK, model_id: +b.dataset.id, paid: !on } }); await load(); } catch (e) { notify("Impossible", e.message, "err"); b.disabled = false; } });
    if (window.PARTAGE) PARTAGE.load(MK);
  }
  function mount(mk) {
    if (!document.getElementById("c2Css")) { const st = document.createElement("style"); st.id = "c2Css"; st.textContent = CSS; document.head.appendChild(st); }
    MK = mk; old = document.getElementById("root"); const main = old.parentNode;
    root = document.createElement("div"); root.className = "c2"; main.insertBefore(root, old); old.hidden = true; old.classList.add("c2-old");
    root.innerHTML = `<div class="c2-hd c2-rise"><div><h1>Compta</h1><div class="c2-sub"><i></i><span>Chargement…</span></div></div>
      <div class="c2-mn"><button data-m="-1" aria-label="Mois précédent">‹</button><b></b><button data-m="1" aria-label="Mois suivant">›</button><button class="det" aria-expanded="false">Vue détaillée</button></div></div>
      <div class="c2-k c2-rise" style="animation-delay:.08s"></div>
      <div class="c2-cd c2-flow c2-rise" style="animation-delay:.14s"><div class="c2-lb">Où va l'argent</div><div class="c2-bar"><i></i><i></i><i></i></div><div class="c2-leg"></div></div>
      <div class="c2-g c2-rise" style="animation-delay:.2s"><section class="c2-cd c2-sec"><h2>Par modèle</h2><div style="overflow-x:auto"><table class="c2-t"><thead><tr><th scope="col">Modèle</th><th scope="col">Net</th><th scope="col">Sa part</th><th scope="col">Agence</th><th scope="col">Reste</th><th scope="col">Paiement</th></tr></thead><tbody></tbody></table></div></section>
        <div id="ptHost"></div></div>`;
    root.querySelectorAll("[data-m]").forEach(b => b.onclick = () => { MK = shift(MK, +b.dataset.m); load(); });
    const det = root.querySelector(".det"); det.onclick = () => { old.hidden = !old.hidden; det.setAttribute("aria-expanded", !old.hidden); det.textContent = old.hidden ? "Vue détaillée" : "Masquer le détail"; if (!old.hidden) old.scrollIntoView({ behavior: "smooth" }); };
    load();
  }
  return { mount };
})();
