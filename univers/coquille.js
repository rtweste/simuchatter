// La coquille : elle ne s'arrête jamais. Quand une nouvelle partie de l'univers arrive, elle la charge
// derrière celle qu'on regarde, lui passe l'état exact du moment, puis les fond l'une dans l'autre.
const $ = i => document.getElementById(i), D = document; let actuel = null, venant = null, ver = null, parti = false, son = null, verSon = null;
const lit = async (u, o) => { const r = await fetch(u, o); if (!r.ok) throw Error(r.status); return r.json(); };
// une panne du serveur n'est pas « pas d'univers » : on attend qu'il réponde. Et la copie d'ici sert si elle est plus avancée.
const etatServeur = (async () => { let q; for (;;) try { q = await lit('/api/univers'); break; } catch (e) { await new Promise(o => setTimeout(o, 1500)); } try { const l = JSON.parse(localStorage.getItem('univers')); if (l && q.etat && l.graine === q.etat.graine && (l.ph > q.etat.ph || l.ph === q.etat.ph && (l.ph === 2 ? l.t > q.etat.t : l.x > q.etat.x))) q.etat = l; } catch (e) {} return q; })();
const copie = () => { try { const e = actuel?.contentWindow.univers?.etat?.(); if (e) localStorage.setItem('univers', JSON.stringify(e)); } catch (x) {} }; addEventListener('pagehide', copie); setInterval(() => { if (parti && !D.hidden) copie(); }, 5000);
// carte graphique qui décroche : on recharge le monde, pas la page
let tPerdu = 0; window.perdu = () => { if (performance.now() - tPerdu < 5000) return; tPerdu = performance.now(); charge(ver); };
// l'état : du monde en cours s'il y en a un, sinon de la dernière sauvegarde
window.etatDe = async () => actuel?.contentWindow.univers?.etat?.() || (await etatServeur).etat || null;
window.matiereDe = async () => actuel?.contentWindow.univers?.matiere?.() || null;
window.garde = e => fetch('/api/univers', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(e), keepalive: true }).catch(() => {});
window.entend = e => { try { son?.suit(e); const m = Math.max(e.lieu?.monde || 0, .6 * (e.lieu?.galaxie || 0)); fond.volume += (.7 - .42 * m - fond.volume) * .01; } catch (x) {} }; window.evene = (k, o) => { try { son?.evene(k, o); } catch (x) {} }; window.enMarche = () => parti;
window.pret = w => { if (!venant || venant.contentWindow !== w) return; const a = actuel, n = venant; venant = null; actuel = n; n.classList.add('on'); w.focus(); if (a) setTimeout(() => { a.contentWindow.univers?.fin?.(); a.remove(); }, 4300); };
function charge(v) { if (venant) venant.remove(); venant = D.createElement('iframe'); venant.src = 'monde.html?v=' + v; venant.allow = 'autoplay; fullscreen'; venant.title = 'Univers'; D.body.insertBefore(venant, $('seuil')); }
// un fond sonore en vrai fichier, joué comme n'importe quelle vidéo : il ne dépend pas du son fabriqué en direct
const fond = new Audio('souffle.mp3'); fond.loop = true; fond.preload = 'auto'; fond.volume = .7; let errFond = ''; const joue = () => { if (parti && fond.paused) fond.play().then(() => { errFond = ''; }, e => { errFond = e.name; }); };
let modSon = null; async function chargeSon(v) { const m = modSon = await import('./son.js?v=' + v), n = m.sons(son?.ctx); if (son) son.eteint(5); son = n; if (parti) son.demarre(); }
// la ligne du bas : l'étape en cours, son avancement, et depuis quand
let montre = false, eta = null; function etape(q) { if (!eta || eta.mot !== q.mot || eta.p !== (q.p || 0)) eta = { mot: q.mot, p: q.p || 0, t0: performance.now() - (q.d || 0) * 1000 }; }
setInterval(() => { const c = $('chantier'), v = montre && eta?.mot; c.classList.toggle('on', !!v); if (!v) return; const s = Math.floor((performance.now() - eta.t0) / 1000); c.querySelector('span').textContent = eta.mot; c.querySelector('i').textContent = `${eta.p} %  ·  ${s >= 3600 ? '' : `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`}`; c.querySelector('u').style.width = eta.p + '%'; }, 500);
async function veille() { try { const q = await lit('/api/univers/version'); if (q.v !== ver) { ver = q.v; charge(q.v); } if (q.s !== verSon) { verSon = q.s; chargeSon(q.s).catch(() => {}); } etape(q); } catch (e) {} setTimeout(veille, 700); }
// le gardien du son : s'il devient muet ou se fige (sortie audio changée, navigateur qui l'endort), il repart à neuf
let muet = 0, tAv = -1; setInterval(() => { if (!parti || !son || !modSon || D.hidden) { muet = 0; return; } const t = son.ctx.currentTime, n = son.niveau?.() ?? 1, ko = son.ctx.state !== 'running' || t === tAv || !(n > 1e-4); tAv = t; muet = ko ? muet + 1 : 0; if (muet === 2) son.ctx.resume?.().catch(() => {}); if (muet >= 5) { muet = 0; const a = son; try { son = modSon.sons(); son.demarre(); } catch (e) { son = a; return; } try { a.eteint(.1); a.ctx.close(); } catch (e) {} } }, 1000);
$('seuil').onclick = () => { if (!son) { $('seuil').querySelector('span').textContent = 'Une seconde, le son arrive…'; return setTimeout(() => { $('seuil').querySelector('span').textContent = 'Clique quand tu es prêt.'; }, 1200); } parti = true; joue(); son?.demarre(); $('seuil').classList.add('off'); D.documentElement.requestFullscreen?.().catch(() => {}); actuel?.contentWindow.focus(); setTimeout(() => { montre = true; }, 5000); };
for (const t of ['pointerdown', 'keydown', 'touchend']) addEventListener(t, () => { joue(); son?.reveille?.(); }, true); window.reveille = () => { joue(); son?.reveille?.(); };
let tv; window.bouge = () => { D.body.classList.add('vif'); clearTimeout(tv); tv = setTimeout(() => D.body.classList.remove('vif'), 2500); }; addEventListener('pointermove', bouge); veille();

// l'état de la page remonte tout seul : plus besoin de décrire une panne
const errs = []; window.note = m => { if (errs.length < 8) errs.push(String(m).slice(0, 200)); }; addEventListener('error', e => note(e.message)); addEventListener('unhandledrejection', e => note(e.reason?.message || e.reason));
setInterval(() => { if (D.hidden) return; const u = actuel?.contentWindow.univers, e = u?.etat?.() || {}; fetch('/api/univers/diag', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nav: navigator.userAgent, parti, v: ver, monde: !!actuel, attend: !!venant, ph: e.ph, x: e.x, t: e.t, img: u?.mesure?.(), ctx: son?.ctx.state, hz: son?.ctx.sampleRate, temps: son?.ctx.currentTime, niveau: son?.niveau?.(), fond: { p: fond.paused, t: fond.currentTime, m: fond.muted, v: fond.volume, e: errFond || fond.error?.code }, errs }) }).catch(() => {}); }, 8000);
