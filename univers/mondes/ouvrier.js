// Les mondes vivent ici, à part : l'image ne les attend jamais.
import { Monde } from './monde.js';
const M = new Map(); let vers = -1, der = 0;
const envoie = (cle, m) => { const c = m.champs(); vers = c.version; der = performance.now(); const d = { ...c, relief: c.relief.slice(), climat: c.climat.slice() }; postMessage({ k: 'champs', cle, champs: d, faits: m.evenements() }, [d.relief.buffer, d.climat.buffer]); };
onmessage = async ({ data: q }) => { if (q.k === 'va') { let m = M.get(q.cle); if (!m) { m = new Monde({ planete: q.planete, etoile: q.etoile, etat: q.etat }); M.set(q.cle, m); if (M.size > 3) M.delete(M.keys().next().value); const a0 = m.bilan().age, n = Math.max(1, Math.ceil((q.age - a0) / 40)); for (let i = 1; i <= n; i++) { const d = a0 + (q.age - a0) * i / n - m.bilan().age; if (d > 0) m.avance(d); if (i % 4 === 0) await new Promise(o => setTimeout(o, 0)); } } envoie(q.cle, m); }
  if (q.k === 'avance') { const m = M.get(q.cle); if (!m) return; const d = q.age - m.bilan().age; if (d > 0) m.avance(d); if (performance.now() - der > 1500) envoie(q.cle, m); } };
