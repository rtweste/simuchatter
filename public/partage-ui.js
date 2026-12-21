// Compta (fondateur) : commission de l'agence de chatting et partage entre associés, frais avancés compris
window.PARTAGE = (() => {
  let P = null, MK = null;
  const fr = n => Number(n || 0).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
  const css = `.pt-g{display:flex;flex-wrap:wrap;gap:16px;margin-top:4px}.pt-g>div{flex:1 1 280px;min-width:0}
.pt-r{display:flex;align-items:center;gap:12px;padding:12px 0;border-bottom:1px solid #1c1c1c}.pt-r:last-child{border-bottom:0}
.pt-r .l{flex:1;min-width:0}.pt-r .l b{display:block;font-weight:700}.pt-r .l small{display:block;font-size:12px;color:#7a7a7a}.pt-r .v{font-weight:800;font-variant-numeric:tabular-nums;white-space:nowrap}
.pt-av{width:38px;height:38px;flex:none;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:800;background:#1c1c1c;border:1px solid #2a2a2a}.pt-av.me{background:#f5f5f5;color:#0a0a0a;border-color:#f5f5f5}
.pt-x{width:44px;height:44px;flex:none;border-radius:12px;background:transparent;border:1px solid #262626;color:#8a8a8a;font-size:18px}.pt-x:hover{color:#ff8a8c;border-color:#5a2a2a}
.pt-tot{margin-top:14px;padding:14px 16px;border-radius:14px;background:#f5f5f5;color:#0a0a0a}.pt-tot small{display:block;font-size:12px;color:#3a3a3a}.pt-tot b{display:block;margin-top:4px;font:900 18px Inter;letter-spacing:-.02em}
.pt-add{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}.pt-add input,.pt-add select{height:44px;border-radius:12px;background:#0f0f0f;border:1px solid #262626;color:#f5f5f5;padding:0 12px;font:600 14px Inter;min-width:0}
.pt-add input[name=l]{flex:2 1 160px}.pt-add input[name=a]{flex:1 1 90px}.pt-add select{flex:1 1 120px}.pt-add button{height:44px;padding:0 16px;border-radius:12px;background:#f5f5f5;color:#0a0a0a;font-weight:800}
.pt-k{display:flex;justify-content:space-between;gap:10px;padding:8px 0;font-size:14px;color:#bdbdbd}.pt-k b{color:#f5f5f5;font-variant-numeric:tabular-nums;white-space:nowrap}`;
  function card() {
    let el = document.getElementById("ptCard"); if (el) return el;
    const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
    el = document.createElement("div"); el.className = "c-card"; el.id = "ptCard"; el.style.setProperty("--d", ".16s");
    const host = document.getElementById("ptHost"), ref = document.getElementById("closeCardM"); host ? host.appendChild(el) : (ref ? ref.parentNode.insertBefore(el, ref) : document.getElementById("vM").appendChild(el)); return el;
  }
  function paint() {
    const el = card(), [n0, n1] = P.names, ex = P.expenses;
    el.innerHTML = `<div class="c-ch"><h3>Partage <em>entre associés</em></h3><span class="c-mut">${esc(P.month.label)}</span></div>
      <div class="pt-g"><div>
        <div class="pt-k"><span>CA net reçu de Twizz</span><b>${fr(P.net)}</b></div>
        <div class="pt-k"><span>Part des modèles</span><b>− ${fr(P.creators)}</b></div>
        <div class="pt-k"><span>Agence de chatting · ${String(P.pct).replace(".", ",")} % du chatting net</span><b>− ${fr(P.agency)}</b></div>
        <div class="pt-k" style="border-top:1px solid #262626;margin-top:4px;padding-top:12px"><span style="color:#f5f5f5;font-weight:700">Il vous reste</span><b>${fr(P.remain)}</b></div>
        <div class="pt-r"><span class="pt-av me">${esc(n0[0])}</span><span class="l"><b>${esc(n0)}</b><small>moitié ${P.owe >= 0 ? "+" : "−"} ${fr(Math.abs(P.owe))} de frais</small></span><span class="v">${fr(P.me)}</span></div>
        <div class="pt-r"><span class="pt-av">${esc(n1[0])}</span><span class="l"><b>${esc(n1)}</b><small>moitié ${P.owe >= 0 ? "−" : "+"} ${fr(Math.abs(P.owe))} de frais</small></span><span class="v">${fr(P.partner)}</span></div>
      </div><div>
        <div class="c-mut" style="margin-bottom:4px">Frais partagés du mois</div>
        ${ex.length ? ex.map(e => `<div class="pt-r"><span class="l"><b>${esc(e.label)}</b><small>payé par ${esc(e.payer === "me" ? n0 : n1)}</small></span><span class="v">${fr(e.amount)}</span><button class="pt-x" data-del="${e.id}" aria-label="Retirer ${esc(e.label)}">×</button></div>`).join("") : `<div class="c-mut" style="padding:12px 0">Aucun frais ce mois-ci.</div>`}
        ${ex.length ? `<div class="pt-tot"><small>${fr(P.total)} de frais, soit ${fr(P.half)} chacun</small><b>${P.owe > 0 ? `${esc(n1)} te doit ${fr(P.owe)}` : P.owe < 0 ? `Tu dois ${fr(-P.owe)} à ${esc(n1)}` : "Vous êtes quittes"}</b></div>` : ""}
        <form class="pt-add" id="ptF"><input name="l" placeholder="Frais (ex. abonnement Claude)" aria-label="Nom du frais"><input name="a" type="number" step="0.01" min="0" placeholder="Montant" aria-label="Montant en euros">
          <select name="p" aria-label="Payé par"><option value="me">payé par ${esc(n0)}</option><option value="partner">payé par ${esc(n1)}</option></select><button>Ajouter</button></form>
      </div></div>`;
    el.querySelector("#ptF").onsubmit = async e => { e.preventDefault(); const f = e.target;
      try { P = await api("/api/admin/partage/frais", { body: { month: MK, label: f.l.value, amount: +f.a.value, payer: f.p.value } }); paint(); } catch (x) { notify("Impossible", x.message, "err"); } };
    el.querySelectorAll("[data-del]").forEach(b => b.onclick = async () => { try { P = await api("/api/admin/partage/frais/" + b.dataset.del, { method: "DELETE" }); paint(); } catch (x) { notify("Impossible", x.message, "err"); } });
  }
  return { async load(mk) { MK = mk; try { P = await api("/api/admin/partage?month=" + mk); paint(); } catch (e) { const el = document.getElementById("ptCard"); if (el) el.remove(); } } };
})();
