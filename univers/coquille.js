// La coquille : elle ne s'arrête jamais. Quand une nouvelle partie de l'univers arrive, elle la charge
// derrière celle qu'on regarde, lui passe l'état exact du moment, puis les fond l'une dans l'autre.
const $ = i => document.getElementById(i), D = document; let actuel = null, venant = null, ver = null, parti = false, son = null, verSon = null;
const lit = async (u, o) => { const r = await fetch(u, o); if (!r.ok) throw Error(r.status); return r.json(); };
const etatServeur = lit('/api/univers').catch(() => ({}));
// l'état : du monde en cours s'il y en a un, sinon de la dernière sauvegarde
window.etatDe = async () => actuel?.contentWindow.univers?.etat?.() || (await etatServeur).etat || null;
window.matiereDe = async () => actuel?.contentWindow.univers?.matiere?.() || null;
window.garde = e => fetch('/api/univers', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(e), keepalive: true }).catch(() => {});
window.entend = e => { try { son?.suit(e); } catch (x) {} }; window.evene = (k, o) => { try { son?.evene(k, o); } catch (x) {} }; window.enMarche = () => parti;
window.pret = w => { if (!venant || venant.contentWindow !== w) return; const a = actuel, n = venant; venant = null; actuel = n; n.classList.add('on'); w.focus(); if (a) setTimeout(() => { a.contentWindow.univers?.fin?.(); a.remove(); }, 4300); };
function charge(v) { if (venant) venant.remove(); venant = D.createElement('iframe'); venant.src = 'monde.html?v=' + v; venant.allow = 'autoplay; fullscreen'; venant.title = 'Univers'; D.body.insertBefore(venant, $('seuil')); }
let modSon = null; async function chargeSon(v) { const m = modSon = await import('./son.js?v=' + v), n = m.sons(son?.ctx); if (son) son.eteint(5); son = n; if (parti) son.demarre(); }
// la ligne du bas : l'étape en cours, son avancement, et depuis quand
let montre = false, eta = null; function etape(q) { if (!eta || eta.mot !== q.mot || eta.p !== (q.p || 0)) eta = { mot: q.mot, p: q.p || 0, t0: performance.now() - (q.d || 0) * 1000 }; }
setInterval(() => { const c = $('chantier'), v = montre && eta?.mot; c.classList.toggle('on', !!v); if (!v) return; const s = Math.floor((performance.now() - eta.t0) / 1000); c.querySelector('span').textContent = eta.mot; c.querySelector('i').textContent = `${eta.p} %  ·  ${s >= 3600 ? '' : `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`}`; c.querySelector('u').style.width = eta.p + '%'; }, 500);
async function veille() { try { const q = await lit('/api/univers/version'); if (q.v !== ver) { ver = q.v; charge(q.v); } if (q.s !== verSon) { verSon = q.s; chargeSon(q.s).catch(() => {}); } etape(q); } catch (e) {} setTimeout(veille, 700); }
// le gardien du son : s'il devient muet ou se fige (sortie audio changée, navigateur qui l'endort), il repart à neuf
let muet = 0, tAv = -1; setInterval(() => { if (!parti || !son || !modSon || D.hidden) { muet = 0; return; } const t = son.ctx.currentTime, n = son.niveau?.() ?? 1, ko = son.ctx.state !== 'running' || t === tAv || !(n > 1e-4); tAv = t; muet = ko ? muet + 1 : 0; if (muet === 2) son.ctx.resume?.().catch(() => {}); if (muet >= 5) { muet = 0; const a = son; try { son = modSon.sons(); son.demarre(); } catch (e) { son = a; return; } try { a.eteint(.1); a.ctx.close(); } catch (e) {} } }, 1000);
$('seuil').onclick = () => { if (!son) { $('seuil').querySelector('span').textContent = 'Une seconde, le son arrive…'; return setTimeout(() => { $('seuil').querySelector('span').textContent = 'Clique quand tu es prêt.'; }, 1200); } parti = true; $('seuil').classList.add('off'); D.documentElement.requestFullscreen?.().catch(() => {}); son?.demarre(); actuel?.contentWindow.focus(); setTimeout(() => { montre = true; }, 5000); };
for (const t of ['pointerdown', 'keydown', 'touchend']) addEventListener(t, () => son?.reveille?.(), true); window.reveille = () => son?.reveille?.();
let tv; window.bouge = () => { D.body.classList.add('vif'); clearTimeout(tv); tv = setTimeout(() => D.body.classList.remove('vif'), 2500); }; addEventListener('pointermove', bouge); veille();
