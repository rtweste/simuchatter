// Les dessins de l'interface, les couleurs des habitants et le carnet d'objectifs
const I = (d, v = 48) => `<svg class="ic" viewBox="0 0 ${v} ${v}" aria-hidden="true">${d}</svg>`, P = (f, d) => `<path fill="${f}" d="${d}"/>`, C = (f, x, y, r) => `<circle fill="${f}" cx="${x}" cy="${y}" r="${r}"/>`, L = d => `<path fill="none" d="${d}"/>`;
export const IC = {
  marteau: I(P('#d99a5b', 'M21 21l6 6-15 16c-3 3-9-3-6-6z') + P('#8fa3b5', 'M17 12c5-6 14-7 20-1l5 5-4 5-3-2-5 6-10-10 3-3c-2-1-4-1-6 0z')),
  habiter: I(P('#fff3d2', 'M10 23v17c0 1 1 2 2 2h24c1 0 2-1 2-2V23z') + P('#ff7b6b', 'M5 24L22 8c1-1 3-1 4 0l17 16c1 2-1 4-3 3L24 14 8 27c-2 1-4-1-3-3z') + P('#d99a5b', 'M20 42V31c0-5 8-5 8 0v11z')),
  commerce: I(P('#fff3d2', 'M9 22h30v18c0 1-1 2-2 2H11c-1 0-2-1-2-2z') + P('#4cc2a8', 'M9 8h30l4 12c0 7-9 7-9.500 1 0 6-9.500 6-9.500 0 0 6-9.500 6-9.500 0C14 27 5 27 5 20z') + P('#ffd24d', 'M19 42V32h10v10z')),
  fun: I(L('M24 26L14 43M24 26l10 17') + C('#fff3d2', 24, 22, 15) + L('M24 7v30M9 22h30M13.500 11.500l21 21M34.500 11.500l-21 21') + C('#ff7b6b', 24, 7, 4) + C('#ffd24d', 39, 22, 4) + C('#4cc2a8', 24, 37, 4) + C('#7fb7ff', 9, 22, 4) + C('#ffd24d', 24, 22, 3)),
  monument: I(P('#ffd24d', 'M24 5l5.500 11.500 12.500 1.700-9.200 8.700 2.300 12.500L24 33.300l-11.100 6.100 2.300-12.500L6 18.200l12.500-1.700z')),
  nature: I(P('#86c95c', 'M41 7C23 5 9 12 9 27c0 7 5 12 12 12C36 39 43 25 41 7z') + L('M7 43C12 30 20 22 31 17')),
  deco: I(P('#8fa3b5', 'M21 20h6v18h-6z') + P('#6d8296', 'M16 38h16c2 0 2 5 0 5H16c-2 0-2-5 0-5z') + P('#ffe08a', 'M15 10h18l-3 11H18z') + P('#6d8296', 'M13 9c0-4 22-4 22 0 0 2-22 2-22 0z')),
  rue: I(P('#b9ab95', 'M15 6h18l10 36H5z') + L('M24 11v5M24 22v6M24 34v5')),
  terrain: I(P('#7fd3ee', 'M4 32c0-6 40-6 40 0 0 12-40 12-40 0z') + P('#ffe2a0', 'M9 31c2-9 28-9 30 0-4 6-26 6-30 0z') + P('#86c95c', 'M24 13c-6-6-13-3-14 2 5-2 9-1 12 1-6 0-8 4-7 8 2-4 6-6 9-6 3 0 7 2 9 6 1-4-1-8-7-8 3-2 7-3 12-1-1-5-8-8-14-2z') + L('M24 17c1 5 0 9-1 12')),
  rare: I(P('#d99a5b', 'M8 21h32v18c0 2-1 3-3 3H11c-2 0-3-1-3-3z') + P('#ff9ec0', 'M6 14h36v8H6z') + P('#ffd24d', 'M21 14h6v28h-6z') + L('M24 14C14 14 13 4 18 5c4 1 6 9 6 9s2-8 6-9c5-1 4 9-6 9z')),
  sac: I(P('#7dbd78', 'M11 7l25-3 2 14H12z') + P('#f0a35c', 'M8 11l27-1 1 12H9z') + P('#a8653a', 'M7 16h33c2 0 3 1 3 3v20c0 2-1 3-3 3H8c-2 0-4-2-4-4V14c0 1 1 2 3 2z') + P('#c98350', 'M30 25h14v9H30c-6 0-6-9 0-9z') + C('#ffd24d', 32, 29.5, 1.6) + '<path fill="none" stroke="#ffe9c4" stroke-width="3" d="M22 25c-6-3-11 0-11 5s5 8 11 5M8.500 28.500h9M8.500 32h8"/>'),
  gens: I(P('#4cc2a8', 'M8 43c0-10 6-15 16-15s16 5 16 15z') + C('#ffd9b0', 24, 18, 11) + P('#8a5a33', 'M13 17C12 7 20 4 26 5c7 1 10 6 9 12-4 0-8-2-10-5-2 3-7 5-12 5z')),
  plan: null, carnet: I(P('#ff7b6b', 'M11 6h25c2 0 4 2 4 4v28c0 2-2 4-4 4H11z') + P('#fffaeb', 'M16 13h18v10H16z') + L('M11 6v36M20 18h10M7 13h7M7 24h7M7 35h7')),
  euro: I(P('#8edb8a', 'M5 13h38v22H5z') + C('#fffaeb', 24, 24, 7) + L('M12 24h.1M36 24h.1')),
  parler: I(P('#fffaeb', 'M24 8c12 0 20 6 20 14s-8 14-20 14c-2 0-4 0-6-.500L9 41l2-8c-4-3-7-6-7-11C4 14 12 8 24 8z') + L('M15 22h.1M24 22h.1M33 22h.1')),
  cadeau: null, embeter: I(C('#ffd24d', 24, 24, 18) + L('M14 17l7 4M34 17l-7 4M16 34c4-6 12-6 16 0')),
  passe: I(P('#7fb7ff', 'M8 8h32c2 0 3 1 3 3v26c0 2-1 3-3 3H8c-2 0-3-1-3-3V11c0-2 1-3 3-3z') + C('#ffd9b0', 17, 21, 5) + P('#fffaeb', 'M9 35c0-9 16-9 16 0z') + L('M30 18h8M30 25h8M30 32h5')),
  adieu: I(P('#ffd9b0', 'M17 41C9 35 6 29 9 27c2-2 5 1 6 3L11 14c-1-4 4-5 5-1l3 9-1-13c0-4 5-4 6 0l1 13 3-11c1-4 6-2 5 1l-3 14 4-6c2-3 6-1 5 2-3 9-6 13-8 16-3 5-9 5-14 3z')),
  tourner: I(L('M40 22A16 16 0 1 0 37 34') + P('#ffd24d', 'M44 13l-2 13-11-6z')), bouger: I(P('#ffd24d', 'M24 4l7 9h-4v8h8v-4l9 7-9 7v-4h-8v8h4l-7 9-7-9h4v-8h-8v4l-9-7 9-7v4h8v-8h-4z')), vendre: I(P('#ffd24d', 'M6 8h17l20 20c1 1 1 3 0 4L31 44c-1 1-3 1-4 0L6 24z') + C('#fffaeb', 15, 17, 3)),
  son: I(P('#ff9ec0', 'M17 11l22-5v27') + L('M17 11v26M17 18l22-5') + C('#ff9ec0', 12, 37, 5.5) + C('#ff9ec0', 34, 33, 5.5)), fermer: I(L('M13 13l22 22M35 13L13 35')), horloge: I(C('#fffaeb', 24, 24, 18) + L('M24 13v11l8 5')), ok: I(P('#86c95c', 'M8 25l5-6 8 7L37 9l5 6-21 24z')), labo: I(P('#c9a7ff', 'M19 6h10v12l11 20c1 3 0 4-3 4H11c-3 0-4-1-3-4l11-20z') + L('M16 6h16M15 30h18'))
}; IC.cadeau = IC.rare; Object.assign(IC, {
  dos: I(P('#e8a24c', 'M12 18c0-14 24-14 24 0v20c0 3-2 5-5 5H17c-3 0-5-2-5-5z') + P('#c9793a', 'M15 28h18v10c0 2-1 3-3 3H18c-2 0-3-1-3-3z') + L('M19 9c0-6 10-6 10 0M24 28v5M12 22c-4 1-5 4-5 10M36 22c4 1 5 4 5 10')),
  livre: I(P('#4cc2a8', 'M6 10c7-3 13-2 18 2 5-4 11-5 18-2v29c-7-3-13-2-18 2-5-4-11-5-18-2z') + L('M24 12v29') + P('#fffaeb', 'M11 17c3-1 6 0 8 1v5c-2-1-5-2-8-1z') + P('#ffd24d', 'M29 18c2-1 5-2 8-1v5c-3-1-6 0-8 1z')),
  photo: I(P('#7f8fa6', 'M6 15h9l3-6h12l3 6h9v25H6z') + C('#fffaeb', 24, 26, 9) + C('#7fd3ee', 24, 26, 5) + L('M37 20h.1')),
  poisson: I(P('#4db4e0', 'M43 24c-6-11-18-13-28-3L5 13c2 7 2 15 0 22l10-8c10 10 22 8 28-3z') + L('M35 22h.1M26 16c3 5 3 11 0 16')),
  insecte: I(P('#ffb84d', 'M22 24C18 8 4 8 6 18c1 6 8 8 14 7-6 1-11 6-8 12 4 6 10-2 10-10zM26 24C30 8 44 8 42 18c-1 6-8 8-14 7 6 1 11 6 8 12-4 6-10-2-10-10z') + L('M24 17v20M24 17l-4-7M24 17l4-7')),
  coquille: I(P('#ffa98f', 'M24 41L6 25C3 10 18 5 24 9c6-4 21 1 18 16z') + L('M24 41V9M24 41L13 12M24 41l11-29M24 41L6 25M24 41l18-16')),
  relique: I(P('#d9c39a', 'M9 14c-4-4 2-9 5-5 5-3 7 4 3 6l14 14c3-4 10-1 7 4 4 4-2 9-5 5-5 3-8-3-4-6L15 18c-2 3-7 1-6-4z')),
  soleil: I(C('#ffd24d', 24, 24, 10) + L('M24 4v5M24 39v5M4 24h5M39 24h5M10 10l3 3M35 35l3 3M38 10l-3 3M13 35l-3 3')),
  nuages: I(P('#dfe8ee', 'M14 38C2 38 3 24 13 25 13 12 31 10 34 22c12-1 12 16 0 16z')), pluie: I(P('#a9bccb', 'M14 28C3 28 4 15 13 16 14 4 31 3 34 13c11 0 11 15 0 15z') + `<path fill="none" stroke="#3aa0e0" d="M16 34l-3 8M25 34l-3 8M34 34l-3 8"/>`), neige: I(`<path fill="none" stroke="#5ab4e8" d="M24 5v38M8 14l32 20M40 14L8 34M24 13l-5-5M24 13l5-5M24 35l-5 5M24 35l5 5"/>`)
}); IC.demande = IC.gens; IC.plan = IC.marteau; Object.assign(IC, {
  coeur: I(P('#ff6f7d', 'M24 42C10 31 4 25 4 16 4 4 20 2 24 12 28 2 44 4 44 16c0 9-6 15-20 26z') + '<path fill="none" stroke="#fff" d="M11 17c0-4 2-6 5-6"/>'),
  colere: I('<path fill="none" stroke="#e0402f" stroke-width="6" d="M20 5v8c0 4-3 7-7 7H5M28 5v8c0 4 3 7 7 7h8M20 43v-8c0-4-3-7-7-7H5M28 43v-8c0-4 3-7 7-7h8"/>'),
  goutte: I(P('#6fc3f0', 'M24 5c9 13 14 19 14 26 0 16-28 16-28 0C10 24 15 18 24 5z') + '<path fill="none" stroke="#fff" d="M17 31c0 4 2 6 5 7"/>'),
  idee: I(P('#ffd24d', 'M24 5c20 0 19 21 7 27v5H17v-5C5 26 4 5 24 5z') + P('#8fa3b5', 'M17 37h14v4c0 3-14 3-14 0z') + L('M20 21l4 4 4-4M24 25v8')),
  dodo: I('<path fill="none" stroke="#6a7bd0" stroke-width="5" d="M6 26h15L6 43h15M26 6h16L26 24h16"/>'),
  course: I(P('#fffaeb', 'M10 7h30v22H10z') + P('#5a4129', 'M10 7h7.500v7.300H10zM25 7h7.500v7.300H25zM17.500 14.300H25v7.400h-7.500zM32.500 14.300H40v7.400h-7.500zM10 21.700h7.500V29H10zM25 21.700h7.500V29H25z') + L('M10 5v39')),
  oreille: I(P('#ffd9b0', 'M12 20C11 2 38 2 37 20c0 9-9 10-10 17-1 9-14 9-14 0') + L('M18 20c0-9 13-9 13 0 0 5-6 5-6 10')),
  journal: I(P('#fffaeb', 'M6 9h30v32H10c-3 0-4-2-4-4z') + P('#e9dcc0', 'M36 17h7v20c0 5-7 5-7 0z') + P('#ff7b6b', 'M12 15h18v5H12z') + L('M12 26h8M12 32h8M12 37h18M25 26h5v6h-5z')),
  musee: I(P('#fff3d2', 'M5 19L24 6l19 13v4H5z') + P('#e9dcc0', 'M9 23h6v14H9zM21 23h6v14h-6zM33 23h6v14h-6z') + P('#8fa3b5', 'M5 37h38v6H5z')),
  club: I(C('#c08ae8', 24, 26, 16) + L('M24 3v7M8 26h32M11 17h26M11 35h26M24 10c-9 9-9 23 0 32M24 10c9 9 9 23 0 32')),
  sortir: I(P('#d99a5b', 'M8 6h20v37H8z') + L('M30 24h14M38 17l7 7-7 7') + C('#5a4129', 23, 25, 1)),
  canape: I(P('#ff8fb4', 'M9 22C9 8 39 8 39 22z') + P('#ff9ec0', 'M4 22c0-5 8-5 8 0v5h24v-5c0-5 8-5 8 0v14H4z') + L('M9 36v5M39 36v5M12 27h24')),
  r_nuit: I(P('#8f9fd8', 'M5 22h38v15H5z') + P('#fffaeb', 'M9 14h13v9H9z') + L('M5 9v33M43 22v20M5 37h38')),
  r_repas: I(P('#ff7b6b', 'M8 20h32v14c0 5-3 7-7 7H15c-4 0-7-2-7-7z') + P('#ffd24d', 'M6 14h36v6H6z') + L('M20 9h8M3 26h5M40 26h5')),
  r_fun: I(P('#4db4e0', 'M14 15h20c8 0 11 20 7 23s-8-6-11-6H18c-3 0-7 9-11 6s-1-23 7-23z') + L('M16 20v8M12 24h8M32 22h.1M36 26h.1')),
  r_mur: I(P('#d99a5b', 'M5 8h38v32H5z') + P('#8fd8f2', 'M11 14h26v20H11z') + P('#86c95c', 'M11 34l9-11 7 7 4-4 6 8z') + C('#ffd24d', 31, 19, 2.5)),
  r_papier: I(P('#ff9ec0', 'M8 8h26v34H8z') + P('#fffaeb', 'M14 8h5v34h-5zM25 8h4v34h-4z') + P('#e9dcc0', 'M34 8c8 0 8 9 0 9z')),
  r_sol: I(P('#d9b98a', 'M4 26L24 12l20 14-20 14z') + L('M14 19l20 14M34 19L14 33')) }); IC.r_salon = IC.canape; IC.r_deco = IC.deco; IC.r_range = IC.rare;
