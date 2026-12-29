// Le génome (48 nombres entre 0 et 1) et la physique qui décide si le corps qu'il décrit peut tenir, nager, marcher ou voler.
export const NOMS = ['taille', 'cellules', 'complexe', 'photo', 'aerobie', 'chaleur', 'souplesse', 'terrestre', 'carnivore', 'muscle', 'symetrie', 'segments', 'allonge', 'paires', 'membre', 'epaisseur', 'nageoire', 'queue', 'aile', 'machoire', 'nyeux', 'oeil', 'peau', 'armure', 'teinte', 'teinte2', 'motif', 'grain', 'contraste', 'metabolisme', 'social', 'apprend', 'fecond', 'cou', 'tete', 'crete', 'lueur', 'bras', 'rigide', 'feuille', 'ramure', 'largeur', 'antenne', 'posture', 'toxine', 'pigment', 'annele', 'courbe'];
export const NG = NOMS.length, G = Object.fromEntries(NOMS.map((n, i) => [n, i]));
export const borne = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, doux = (a, b, x) => { x = borne((x - a) / (b - a)); return x * x * (3 - 2 * x); };
// hasard semé, dont l'état tient dans un entier (donc sauvegardable)
export class Hasard { constructor(s = 1) { this.s = s | 0; } n() { let s = this.s = this.s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; } i(n) { return this.n() * n | 0; } gauss() { return Math.sqrt(-2 * Math.log(1 - this.n())) * Math.cos(6.283185307 * this.n()); } }
export const melange = (a, b) => { let h = Math.imul(a ^ 0x9E3779B9, 0x85EBCA6B) ^ Math.imul(b + 0x7F4A7C15 | 0, 0xC2B2AE35); h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); return (h ^ h >>> 13) >>> 1; };

