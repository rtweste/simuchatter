// La coquille : elle ne s'arrête jamais. Quand une nouvelle partie de l'univers arrive, elle la charge
// derrière celle qu'on regarde, lui passe l'état exact du moment, puis les fond l'une dans l'autre.
const $ = i => document.getElementById(i), D = document; let actuel = null, venant = null, ver = null, parti = false, son = null, verSon = null;
const lit = async (u, o) => { const r = await fetch(u, o); if (!r.ok) throw Error(r.status); return r.json(); };
const etatServeur = lit('/api/univers').catch(() => ({}));
// l'état : du monde en cours s'il y en a un, sinon de la dernière sauvegarde
window.etatDe = async () => actuel?.contentWindow.univers?.etat?.() || (await etatServeur).etat || null;
window.garde = e => fetch('/api/univers', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(e), keepalive: true }).catch(() => {});
window.entend = e => { try { son?.suit(e); } catch (x) {} }; window.evene = (k, o) => { try { son?.evene(k, o); } catch (x) {} }; window.enMarche = () => parti;
window.pret = w => { if (!venant || venant.contentWindow !== w) return; const a = actuel, n = venant; venant = null; actuel = n; n.classList.add('on'); w.focus(); if (a) setTimeout(() => { a.contentWindow.univers?.fin?.(); a.remove(); }, 4300); };
function charge(v) { if (venant) venant.remove(); venant = D.createElement('iframe'); venant.src = 'monde.html?v=' + v; venant.allow = 'autoplay; fullscreen'; venant.title = 'Univers'; D.body.insertBefore(venant, $('seuil')); }
async function chargeSon(v) { const m = await import('./son.js?v=' + v), n = m.sons(son?.ctx); if (son) son.eteint(5); son = n; if (parti) son.demarre(); }
async function veille() { try { const q = await lit('/api/univers/version'); if (q.v !== ver) { ver = q.v; charge(q.v); } if (q.s !== verSon) { verSon = q.s; chargeSon(q.s).catch(() => {}); } const c = $('chantier'); if (c.textContent !== q.mot) { c.classList.remove('on'); setTimeout(() => { c.textContent = q.mot; c.classList.toggle('on', parti && !!q.mot); }, 1500); } else c.classList.toggle('on', parti && !!q.mot); } catch (e) {} setTimeout(veille, 12000); }
$('seuil').onclick = () => { if (!son) { $('seuil').querySelector('span').textContent = 'Une seconde, le son arrive…'; return setTimeout(() => { $('seuil').querySelector('span').textContent = 'Clique quand tu es prêt.'; }, 1200); } parti = true; $('seuil').classList.add('off'); D.documentElement.requestFullscreen?.().catch(() => {}); son?.demarre(); actuel?.contentWindow.focus(); setTimeout(() => $('chantier').classList.toggle('on', !!$('chantier').textContent), 6000); };
for (const t of ['pointerdown', 'keydown', 'touchend']) addEventListener(t, () => son?.reveille?.(), true); window.reveille = () => son?.reveille?.();
let tv; window.bouge = () => { D.body.classList.add('vif'); clearTimeout(tv); tv = setTimeout(() => D.body.classList.remove('vif'), 2500); }; addEventListener('pointermove', bouge); veille();