export const COUL = { patron: '#e2a24a', blase: '#7a8794', banquier: '#3f9c6d', gamer: '#8a6cf0', candidat: '#ef6a5a', chauffeur: '#3f8fe0', pixel: '#ef6fb0', cueilleur: '#b9793f', capitaine: '#2f7fa8' };
/* petites missions : elles rapportent, elles ne bloquent rien */
export const MIS = [
  ['parle', [2, 4], n => `Discute avec ${n} habitants`, 'parler'], ['offre', [1, 3], n => n > 1 ? `Offre ${n} cadeaux` : 'Offre un cadeau', 'cadeau'], ['nature', [3, 8], n => `Plante ${n} choses`, 'nature'], ['deco', [2, 4], n => `Pose ${n} décorations`, 'deco'],
  ['bati', [1, 3], n => n > 1 ? `Termine ${n} chantiers` : 'Termine un chantier', 'marteau'], ['amel', [1, 2], n => n > 1 ? `Améliore ${n} bâtiments` : 'Améliore un bâtiment', 'marteau'], ['terre', [1, 1], () => 'Agrandis l’île d’un terrain', 'terrain'], ['vol', [1, 3], n => n > 1 ? `Fais voler ${n} habitants` : 'Attrape un habitant et lâche-le', 'gens'],
  ['plouf', [1, 1], () => 'Fais tomber quelqu’un à l’eau', 'terrain'], ['vente', [2, 5], n => `Fais ${n} ventes`, 'euro'], ['ramasse', [20, 60], n => `Ramasse ${n} pièces et billets`, 'sac'], ['poisson', [1, 3], n => n > 1 ? `Pêche ${n} poissons` : 'Pêche un poisson', 'poisson'], ['insecte', [1, 3], n => n > 1 ? `Attrape ${n} petites bêtes` : 'Attrape une petite bête', 'insecte'], ['coquille', [2, 4], n => `Ramasse ${n} trouvailles de plage`, 'coquille'], ['relique', [1, 2], n => n > 1 ? `Déterre ${n} reliques` : 'Déterre une relique', 'relique'], ['demande', [1, 1], () => 'Rends service à un habitant', 'gens'],
  ['meuble', [2, 4], n => `Installe ${n} meubles`, 'canape'], ['coul', [1, 3], n => n > 1 ? `Repeins ${n} fois` : 'Change une couleur', 'deco']
];