// ---------- du génome aux mesures du corps (mètres, kilos)
export function traits(g) {
  const q = n => g[G[n]], masse = Math.pow(10, -15 + 20 * q('taille')), multi = q('cellules') > .5, plante = q('photo') > .35, radial = q('symetrie') < .33;
  const elan = plante ? 3 + 40 * q('allonge') : radial ? 1 : 2 + 11 * q('allonge') ** 1.4, vol = masse / 1000;
  // cylindre arrondi de rapport longueur/diamètre = elan
  const diam = Math.cbrt(vol * 4 / Math.PI / Math.max(1, elan)), long = diam * Math.max(1, elan);
  const paires = radial || plante ? 0 : Math.floor(q('paires') * 6.99), lm = long * lerp(.08, elan > 6 ? .55 : .95, q('membre')), rm = Math.max(lm * .018, diam * lerp(.035, .20, q('epaisseur')));
  const envergure = q('aile') > .25 && !radial && !plante ? long * lerp(.4, 3.4, (q('aile') - .25) / .75) : 0, corde = envergure * .26;
  return { masse, multi, plante, radial, elan, diam, long, paires, lm, rm, envergure, surfAile: envergure * corde, nag: q('nageoire'), queue: q('queue'), muscle: q('muscle'), rigide: q('rigide'), meta: .35 + 1.3 * q('metabolisme'), esprit: q('apprend'), vue: q('nyeux') > .12 && !plante ? Math.sqrt(q('oeil')) : 0, nyeux: q('nyeux') > .12 && !plante ? 1 + Math.floor((q('nyeux') - .12) / .88 * 3.99) : 0, segments: 1 + Math.floor(q('segments') * 15), hauteur: plante && multi ? long : 0 };
}
// ---------- la physique : poids, appui, portance, traînée
// g en m/s², rho = densité de l'air en kg/m³
export function physique(t, g = 9.8, rho = 1.2) {
  const m = t.masse, W = m * g, force = .15 + .85 * t.muscle, ener = Math.sqrt(t.meta), o = { nage: 0, marche: 0, fond: 0, vol: 0, appui: 1, portance: 0, vmin: 0 };
  if (!t.multi) { o.nage = 2e-4 * t.muscle; o.marche = 2e-5 * t.muscle; return o; }
  if (t.plante) { // flambage d'une colonne sous son poids : au-delà de cette hauteur elle plie
    const r = t.diam / 2, E = 2e6 + 9e9 * t.rigide ** 2, hc = Math.cbrt(7.84 * E * r * r / (4 * 900 * g)); o.appui = hc / Math.max(1e-6, t.long); return o; }
  // nage : une ondulation ou des battements, freinés par la forme
  const pousse = t.radial ? .22 : .25 + .55 * t.queue + .5 * t.nag + .07 * t.paires * t.nag * t.lm / t.long, frein = t.radial ? 1.6 : .55 + 2.2 / t.elan + .035 * t.elan + t.paires * .10 * (t.lm / t.long) * (1 - .8 * t.nag) + t.envergure / t.long * .22;
  o.nage = 4.6 * Math.pow(t.long, .55) * force * ener * pousse / frein;
  // appui : chaque patte est une poutre ; contrainte de flexion contre résistance de la matière
  const S = 2.5e5 + 1.1e8 * t.rigide ** 1.6, n = t.paires * 2;
  if (n) { const portent = Math.max(1, n * .6), flex = .22 + .5 * (1 - t.rigide), sig = W / portent * (1 / (Math.PI * t.rm ** 2) + 4 * t.lm * flex / (Math.PI * t.rm ** 3)) * 2.5; o.appui = S / sig; const pal = 1 - .75 * t.nag; o.marche = Math.sqrt(g * t.lm) * 1.15 * force * ener * borne(o.appui, 0, 1) ** 2 * pal * (n > 2 ? 1 : .55 + .45 * t.esprit); const ap = borne(o.appui * 12, 0, 1); o.fond = Math.pow(t.lm, .5) * 2.4 * force * ener * ap * pal * (.55 + .15 * Math.min(4, t.paires)); }
  else { o.appui = (8e3 + 6e4 * t.rigide) / Math.max(1e-9, W / (t.long * t.diam * .5)); o.marche = .16 * Math.sqrt(t.long) * force * ener * Math.min(1, o.appui) * (.4 + .6 * doux(3, 10, t.elan)); }
  // vol : la vitesse où l'aile porte le poids, et la puissance qu'elle réclame
  if (t.surfAile > 0) { o.vmin = Math.sqrt(2 * W / (Math.max(1e-6, rho) * t.surfAile * 1.3)); const finesse = 5 + 7 * doux(.8, 3, t.envergure / t.long), faut = g * o.vmin * 1.15 / finesse, a = 95 * force * t.meta * (t.muscle ** .7); o.portance = a / Math.max(1e-6, faut); const os = S * .02 / Math.max(1, W * t.envergure / (t.diam ** 3 * .02)); o.portance *= Math.min(1, .25 + os); o.vol = o.portance > 1 ? o.vmin * 1.5 : 0; }
  return o;
}
// couleur que garde le vivant qui capte la lumière : le pigment absorbe là où son étoile brille
export const genesNeufs = () => { const g = new Float32Array(NG); g.fill(.5); const m = { taille: .03, cellules: 0, complexe: 0, photo: 0, aerobie: 0, souplesse: .3, terrestre: 0, carnivore: 0, muscle: .1, symetrie: .1, segments: 0, allonge: .3, paires: 0, membre: .2, epaisseur: .4, nageoire: 0, queue: .1, aile: 0, machoire: .05, nyeux: 0, oeil: 0, peau: .1, armure: .05, contraste: .2, social: .1, apprend: 0, fecond: .8, cou: .1, tete: .2, crete: 0, lueur: 0, bras: .3, rigide: .02, feuille: .3, ramure: .1, antenne: 0, toxine: 0, annele: .1 }; for (const k in m) g[G[k]] = m[k]; return g; };
