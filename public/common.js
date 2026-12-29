// Fonctions partagées entre les pages
const $ = id => document.getElementById(id);
// Horloge du serveur : certains téléphones ont une heure fausse (réglée à la main). Date.now() est corrigé avec l'écart
// mesuré à chaque réponse de l'API, pour que comptes à rebours, pauses, retards et « à l'instant » soient justes.
(() => { const raw = Date.now.bind(Date); let skew = 0; try { skew = +localStorage.getItem("stSkew") || 0; } catch (_) {}
  Date.now = () => raw() + skew;
  window.__setSkew = srv => { const s = srv - raw(); if (Math.abs(s - skew) < 3000) return; skew = Math.abs(s) < 30e3 ? 0 : s; try { localStorage.setItem("stSkew", String(skew)); } catch (_) {} }; })();
// Quand l'accueil est affiché dans le cadre de l'ouverture (après l'intro), les liens ouvrent la vraie page
const EMBED = window !== window.top;
if (EMBED) document.head.insertAdjacentHTML("afterbegin", '<base target="_top">');
const go = url => { try { (EMBED ? window.top : window).location.href = url; } catch (e) { location.href = url; } };
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fmtDate = t => new Date(t).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
const scoreColor = s => s >= 70 ? "var(--good)" : s >= 50 ? "var(--warn)" : "var(--bad)";
const LEVEL = { 1: ["Facile", "t1"], 2: ["Moyen", "t2"], 3: ["Avancé", "t3"] };

// Page préparée en avance (pré-chargement au survol) : elle ne fait rien d'autre que lire tant qu'on ne l'a pas ouverte
const PG_ON = () => !document.prerendering ? Promise.resolve() : new Promise(r => document.addEventListener("prerenderingchange", r, { once: true }));
// Le compte connecté est gardé quelques secondes entre deux pages : le menu s'affiche tout de suite, puis se met à jour en fond
const ME_KEY = "stMe";
async function api(path, opts = {}) {
  const write = !!opts.body || (opts.method && opts.method !== "GET");
  if (write) { await PG_ON(); try { sessionStorage.removeItem(ME_KEY); } catch (_) {} }
  if (path === "/api/me" && !write && !opts.fresh) {
    let c = null; try { c = JSON.parse(sessionStorage.getItem(ME_KEY) || "null"); } catch (_) {}
    if (c && Date.now() - c.t < 60e3 && c.me) { api(path, { ...opts, fresh: true }).catch(() => {}); return c.me; }
  }
  const res = await fetch(path, {
    method: opts.method || (opts.body ? "POST" : "GET"),
    headers: opts.body ? { "Content-Type": "application/json" } : {},
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    credentials: "same-origin"
  });
  const xn = +res.headers.get("x-now"); if (xn) window.__setSkew(xn);
  if (res.status === 401) try { sessionStorage.removeItem(ME_KEY); } catch (_) {}
  if (res.status === 401 && !opts.noRedirect && !path.includes("/login")) { go("/"); throw new Error("Non connecté"); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Erreur " + res.status);
  if (path === "/api/me") try { sessionStorage.setItem(ME_KEY, JSON.stringify({ t: Date.now(), me: data })); } catch (_) {}
  return data;
}

/* ===== Portail StellADS : rubriques =====
   Pour ajouter une rubrique : ajoutez une ligne ici et créez la page correspondante.
   roles : qui la voit ("admin", "chatter"). */
const ICONS = {
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c.8-4.2 4-6.5 8-6.5s7.2 2.3 8 6.5"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12z"/>',
  team: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6"/>',
  logout: '<path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 17l5-5-5-5M15 12H3"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  euro: '<path d="M18 7.5A7 7 0 1 0 18 16.5"/><path d="M4 10.5h9M4 13.5h9"/>',
  gauge: '<path d="M3.5 17a9 9 0 1 1 17 0"/><path d="M12 13l4.5-4.5"/><circle cx="12" cy="13" r="1.4"/>',
  univers: '<circle cx="12" cy="12" r="2.200"/><path d="M4.500 16.500C2.800 14 6 9.600 10.800 7.300s8.900-1.800 9.200.9-3.400 6.300-8 8.300-6.100 1.600-7.500 0z"/><path d="M12 2.500v1.500M12 20v1.500"/>',
  ile: '<path d="M3 19c2.500-3 5.500-4 9-4s6.500 1 9 4"/><path d="M12.500 15c.8-3 .6-5.500-.5-8"/><path d="M12 7c-2-2.600-5-2.600-7-.6 2.600-.4 4.800-.1 7 .6zM12 7c2-2.600 5-2.600 7-.6-2.600-.4-4.800-.1-7 .6zM12 7c-2.600.4-4 2.200-4 4.600 1-2 2.200-3.400 4-4.600zM12 7c2.600.4 4 2.200 4 4.600-1-2-2.200-3.400-4-4.600z"/>',
  spark: '<path d="M12 3l2.2 5.6L20 11l-5.8 2.4L12 19l-2.2-5.6L4 11l5.8-2.4z"/><path d="M19 3v3M17.5 4.5h3"/>',
  bot: '<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4.5V8"/><circle cx="12" cy="3.5" r="1"/><path d="M9 14h.01M15 14h.01"/>',
  film: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M10 9.5v5l4.5-2.5z"/><path d="M3 9h2M3 15h2M19 9h2M19 15h2"/>',
  bubbles: '<path d="M14 9a6 6 0 0 1-8.7 5.4L2.5 15l.7-2.8A6 6 0 1 1 14 9z"/><path d="M9.5 16.6A6 6 0 0 0 18.2 19l2.8.6-.7-2.8A6 6 0 0 0 16 8.2"/>',
  pulse: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M6 11h2.5l1.5-3 2.5 6 1.5-3H18M9 21h6M12 17v4"/>',
  flag: '<path d="M5 21V4h11l-1.6 4L16 12H5"/>',
  gift: '<path d="M20 12v8H4v-8M2.5 7.5h19V12h-19zM12 21V7.5"/><path d="M12 7.5H8a2.5 2.5 0 0 1 0-5c3 0 4 5 4 5zM12 7.5h4a2.5 2.5 0 0 0 0-5c-3 0-4 5-4 5z"/>',
  users: '<circle cx="9" cy="7.5" r="3.2"/><path d="M3 20c.6-3.6 3-5.5 6-5.5s5.4 1.9 6 5.5"/><circle cx="17" cy="9" r="2.4"/><path d="M16.5 14.4c2.4.3 4 2 4.5 5.1"/><circle cx="9" cy="7.5" r="7.2" stroke-dasharray="2 3.2" opacity=".55"/>',
  crown: '<path d="M3 8l4.2 4L12 5l4.8 7L21 8l-2 11H5z"/><path d="M5.5 19h13"/>',
  bag: '<path d="M5 8h14l-1 12H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  doc: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h4"/>',
  tag: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="8" cy="8" r="1.5"/>',
  mic: '<path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z"/><path d="M19 11a7 7 0 0 1-14 0M12 18v3"/>'
};
const icon = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ""}</svg>`;
const MODULES = [
  { id: "home", label: "Accueil", href: "/home", icon: "home", section: null, roles: ["admin", "chatter", "trainee"] },
  { id: "ma-formation", label: "Ma formation", short: "Formation", href: "/ma-formation", icon: "gauge", section: null, roles: ["chatter"], when: me => me.stage === "formation",
    desc: "Ton parcours de formation : la prochaine étape, tes modules, tes shifts accompagnés." },
  { id: "suivi", label: "Recrues", href: "/suivi-formation", icon: "gauge", section: "Manager", roles: ["admin"], hide: ["assistant"], nodock: ["admin"],
    desc: "La sélection de 24 h et les chatters en formation : progression, alertes, shifts accompagnés, entretiens." },
  { id: "simu", label: "Simu Chatter", short: "Simu", href: "/app", icon: "chat", section: "Formation", roles: ["admin", "chatter", "trainee"], hide: ["assistant"],
    desc: "Entraînez-vous face à un fan simulé par l'IA et recevez une évaluation détaillée." },
  { id: "tests", label: "Tests d'aptitude", short: "Tests", href: "/tests", icon: "gauge", section: "Formation", roles: ["admin", "trainee"], hide: ["assistant"],
    desc: "Test de débit de connexion et test de vitesse de frappe." },
  { id: "formation", label: "Formation", href: "/formation", icon: "film", section: "Formation", roles: ["admin", "chatter", "trainee"], hide: ["assistant"], nodock: ["admin", "chatter", "tl"],
    desc: "Toutes les vidéos de formation, avec leurs exercices." },
  { id: "planning", label: "Planning", href: "/planning", icon: "calendar", section: "Organisation", roles: ["admin", "chatter"],
    desc: "Créneaux de la semaine et pointage des shifts." },
  { id: "ventes", label: "Ventes", href: "/ventes", icon: "receipt", section: "Organisation", roles: ["admin", "chatter"], hide: ["assistant"],
    desc: "Vos ventes, vos paliers et votre commission de la quinzaine." },
  { id: "chat", label: "Chat d'équipe", short: "Chat", href: "/chat", icon: "bubbles", section: "Organisation", roles: ["admin", "chatter", "trainee"],
    desc: "Le chat de toute l'équipe : salons, messages privés, annonces, sondages." },
  { id: "creatrices", label: "Créatrices", short: "Créas", href: "/creatrices", icon: "spark", section: "Organisation", roles: ["admin", "chatter"], nodock: ["admin", "tl"],
    desc: "Les fiches des créatrices : personnalité, façon d'écrire, catalogue, à faire et à éviter." },
  { id: "parrainage", label: "Parrainage", href: "/parrainage", icon: "gift", section: "Organisation", roles: ["admin", "chatter"], nodock: ["admin", "chatter"], hide: ["assistant"],
    desc: "Ton lien d'invitation, tes filleuls et tes primes de parrainage." },
  { id: "paie", label: "Ma paie", href: "/paie", icon: "euro", section: "Organisation", roles: ["chatter"],
    desc: "Ta paie de la quinzaine : commission, paliers, primes et historique." },
  { id: "boutique", label: "Boutique", href: "/boutique", icon: "bag", section: "Organisation", roles: ["chatter", "admin"], hide: ["assistant"], nodock: ["chatter", "tl", "admin"],
    desc: "Dépense tes Stella's : cosmétiques, avantages et bonus de paie." },
  { id: "equipe", label: "Mon équipe", short: "Équipe", href: "/equipe", icon: "users", section: "Team Leader", roles: ["chatter"], only: ["tl"],
    desc: "Ton équipe en direct : ventes, shifts, pauses, formation, alertes et coaching." },
  { id: "agence", label: "Agence", href: "/agence", icon: "gauge", section: "Manager", roles: ["admin"], only: ["founder"],
    desc: "Le suivi de l'agence de chatting : bulletin de l'IA, conversations à revoir et commission." },
  { id: "compta", label: "Compta", href: "/compta", icon: "euro", section: "Manager", roles: ["admin"],
    desc: "Revenus par période de 15 jours, part des créatrices, commissions des chatters." },
  { id: "studio", label: "Studio", href: "/studio", icon: "film", section: "Manager", roles: ["admin"], hide: ["assistant"],
    desc: "Les demandes de contenus personnalisés des fans : production et livraison aux chatters." },
  { id: "defis", label: "Défis", href: "/defis", icon: "flag", section: "Manager", roles: ["admin"], nodock: ["admin"], hide: ["assistant"],
    desc: "Les défis de la semaine : objectifs d'équipe ou perso, progression et récompenses." },
  { id: "scripts", label: "Scripts", href: "/scripts", icon: "doc", section: "Manager", roles: ["admin"], nodock: ["admin"], hide: ["assistant"],
    desc: "La bibliothèque de messages tout prêts des chatters : créer, modifier, importer depuis Twizz, voir ceux qui marchent." },
  { id: "publications", label: "Publications", href: "/publications", icon: "film", section: "Manager", roles: ["admin"], nodock: ["admin"], hide: ["assistant"],
    desc: "Le feed et les vidéos de présentation des créatrices sur Twizz : file d'attente et publication automatique." },
  { id: "twizz-profil", label: "Profils Twizz", href: "/twizz-profil", icon: "spark", section: "Fondateur", roles: ["admin"], only: ["founder"], nodock: ["admin"],
    desc: "Les collections de chaque modèle sur Twizz, sans se connecter à Twizz." },
  { id: "ile", label: "Île", href: "/ile/", icon: "ile", section: "Fondateur", roles: ["admin"], only: ["founder"], when: me => !!me.ile, nodock: ["admin"],
    desc: "Ton île : chaque vente y fait tomber de l'argent." },
  { id: "univers", label: "Univers", href: "/univers/", icon: "univers", section: "Fondateur", roles: ["admin"], only: ["founder"], when: me => !!me.ile, nodock: ["admin"],
    desc: "Ton univers, du noir jusqu'à aujourd'hui. Il n'avance que quand tu regardes." },
  { id: "planning-modeles", label: "Planning modèles", href: "/planning-modeles", icon: "calendar", section: "Manager", roles: ["admin"], nodock: ["admin"], hide: ["assistant"],
    desc: "Les rendez-vous de chaque modèle (lives TikTok, lives Twizz, vidéos custom, sexcams), heure par heure, et leur espace sur téléphone." },
  { id: "trafic", label: "Trafic", href: "/trafic", icon: "users", section: "Fondateur", roles: ["admin"], only: ["founder"], nodock: ["admin"],
    desc: "Le parrainage sur les canaux Telegram des modèles : les abonnés invitent leurs amis et débloquent un extrait qui mène à Twizz." },
  { id: "ia", label: "IA de secours", href: "/ia", icon: "bot", section: "Manager", roles: ["admin"], nodock: ["admin"], hide: ["assistant"],
    desc: "L'IA qui répond aux fans quand un chatter manque : accord des créatrices, vente de médias, message IA, délais, essai sans rien envoyer." },
  { id: "clients", label: "Gros clients", href: "/clients", icon: "crown", section: "Manager", roles: ["admin"], hide: ["assistant"],
    desc: "Les fans qui dépensent le plus, par créatrice : ce qu'ils ont dépensé, leur dernier achat, le chatter attitré et le suivi." },
  { id: "tags", label: "Tags", href: "/tags", icon: "tag", section: "Manager", roles: ["admin"], nodock: ["admin"], hide: ["assistant"],
    desc: "Les tags des fans : règles qui les posent tout seuls (gros payeur, nouveau, inactif…), tags de l'équipe et ce que valent leurs fans." },
  { id: "admin", label: "Gestion", href: "/admin", icon: "team", section: "Manager", roles: ["admin"],
    desc: "Équipe, créatrices et résultats des simulations." },
  { id: "messagerie", label: "Messagerie Twizz", short: "Twizz", href: "/messagerie", icon: "chat", section: "Fondateur", roles: ["admin", "chatter"], when: me => RKOF(me) === "founder" || !!me.inbox || me.stage === "formation", nodock: ["admin", "chatter", "tl"],
    desc: "Version de test : les conversations Twizz de tes créatrices, directement sur le site." },
  { id: "fondateur", label: "Réglages fondateur", short: "Fondateur", href: "/fondateur", icon: "crown", section: "Fondateur", roles: ["admin"], only: ["founder"], nodock: ["admin"],
    desc: "Paliers de commission, part des créatrices, clôture des quinzaines et managers." },
  { id: "profil", label: "Mon profil", short: "Profil", href: "/profil", icon: "user", section: "Mon compte", roles: ["admin", "chatter"], nodock: ["admin", "chatter"],
    desc: "Ta photo, ton nom affiché, tes créatrices et où recevoir ta paie." },
  { id: "parametres", label: "Paramètres", href: "/parametres", icon: "gear", section: "Mon compte", roles: ["admin", "chatter"], nodock: ["admin", "chatter"],
    desc: "Tes notifications et les appareils reliés." }
];
// rubriques visibles selon le rôle fin (Fondateur, Manager, Assistante, Team Leader…)
const RKOF = me => me.rk || (me.role === "admin" ? "manager" : me.role);
/* ---------- côté managers : moins d'entrées dans le menu, les pages proches sont regroupées avec des onglets en haut de page ---------- */
const MGR_GROUPS = {
  "g-ventes": { label: "Ventes", icon: "receipt", tabs: [["ventes", "Ventes"], ["compta", "Compta"]] },
  "g-msg": { label: "Messagerie", short: "Twizz", icon: "bubbles", tabs: [["messagerie", "Conversations"], ["scripts", "Scripts"], ["tags", "Tags"], ["ia", "IA de secours"]] },
  "g-crea": { label: "Créatrices", icon: "spark", nodock: 1, tabs: [["creatrices", "Fiches"], ["publications", "Publications"], ["admin#crea", "Gestion des créatrices"]] },
  "g-form": { label: "Formation", icon: "gauge", nodock: 1, tabs: [["suivi", "Recrues"], ["simu", "Simu Chatter"], ["tests", "Tests d'aptitude"], ["formation", "Vidéos"]] },
  "g-motiv": { label: "Motivation", icon: "flag", nodock: 1, tabs: [["defis", "Défis"], ["admin#stel", "Stella's"], ["boutique", "Boutique"], ["parrainage", "Parrainage"]] },
  "g-reg": { label: "Réglages agence", short: "Réglages", icon: "crown", nodock: 1, tabs: [["admin#reg", "Agence"], ["fondateur", "Fondateur"]] }
};
const MGR_MENU = [[null, "home"], ["Au quotidien", "planning", "g-ventes", "g-msg", "studio"], ["Équipe", "admin", "g-crea", "g-form", "g-motiv"],
  ["Communication", "chat"], ["Réglages", "g-reg", "profil", "parametres"]];
// fondateur : menu épuré depuis que le chatting est confié à une agence (les autres pages restent accessibles par leur adresse)
const FOUNDER_GROUPS = { "g-mod": { label: "Modèles", icon: "spark", tabs: [["creatrices", "Fiches"], ["admin#crea", "Gestion des modèles"]] }, "g-reg": { label: "Réglages", short: "Réglages", icon: "crown", nodock: 1, tabs: [["fondateur", "Réglages"]] } };
const FOUNDER_MENU = [[null, "home", "g-msg", "agence", "compta", "g-mod", "planning-modeles", "publications", "trafic", "twizz-profil", "ile", "univers"], ["Réglages", "g-reg", "profil", "parametres"]];
const MGR_HASH = ["crea", "reg", "stel"];   // onglets de Gestion rangés ailleurs dans le menu
const mgrKey = active => active === "admin" && MGR_HASH.includes(location.hash.slice(1)) ? "admin#" + location.hash.slice(1) : active;
function mgrMods(me, base) {
  const has = id => base.find(m => m.id === id), rk = RKOF(me), placed = new Set(), out = [];
  const hrefOf = k => { const [id, h] = k.split("#"); return (has(id) || {}).href + (h ? "#" + h : ""); };
  const tabOk = k => { const [id, h] = k.split("#"); return !!has(id) && !(rk === "assistant" && ["reg", "stel"].includes(h)); };
  const FD = rk === "founder";
  (FD ? FOUNDER_MENU : MGR_MENU).forEach(([sec, ...ids]) => ids.forEach(id => {
    const g = (FD && FOUNDER_GROUPS[id]) || MGR_GROUPS[id];
    if (!g) { const m = has(id); if (!m) return; placed.add(id);
      out.push({ ...m, section: sec || undefined, ...(id === "admin" ? { label: "Équipe", short: "Équipe", icon: "team" } : {}), ...(FD && id === "publications" ? { label: "Contenu", short: "Contenu" } : {}) }); return; }
    const tabs = g.tabs.filter(([k]) => tabOk(k)).map(([k, l]) => [k, l, hrefOf(k)]); if (!tabs.length) return;
    tabs.forEach(([k]) => placed.add(k.split("#")[0]));
    // un seul onglet visible (Assistante : la Compta sans les Ventes) : l'entrée prend le nom de la page
    const one = tabs.length === 1 && !tabs[0][0].includes("#") ? has(tabs[0][0]) : null;
    out.push({ id, label: one ? one.label : g.label, short: one ? one.short || one.label : g.short, icon: one ? one.icon : g.icon, section: sec, href: tabs[0][2], keys: tabs.map(t => t[0]), tabs, nodock: g.nodock ? ["admin"] : [] });
  }));
  if (!FD) base.filter(m => !placed.has(m.id)).forEach(m => out.push(m));   // une page qui n'est pas encore rangée reste accessible
  return out;
}
// onglets du groupe en haut de la page (Ventes · Compta, Conversations · Scripts · Tags…)
function mountGTabs(mods, key) {
  let bar = document.getElementById("gtabs-bar"); const g = mods.find(m => m.keys && m.keys.includes(key));
  if (!g || g.tabs.length < 2) { if (bar) bar.remove(); return; }
  if (!document.getElementById("gtabs-css")) { const st = document.createElement("style"); st.id = "gtabs-css";
    st.textContent = `.gtabs{display:flex;gap:4px;width:max-content;max-width:100%;overflow-x:auto;margin:0 0 18px;padding:4px;border-radius:14px;background:#111;border:1px solid #222;scrollbar-width:none;position:relative;z-index:5;box-sizing:border-box}
.gtabs::-webkit-scrollbar{display:none}.gtabs a{display:inline-flex;align-items:center;height:32px;padding:0 14px;border-radius:10px;font:700 13px Inter,system-ui,sans-serif;color:#8a8a8a;text-decoration:none;white-space:nowrap;transition:background .2s,color .2s}
.gtabs a:hover{color:#e6e6e6}.gtabs a.on{background:#ededed;color:#0a0a0a}
.gt-hide{display:none!important}.gtabs.sm{margin:0;padding:3px;border-radius:11px}.gtabs.sm a{height:28px;padding:0 11px;font-size:12px;border-radius:8px}`; document.head.appendChild(st); }
  if (!bar) { bar = document.createElement("nav"); bar.id = "gtabs-bar"; bar.className = "gtabs";
    // à la place du petit sur-titre de la page (« MANAGER », « FORMATION »…), même si la page se dessine après coup
    const EB = ".eyebrow, .cap, .eb, .st-eb", main = document.querySelector(".main-area"), t0 = Date.now();
    const place = () => { const slot = document.getElementById("gtabs");
      if (slot) { bar.classList.add("sm"); if (bar.parentNode !== slot) slot.appendChild(bar); return; }
      if (!main) return; const eb = [...main.querySelectorAll(EB)].find(e => e.offsetParent !== null || e.classList.contains("gt-hide"));
      if (eb) { if (bar.nextElementSibling !== eb) eb.parentNode.insertBefore(bar, eb); eb.classList.add("gt-hide"); return; }
      if (!bar.isConnected && Date.now() - t0 > 3000) { const host = main.querySelector(":scope > .wrap, :scope > div:not(.hidden), :scope > section") || main; host.insertBefore(bar, host.firstChild); } };
    place(); if (main) { let q = 0; new MutationObserver(() => { if (q) return; q = requestAnimationFrame(() => { q = 0; place(); }); }).observe(main, { childList: true, subtree: true }); setTimeout(place, 3100); } }
  bar.setAttribute("aria-label", g.label);
  bar.innerHTML = g.tabs.map(([k, l, h]) => `<a href="${h}" class="${k === key ? "on" : ""}" ${k === key ? 'aria-current="page"' : ""}>${esc(l)}</a>`).join("");
}
// chatter en formation : seulement Ma formation, le simulateur, le planning, la messagerie (ouverte pendant ses shifts accompagnés) et le chat
const STAGE_NAV = ["ma-formation", "simu", "planning", "messagerie", "creatrices", "chat"];
const modsFor = me => { if (me.stage === "formation") return STAGE_NAV.map(id => MODULES.find(m => m.id === id)).filter(Boolean).map(m => ({ ...m, section: null, nodock: [],
    ...(m.id === "messagerie" ? { label: "Messagerie", short: "Twizz", desc: "Ouverte pendant tes shifts accompagnés." } : {}), ...(m.id === "simu" ? { label: "Simulateur", short: "Simu" } : {}) }));
  const L = MODULES.filter(m => m.roles.includes(me.role) && (!m.only || m.only.includes(RKOF(me))) && (!m.when || m.when(me)) && !(m.hide || []).includes(RKOF(me)))
  // les élèves voient le chat comme « Salon formation », dans la rubrique Formation
  .map(m => me.role === "trainee" && m.id === "chat" ? { ...m, label: "Salon formation", short: "Salon", section: "Formation", desc: "Le salon des élèves en formation et des managers." } : m);
  // messagerie ouverte à l'équipe : rangée juste après Ventes, avec le travail de tous les jours
  const i = L.findIndex(m => m.id === "messagerie");
  if (i >= 0 && RKOF(me) !== "founder") { L.splice(i, 1); const j = L.findIndex(m => m.id === "ventes");
    L.splice(j >= 0 ? j + 1 : L.length, 0, { ...MODULES.find(m => m.id === "messagerie"), label: "Messagerie", section: j >= 0 ? L[j].section : "Organisation", desc: "Les conversations Twizz de tes créatrices, directement sur le site.", nodock: ["admin"] });
    // téléphone : la Messagerie prend la place du Simu Chatter dans le dock des chatters (le simulateur reste dans le menu et sur l'accueil)
    if (me.role === "chatter") { const k = L.findIndex(m => m.id === "simu"); if (k >= 0) L[k] = { ...L[k], nodock: [...(L[k].nodock || []), "chatter", "tl"] }; } }
  return L; };
const eur = n => (n == null || isNaN(n)) ? "—" : Number(n).toLocaleString("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 2 });
const hrs = h => { const m = Math.round((h || 0) * 60); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`; };
const LOGO_SVG = `<svg aria-hidden="true" focusable="false" viewBox="-4 -4 703.5 76.8" xmlns="http://www.w3.org/2000/svg" fill="#fff" aria-label="StellADS" role="img"><g class="letters"><path class="lt lt0" d="M27.8 69.8Q19.8 69.8 14.0 66.75Q8.200000000000001 63.699999999999996 3.8000000000000003 58.199999999999996L8.9 53.199999999999996Q12.4 58.099999999999994 17.05 60.5Q21.700000000000003 62.9 28.1 62.9Q34.7 62.9 38.800000000000004 59.9Q42.900000000000006 56.9 42.900000000000006 51.599999999999994Q42.900000000000006 47.5 41.0 44.849999999999994Q39.1 42.199999999999996 36.05 40.55Q33.0 38.89999999999999 29.3 37.599999999999994Q25.6 36.3 21.950000000000003 34.849999999999994Q18.3 33.4 15.200000000000001 31.199999999999996Q12.100000000000001 28.999999999999993 10.25 25.599999999999994Q8.4 22.199999999999996 8.4 16.89999999999999Q8.4 11.299999999999997 11.100000000000001 7.299999999999997Q13.8 3.299999999999997 18.5 1.1499999999999986Q23.200000000000003 -1.0 29.200000000000003 -1.0Q35.9 -1.0 41.150000000000006 1.5999999999999943Q46.400000000000006 4.199999999999989 49.900000000000006 8.599999999999994L44.900000000000006 13.599999999999994Q41.7 9.799999999999997 37.900000000000006 7.799999999999997Q34.1 5.799999999999997 29.0 5.799999999999997Q23.0 5.799999999999997 19.4 8.599999999999994Q15.8 11.399999999999991 15.8 16.39999999999999Q15.8 20.299999999999997 17.65 22.699999999999996Q19.5 25.099999999999994 22.6 26.699999999999996Q25.700000000000003 28.299999999999997 29.35 29.549999999999997Q33.0 30.799999999999997 36.7 32.3Q40.400000000000006 33.8 43.45 36.099999999999994Q46.5 38.39999999999999 48.400000000000006 41.949999999999996Q50.300000000000004 45.5 50.300000000000004 51.0Q50.300000000000004 59.9 44.25 64.85Q38.2 69.8 27.8 69.8Z"/><path class="lt lt1" d="M113.30000000000001 68.8V1.8999999999999915H120.70000000000002V68.8ZM89.10000000000001 6.699999999999996V0.0H144.9V6.699999999999996Z"/><path class="lt lt2" d="M187.40000000000003 68.8V0.0H194.70000000000002V68.8ZM192.20000000000002 68.8V62.099999999999994H232.70000000000002V68.8ZM192.20000000000002 36.8V30.299999999999997H229.50000000000003V36.8ZM192.20000000000002 6.699999999999996V0.0H232.10000000000002V6.699999999999996Z"/><path class="lt lt3" d="M276.3 68.8V0.0H283.6V68.8ZM281.1 68.8V62.099999999999994H319.0V68.8Z"/><path class="lt lt4" d="M361.7 68.8V0.0H369.0V68.8ZM366.5 68.8V62.099999999999994H404.4V68.8Z"/><path class="lt lt5" d="M469.4 0.0 441.99999999999994 68.8H449.99999999999994L473.69999999999993 8.1H470.79999999999995L494.69999999999993 68.8H502.49999999999994L474.9 0.0Z"/><path class="lt lt6" d="M549.4999999999999 68.8V62.0H569.6999999999999Q577.8 62.0 584.0 58.45Q590.1999999999999 54.9 593.6999999999999 48.64999999999999Q597.1999999999999 42.39999999999999 597.1999999999999 34.3Q597.1999999999999 26.199999999999996 593.6999999999999 19.999999999999996Q590.1999999999999 13.799999999999997 584.0 10.249999999999996Q577.8 6.699999999999996 569.6999999999999 6.699999999999996H549.6999999999999V0.0H569.9Q577.4 0.0 583.75 2.549999999999997Q590.0999999999999 5.099999999999994 594.8499999999999 9.749999999999993Q599.5999999999999 14.399999999999991 602.1999999999999 20.64999999999999Q604.8 26.89999999999999 604.8 34.4Q604.8 41.699999999999996 602.1999999999999 48.0Q599.5999999999999 54.3 594.8999999999999 58.949999999999996Q590.1999999999999 63.599999999999994 583.8499999999999 66.19999999999999Q577.4999999999999 68.8 570.0999999999999 68.8ZM544.9999999999999 68.8V0.0H552.3V68.8Z"/><path class="lt lt7" d="M667.8999999999999 69.8Q659.8999999999999 69.8 654.0999999999999 66.75Q648.3 63.699999999999996 643.8999999999999 58.199999999999996L648.9999999999999 53.199999999999996Q652.4999999999999 58.099999999999994 657.1499999999999 60.5Q661.8 62.9 668.1999999999999 62.9Q674.8 62.9 678.8999999999999 59.9Q682.9999999999999 56.9 682.9999999999999 51.599999999999994Q682.9999999999999 47.5 681.0999999999999 44.849999999999994Q679.1999999999999 42.199999999999996 676.1499999999999 40.55Q673.0999999999999 38.89999999999999 669.3999999999999 37.599999999999994Q665.6999999999999 36.3 662.05 34.849999999999994Q658.3999999999999 33.4 655.3 31.199999999999996Q652.1999999999999 28.999999999999993 650.3499999999999 25.599999999999994Q648.4999999999999 22.199999999999996 648.4999999999999 16.89999999999999Q648.4999999999999 11.299999999999997 651.1999999999998 7.299999999999997Q653.8999999999999 3.299999999999997 658.5999999999999 1.1499999999999986Q663.3 -1.0 669.3 -1.0Q675.9999999999999 -1.0 681.2499999999999 1.5999999999999943Q686.4999999999999 4.199999999999989 689.9999999999999 8.599999999999994L684.9999999999999 13.599999999999994Q681.8 9.799999999999997 678.0 7.799999999999997Q674.1999999999999 5.799999999999997 669.0999999999999 5.799999999999997Q663.0999999999999 5.799999999999997 659.4999999999999 8.599999999999994Q655.8999999999999 11.399999999999991 655.8999999999999 16.39999999999999Q655.8999999999999 20.299999999999997 657.7499999999999 22.699999999999996Q659.5999999999999 25.099999999999994 662.6999999999999 26.699999999999996Q665.8 28.299999999999997 669.4499999999999 29.549999999999997Q673.0999999999999 30.799999999999997 676.8 32.3Q680.4999999999999 33.8 683.55 36.099999999999994Q686.5999999999999 38.39999999999999 688.4999999999999 41.949999999999996Q690.3999999999999 45.5 690.3999999999999 51.0Q690.3999999999999 59.9 684.3499999999999 64.85Q678.3 69.8 667.8999999999999 69.8Z"/></g><path class="star" d="M472.25,35.09 Q472.97,49.51 481.19,50.22 Q472.97,50.94 472.25,65.36 Q471.53,50.94 463.31,50.22 Q471.53,49.51 472.25,35.09Z" style="transform-origin:472.25px 50.22px"/></svg>`;
// Logo animé (reflet qui traverse le mot)
const logoHTML = () => `<span class="lg-sh"><span class="base">${LOGO_SVG}</span><span class="shine">${LOGO_SVG}</span></span>`;
// alertes manager (cloche dans le menu, bandeau dans la salle de contrôle) : chargées à la demande
function loadAlerts(mode) {
  if (window.ALERTS) return ALERTS[mode]();
  const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "/alerts.css"; document.head.appendChild(l);
  const sc = document.createElement("script"); sc.src = "/alerts-ui.js"; sc.onload = () => { try { ALERTS[mode](); } catch (e) {} }; document.body.appendChild(sc);
}
if (/^\/salle/.test(location.pathname)) addEventListener("load", () => { loadAlerts("mountStrip"); loadChallenges("salle"); });
// défis de la semaine : carte sur l'accueil, écran « défi réussi », bandeau de la salle
function loadChallenges(mode, host) {
  const run = () => { try { mode === "salle" ? CHALL.salle() : CHALL.mount(host); } catch (e) {} };
  if (window.CHALL) return run();
  const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "/challenge.css"; document.head.appendChild(l);
  const sc = document.createElement("script"); sc.src = "/challenge-ui.js"; sc.onload = run; document.body.appendChild(sc);
}
// notifications (téléphone ou ordinateur) : chargées à la demande
const IS_DESK = (() => { const u = navigator.userAgent || ""; return !/Android|iP(hone|ad|od)|Mobi|Tablet/i.test(u) && !(u.includes("Mac") && "ontouchend" in document); })();
function loadPush(cb) {
  if (window.PUSH) return cb && cb();
  if (!document.querySelector('link[href="/push.css"]')) { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "/push.css"; document.head.appendChild(l); }
  const sc = document.createElement("script"); sc.src = "/push-ui.js"; sc.onload = () => { try { cb && cb(); } catch (e) {} }; document.body.appendChild(sc);
}
function openPush() { loadPush(() => PUSH.sheet()); }
// salon vocal : il vit dans sa propre petite fenêtre pour ne pas couper quand on change de page
function openVoice(room) {
  const url = "/vocal" + (room ? "?r=" + encodeURIComponent(room) : "");
  let w = null; try { w = window.open("", "stellads-vocal", "width=460,height=780"); } catch (e) {}
  if (!w) { voiceBlocked(url); return false; }
  let blank = true; try { blank = !w.location.href || w.location.href === "about:blank"; } catch (e) {}
  if (blank) w.location.href = url;
  else if (room) { try { const c = new BroadcastChannel("stellads-voice"); c.postMessage({ cmd: "room", room }); setTimeout(() => c.close(), 500); } catch (e) {} }
  try { w.focus(); } catch (e) {} return true;
}
// le navigateur a bloqué la fenêtre : on propose un bouton (un clic l'autorise), sans quitter la page en cours
function voiceBlocked(url) {
  document.querySelector(".vo-blk")?.remove(); const b = document.createElement("div"); b.className = "vo-blk";
  b.style.cssText = "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147481001;display:flex;align-items:center;gap:12px;padding:10px 10px 10px 16px;border-radius:16px;background:#141414;border:1px solid #2f2f2f;box-shadow:0 24px 60px -12px #000;color:#ddd;font:600 13px Inter,system-ui,sans-serif;max-width:calc(100vw - 24px)";
  b.innerHTML = `<span>🎙 Ton navigateur a bloqué la fenêtre du vocal</span><button type="button" style="height:36px;border-radius:11px;border:0;background:#5fd3a2;color:#05261a;font:800 12.5px Inter,sans-serif;padding:0 14px;cursor:pointer;flex-shrink:0">Ouvrir le vocal</button><button type="button" aria-label="Fermer" style="width:30px;height:30px;border-radius:9px;border:0;background:transparent;color:#888;cursor:pointer;flex-shrink:0">✕</button>`;
  const [go, x] = b.querySelectorAll("button");
  go.onclick = () => { let w = null; try { w = window.open(url, "stellads-vocal", "width=460,height=780"); } catch (e) {}
    if (w) { b.remove(); try { w.focus(); } catch (e) {} } else notify("Fenêtre toujours bloquée", "Autorise les fenêtres pop-up pour ce site (icône dans la barre d'adresse)", "err"); };
  x.onclick = () => b.remove(); document.body.appendChild(b);
}
window.openVoice = openVoice;
document.addEventListener("click", e => { const a = e.target.closest && e.target.closest('a[href="/vocal"]'); if (!a || location.pathname === "/vocal") return; e.preventDefault(); openVoice(); });
const VOICE_UI = (() => {
  let on = false, n = 0, seen = 0, need = false, bar = null, blk = false, bbar = null;
  const paint = () => {
    document.querySelectorAll('.sidebar a[href="/vocal"]').forEach(a => { let p = a.querySelector(".nav-voc");
      if (!p) { p = document.createElement("span"); p.className = "nav-voc"; p.style.cssText = "margin-left:auto;display:inline-flex;align-items:center;gap:5px;font:800 11.5px Inter,sans-serif;color:#5fd3a2"; a.appendChild(p); }
      p.innerHTML = on ? `<i style="width:7px;height:7px;border-radius:50%;background:#5fd3a2;box-shadow:0 0 8px #5fd3a2"></i>${n}` : ""; });
    if (need && !on) { if (!bar) { bar = document.createElement("div"); bar.className = "vo-bar";
        bar.style.cssText = "position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:2147481000;display:flex;align-items:center;gap:12px;padding:8px 8px 8px 16px;border-radius:999px;background:rgba(15,30,24,.92);border:1px solid rgba(95,211,162,.5);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);color:#cdeedd;font:600 13px Inter,system-ui,sans-serif;box-shadow:0 20px 50px -10px rgba(0,0,0,.8);max-width:calc(100vw - 20px)";
        bar.innerHTML = `<span>${innerWidth < 600 ? "🎙 Vocal obligatoire en shift" : "🎙 Le vocal est obligatoire pendant ton shift"}</span><button type="button" style="height:32px;border-radius:999px;border:0;background:#5fd3a2;color:#05261a;font:800 12.5px Inter,sans-serif;padding:0 14px;cursor:pointer;flex-shrink:0">Rejoindre</button>`;
        bar.querySelector("button").onclick = () => openVoice("equipe"); document.body.appendChild(bar); } }
    else if (bar) { bar.remove(); bar = null; }
    // la fenêtre du vocal n'a pas le droit de jouer le son tant qu'on n'a pas cliqué dedans
    if (on && blk && location.pathname !== "/vocal") { if (!bbar) { bbar = document.createElement("div"); bbar.className = "vo-bar vo-blkd";
        bbar.style.cssText = "position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:2147481000;display:flex;align-items:center;gap:12px;white-space:nowrap;max-width:calc(100vw - 24px);padding:8px 8px 8px 16px;border-radius:999px;background:rgba(58,42,6,.95);border:1px solid #f0b54a;-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);font:700 13px Inter,sans-serif;color:#ffe2a8;box-shadow:0 12px 40px rgba(0,0,0,.5)";
        bbar.innerHTML = `<span>${innerWidth < 600 ? "🔇 Son du vocal bloqué" : "🔇 Tu n'entends pas le salon : clique dans la fenêtre du vocal"}</span><button type="button" style="height:32px;border-radius:999px;border:0;background:#f0b54a;color:#2a1c00;font:800 12.5px Inter,sans-serif;padding:0 14px;cursor:pointer;flex-shrink:0">${innerWidth < 600 ? "Ouvrir" : "Ouvrir la fenêtre"}</button>`;
        bbar.querySelector("button").onclick = () => openVoice(); document.body.appendChild(bbar); } }
    else if (bbar) { bbar.remove(); bbar = null; }
  };
  let bc = null; try { bc = new BroadcastChannel("stellads-voice"); bc.onmessage = e => { const d = e.data || {}; if (!("on" in d)) return; on = !!d.on; window.VOICE_LIVE = on; n = d.count || 0; blk = !!d.blocked; seen = Date.now(); paint(); }; } catch (e) {}
  try { bc && location.pathname !== "/vocal" && bc.postMessage({ cmd: "ping" }); } catch (e) {}   // la fenêtre vocale répond avec son état
  // push-to-talk : la touche choisie marche aussi quand une page du site est au premier plan
  if (bc && location.pathname !== "/vocal") {
    let held = false; const cfg = () => { try { return JSON.parse(localStorage.getItem("vc:ptt") || "null"); } catch (e) { return null; } };
    const typing = e => { const t = e.target; return t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) && e.key && e.key.length === 1; };
    const rel = () => { if (held) { held = false; bc.postMessage({ ptt: false }); } };
    document.addEventListener("keydown", e => { const c = cfg(); if (!c || !c.on || e.code !== c.code || !on || typing(e)) return; e.preventDefault(); if (!e.repeat && !held) { held = true; bc.postMessage({ ptt: true }); } });
    document.addEventListener("keyup", e => { const c = cfg(); if (c && e.code === c.code) rel(); });
    window.addEventListener("blur", rel); document.addEventListener("visibilitychange", () => document.hidden && rel());
  }
  setInterval(() => { if (on && Date.now() - seen > 12e3) { on = false; window.VOICE_LIVE = false; paint(); } }, 4e3);
  async function check() { try { const r = await api("/api/voice/presence"); if (r.me) { on = true; seen = Date.now(); } n = r.count; } catch (e) {} paint(); }
  return { start(me) { need = !!me.voiceNeeded; if (me.viewAs) return; check(); setInterval(async () => { if (document.hidden) return;
    try { const m = await api("/api/me", { fresh: true }); need = !!m.voiceNeeded; } catch (e) {} check(); }, 30e3); } };
})();
function renderShell(active, me) {
  if (me && !EMBED && location.pathname !== "/vocal") setTimeout(() => VOICE_UI.start(me), 1200);
  if (me && me.role === "chatter") PLANREM.start();
  // Stella's : styles et cosmétiques partout, solde et petites notifications pour les chatters
  if (me && !document.querySelector('link[href="/stellas.css"]')) { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "/stellas.css"; document.head.appendChild(l);
    const s = document.createElement("script"); s.src = "/looks.js"; document.body.appendChild(s);
    if (me.role === "chatter" && !EMBED) { const u = document.createElement("script"); u.src = "/stellas-ui.js"; document.body.appendChild(u); } }
  if (me && !EMBED) setTimeout(() => loadPush(() => PUSH.sync()), 2500);
  // aperçu « vue chatter » du fondateur : bandeau permanent avec retour d'un clic
  if (me && me.viewAs && !document.querySelector(".va-bar")) {
    const b = document.createElement("div"); b.className = "va-bar";
    b.innerHTML = `<span>👁 Tu vois le site comme <b>${esc(me.viewAs.username)}</b> · aperçu en lecture seule</span><button type="button">Revenir à mon compte</button>`;
    const st = document.createElement("style"); st.textContent = `.va-bar{position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:2147482000;display:flex;align-items:center;gap:12px;padding:8px 8px 8px 16px;border-radius:999px;background:rgba(232,194,122,.14);border:1px solid rgba(232,194,122,.55);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);color:#f3d9a4;font:600 13px Inter,system-ui,sans-serif;box-shadow:0 20px 50px -10px rgba(0,0,0,.8);white-space:nowrap;max-width:calc(100vw - 20px)}
      .va-bar b{color:#fff}.va-bar span{overflow:hidden;text-overflow:ellipsis}.va-bar button{height:32px;border-radius:999px;border:0;background:#f3d9a4;color:#1a1408;font:800 12.5px Inter,system-ui,sans-serif;padding:0 14px;cursor:pointer;flex-shrink:0}
      @media(max-width:600px){.va-bar{bottom:auto;top:10px}.va-bar span{font-size:12px}}`;
    document.head.appendChild(st); document.body.appendChild(b);
    b.querySelector("button").onclick = async () => { try { await api("/api/view-as/stop", { method: "POST" }); } catch (e) {} try { sessionStorage.clear(); } catch (e) {} location.href = "/admin"; };
  }
  // anniversaire ou ancienneté : confettis une fois par jour à l'ouverture du site
  if (me && me.celebrate && !me.pushNeeded) { const k = "cel:" + me.celebrate.key + ":" + new Date().toDateString(); let seen = false; try { seen = !!localStorage.getItem(k); localStorage.setItem(k, "1"); } catch (e) {}
    if (!seen) setTimeout(() => celebrateFx(me.celebrate), 700); }
  // chatters : notifications obligatoires (écran bloquant tant qu'aucun appareil n'est abonné)
  if (me && me.pushNeeded && !EMBED) loadPush(() => PUSH.gate());
  // accueil : configurer son compte (premier lancement), puis activer les notifications
  if (me && active === "home" && !EMBED && me.role !== "trainee") setTimeout(() => { const h = document.getElementById("hm"); if (!h) return;
    if (!me.onboarded && me.role === "chatter") { if (document.querySelector(".ob-nudge")) return; const c = document.createElement("a"); c.className = "ps-nudge ob-nudge"; c.href = "/bienvenue"; c.style.textDecoration = "none";
      c.innerHTML = `<span class="ps-bell">✦</span><div><b>Configure ton compte en 1 minute</b><small>${IS_DESK ? "Tes créatrices et les notifications" : "Tes créatrices, l’appli sur ton téléphone et les notifications"}</small></div><span class="ps-go" style="display:inline-flex;align-items:center">C’est parti</span>`;
      loadPush(() => h.parentNode.insertBefore(c, h)); }
    else loadPush(() => PUSH.nudge(h)); }, 1400);
  if (me) { document.documentElement.classList.add("rk-" + RKOF(me)); window.RK = RKOF(me); }
  if (me && RKOF(me) === "founder" && !document.getElementById("v2css")) { const l = document.createElement("link"); l.id = "v2css"; l.rel = "stylesheet"; l.href = "/v2.css?v=2"; document.head.appendChild(l);
    addEventListener("mousemove", e => { const r = document.documentElement.style; r.setProperty("--mx", e.clientX + "px"); r.setProperty("--my", e.clientY + "px"); }, { passive: true }); }
  // pages réservées : l'Assistante n'a ni salle de contrôle, ni ventes, ni Studio, ni défis
  if (me && ((RKOF(me) === "assistant" && ["salle", "studio", "ventes", "defis", "fondateur", "parrainage", "simu", "tests"].includes(active)) || (active === "equipe" && !["tl", "founder", "manager"].includes(RKOF(me))) || (active === "fondateur" && !["founder", "manager"].includes(RKOF(me))))) {
    addEventListener("unhandledrejection", e => { if (e.reason && e.reason.redirect) e.preventDefault(); });
    go("/home"); throw Object.assign(new Error("Redirection vers l'accueil"), { redirect: true }); }
  // un stagiaire n'a accès qu'à l'accueil et au simulateur
  if (me && me.role === "trainee" && !["home", "simu", "tests", "chat", "formation"].includes(active)) {
    addEventListener("unhandledrejection", e => { if (e.reason && e.reason.redirect) e.preventDefault(); });
    go("/home"); throw Object.assign(new Error("Redirection vers l'accueil"), { redirect: true }); }
  // présence : un petit signal toutes les 45 s tant que la page est ouverte et visible (le manager voit qui est en ligne)
  if (me && !window.__ping) { window.__ping = 1; const ping = () => { if (!document.hidden && !document.prerendering) fetch("/api/ping", { credentials: "same-origin" }).catch(() => {}); };
    setInterval(ping, 45e3); document.addEventListener("visibilitychange", ping); }
  window.ME_SHELL = me; PG_ON().then(() => setTimeout(() => { try { INTRO.check(me); } catch (e) {} }, 0));
  if (me && me.role === "trainee") setTimeout(() => { try { DEADLINE.mount(me.deadline); } catch (e) {} }, 0);
  // assistant « Demande à StellADS » pour les chatters et les élèves (pas dans le simulateur, où il gênerait la saisie)
  if (me && (me.role === "chatter" || me.role === "trainee") && active !== "simu" && active !== "chat" && active !== "tests" && !window.ASSIST) {
    const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "/assist.css"; document.head.appendChild(l);
    const sc = document.createElement("script"); sc.src = "/assist-ui.js"; sc.onload = () => { try { ASSIST_MOUNT(me); } catch (e) {} }; document.body.appendChild(sc);
  }
  // pauses : pastille flottante + écran de pause, sur toutes les pages des chatters
  if (me && me.role === "chatter" && !window.PAUSEUI) {
    const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "/pause.css"; document.head.appendChild(l);
    const sc = document.createElement("script"); sc.src = "/pause-ui.js"; sc.onload = () => { try { PAUSEUI.mount(me, active); } catch (e) {} }; document.body.appendChild(sc);
  }
  // annonces importantes / urgentes de #informations : bandeau sur l'accueil, écran bloquant partout
  if (me && me.role === "chatter" && !window.ANNOUNCE) {
    const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "/announce.css"; document.head.appendChild(l);
    const sc = document.createElement("script"); sc.src = "/announce-ui.js"; sc.onload = () => { try { ANNOUNCE.mount(me, active); } catch (e) {} }; document.body.appendChild(sc);
  }
  // achats des fans : carte avec le nom du fan et un bouton vers la conversation (chatters, et managers qui envoient des médias)
  if (me && (me.role === "chatter" || me.role === "admin") && !me.viewAs && !EMBED && !window.PAIDUI) {
    const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "/paid.css"; document.head.appendChild(l);
    const sc = document.createElement("script"); sc.src = "/paid-ui.js"; sc.onload = () => { try { PAIDUI.mount(me, active); } catch (e) {} }; document.body.appendChild(sc);
  }
  // chat : compteur de messages non lus dans le menu
  if (me && active !== "chat") { const cu = () => api("/api/chat/unread").then(c => updateBadge(c.n, "chat")).catch(() => {}); setTimeout(cu, 800); setInterval(() => { if (!document.hidden) cu(); }, 30e3); }
  const el = document.getElementById("sidebar"); if (!el) return;
  const MGR = me.role === "admin", mods = MGR ? mgrMods(me, modsFor(me)) : modsFor(me);
  let AK = MGR ? mgrKey(active) : active;
  const isOn = m => m.keys ? m.keys.includes(AK) : m.id === AK;
  const badge = m => ["ventes", "studio", "chat", "g-ventes"].includes(m.id);
  let html = `<div class="sb-top"><a class="logo" href="/home" aria-label="StellADS — Accueil">${logoHTML()}</a><button class="sb-col" type="button" aria-label="Réduire le menu" title="Réduire le menu"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg></button></div><nav>`, sec;
  mods.forEach((m, i) => {
    if (m.section && m.section !== sec) { sec = m.section; html += `<div class="sec">${esc(sec)}</div>`; }
    html += `<a href="${m.href}" style="--i:${i}" data-tip="${esc(m.label)}" data-k="${esc((m.keys || [m.id]).join(" "))}" class="${isOn(m) ? "on" : ""}" ${isOn(m) ? 'aria-current="page"' : ""}>${icon(m.icon)}<span class="lb">${chars(m.label)}</span><span class="sr">${esc(m.label)}</span>${badge(m) ? `<em class="navbadge hidden" data-badge="${m.id === "g-ventes" ? "ventes" : m.id}"></em>` : ""}</a>`;
  });
  html += `<span class="nv-line" aria-hidden="true"></span></nav><div class="me">${me.role === "trainee" ? `<span class="av">${esc(me.username[0])}</span>` : `<a class="av" href="/profil" title="Mon profil" aria-label="Mon profil" style="${me.color ? `--ac:${esc(me.color)};` : ""}${me.avatar ? `background:#111 url(${esc(me.avatar)}) center/cover;font-size:0;` : ""}">${esc((me.name || me.username)[0])}</a>`}<div><b>${esc(me.name || me.username)}</b><small>${esc(me.roleLabel || (me.role === "admin" ? "Manager" : me.role === "trainee" ? "En sélection" : "Chatter"))}</small></div>
    ${me.role === "trainee" && INTRO_ON ? `<button onclick="INTRO.show(ME_SHELL,{replay:true})" title="Revoir la présentation" aria-label="Revoir la présentation"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M10 8.5v7l5.5-3.5z" fill="currentColor"/></svg></button>` : ""}${me.role === "trainee" || me.role === "admin" ? "" : `<button onclick="openPush()" title="${IS_DESK ? "Notifications" : "Notifications sur le téléphone"}" aria-label="${IS_DESK ? "Notifications" : "Notifications sur le téléphone"}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IS_DESK ? '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0"/>' : '<rect x="6" y="2.5" width="12" height="19" rx="3"/><path d="M10.5 18.5h3"/><circle cx="17.5" cy="5.5" r="3" fill="currentColor" stroke="none" opacity=".9"/>'}</svg></button>`}<button onclick="logout()" title="Déconnexion" aria-label="Déconnexion" style="margin-left:0">${icon("logout")}</button></div>`;
  el.innerHTML = html;
  if (me.role === "admin") loadAlerts("mountBell");   // cloche des alertes du shift
  // mode réduit (ordinateur) : mémorisé d'une page à l'autre
  const col = el.querySelector(".sb-col");
  const setMini = (on, anim) => { el.classList.toggle("mini", on); el.classList.toggle("mini-anim", !!anim); col.setAttribute("aria-label", on ? "Agrandir le menu" : "Réduire le menu"); col.title = col.getAttribute("aria-label");
    document.documentElement.classList.toggle("sb-mini", on); try { localStorage.setItem("stMini", on ? "1" : ""); } catch (_) {} };
  let mini = false; try { mini = localStorage.getItem("stMini") === "1"; } catch (_) {}
  setMini(mini, false);
  col.addEventListener("click", () => { setMini(!el.classList.contains("mini"), true); setTimeout(() => dispatchEvent(new Event("resize")), 560); });
  // Le menu de gauche glisse en place une seule fois par session (après l'intro)
  
  // Dock flottant (téléphone)
  let dock = document.getElementById("dock");
  if (!dock) { dock = document.createElement("nav"); dock.id = "dock"; dock.className = "dock"; dock.setAttribute("aria-label", "Navigation principale"); document.body.appendChild(dock); }
  dock.innerHTML = `<span class="dk-line" aria-hidden="true"></span>` + mods.filter(m => !(m.nodock || []).includes(me.role) && !(m.nodock || []).includes(RKOF(me)) && !(me.role === "admin" && m.id === "simu")).map(m => `<a href="${m.href}" class="di ${isOn(m) ? "on" : ""}" ${isOn(m) ? 'aria-current="page"' : ""} aria-label="${esc(m.label)}">${icon(m.icon)}<span class="lb">${chars(m.short || m.label)}</span>${badge(m) ? `<em class="navbadge hidden" data-badge="${m.id === "g-ventes" ? "ventes" : m.id}"></em>` : ""}</a>`).join("");
  // managers : onglets du groupe en haut de page ; Gestion change d'onglet sans recharger (lien avec #, ou clic dans la page)
  if (MGR) { mountGTabs(mods, AK);
    const re = () => { AK = mgrKey(active); el.querySelectorAll("nav a[data-k]").forEach(a => { const on = a.dataset.k.split(" ").includes(AK); a.classList.toggle("on", on); if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); }); mountGTabs(mods, AK); };
    addEventListener("hashchange", re); addEventListener("st:tab", re); }
  // Le menu de gauche et le dock font leur entrée une seule fois par session (après l'intro)
  try { if (!sessionStorage.getItem("stNav")) { el.classList.add("nav-in"); dock.classList.add("dock-in"); sessionStorage.setItem("stNav", "1"); } } catch (e) {}
  dock.querySelectorAll("a").forEach(a => a.addEventListener("click", e => {
    if (a.classList.contains("on") || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    dock.querySelector(".on")?.classList.remove("on");
    a.classList.add("on"); NAVFX.dock?.to(a, true); const iv = setInterval(() => NAVFX.dock?.to(a, false), 30); setTimeout(() => clearInterval(iv), 460);
    setTimeout(() => go(a.getAttribute("href")), 260); // laisse le trait glisser avant de changer de page
  }));
  // menu de gauche : on note d'où l'on part pour que le trait glisse sur la page suivante, et où en était le défilement du menu
  const nav = el.querySelector("nav");
  el.querySelectorAll("nav a").forEach(a => a.addEventListener("click", e => {
    if (a.classList.contains("on") || e.metaKey || e.ctrlKey) return;
    const o = el.querySelector("nav a.on"); try { if (o) sessionStorage.setItem("stNavFrom", JSON.stringify({ y: o.offsetTop, h: o.offsetHeight })); sessionStorage.setItem("stNavScroll", String(nav.scrollTop)); } catch (_) {}
  }));
  // le menu garde sa position d'une page à l'autre, et l'entrée active reste visible
  const keepScroll = () => { if (!nav || nav.scrollHeight <= nav.clientHeight) return; let y = null; try { y = sessionStorage.getItem("stNavScroll"); } catch (_) {}
    if (y !== null) nav.scrollTop = +y; const on = nav.querySelector("a.on");
    if (on && (on.offsetTop < nav.scrollTop + 8 || on.offsetTop + on.offsetHeight > nav.scrollTop + nav.clientHeight - 16)) nav.scrollTop = Math.max(0, on.offsetTop - nav.clientHeight / 2 + on.offsetHeight / 2); };
  keepScroll(); nav && nav.addEventListener("scroll", () => { try { sessionStorage.setItem("stNavScroll", String(nav.scrollTop)); } catch (_) {} }, { passive: true });
  // page pré-chargée : le trait du menu part de la page d'où l'on vient au moment où on l'ouvre vraiment
  if (document.prerendering) PG_ON().then(() => { keepScroll(); NAVFX.side = navLine(nav, el.querySelector(".nv-line"), "y"); });
  else NAVFX.side = navLine(nav, el.querySelector(".nv-line"), "y");
  // pré-chargement : en survolant une entrée du menu, le navigateur prépare déjà la page (Chrome, Edge)
  try { if (!document.querySelector('script[type="speculationrules"]') && HTMLScriptElement.supports && HTMLScriptElement.supports("speculationrules")) {
    const sr = document.createElement("script"); sr.type = "speculationrules";
    sr.textContent = JSON.stringify({ prerender: [{ where: { and: [{ selector_matches: ".sidebar nav a, .dock a" }, { not: { selector_matches: ".on" } }] }, eagerness: "moderate" }] });
    document.head.appendChild(sr); } } catch (_) {}
  NAVFX.dock = navLine(dock, dock.querySelector(".dk-line"), "x");
  if (me.role === "admin") api("/api/admin/sales/count").then(c => updateBadge(c.pending)).catch(() => {});
  if (me.role === "admin") { const sb = () => api("/api/admin/customs/count").then(c => updateBadge(c.n, "studio")).catch(() => {}); sb(); setInterval(() => { if (!document.hidden) sb(); }, 60e3); }
  if (me.role === "chatter") { const sb = () => api("/api/customs/mine").then(c => updateBadge(c.ready, "ventes")).catch(() => {}); sb(); setInterval(() => { if (!document.hidden) sb(); }, 60e3); }
}
// lettres séparées : elles basculent une à une quand la page devient active
const chars = t => [...String(t)].map((c, i) => `<span class="ch" aria-hidden="true" style="--i:${i}">${c === " " ? "&nbsp;" : esc(c)}</span>`).join("");
const NAVFX = {};
// trait lumineux à ressort : le bord qui avance part en premier, l'indicateur s'étire puis se rétracte
function navLine(wrap, line, ax) {
  if (!wrap || !line) return null;
  const X = ax === "x", S = (x, k) => ({ x, t: x, v: 0, k, c: 21 });
  const P = (el) => X ? [el.offsetLeft + 12, el.offsetLeft + el.offsetWidth - 12] : [el.offsetTop, el.offsetTop + el.offsetHeight];
  const on = wrap.querySelector("a.on"); if (!on) { line.style.opacity = 0; return null; }
  let [a0, z0] = P(on); const A = S(a0, 200), Z = S(z0, 200);
  let from = null; if (!X) try { from = JSON.parse(sessionStorage.getItem("stNavFrom") || "null"); sessionStorage.removeItem("stNavFrom"); } catch (_) {}
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (from && !reduce) { A.x = from.y; Z.x = from.y + from.h; on.querySelector(".lb")?.classList.add("fin"); }
  let raf = 0, last = 0;
  const draw = () => { if (X) { line.style.transform = `translateX(${A.x.toFixed(2)}px)`; line.style.width = Math.max(4, Z.x - A.x).toFixed(2) + "px"; }
    else { line.style.transform = `translateY(${A.x.toFixed(2)}px)`; line.style.height = Math.max(4, Z.x - A.x).toFixed(2) + "px"; } };
  const tick = now => { const dt = Math.min(.05, (now - (last || now)) / 1000); last = now;
    for (let k = 0; k < 3; k++) [A, Z].forEach(s => { s.v += (-s.k * (s.x - s.t) - s.c * s.v) * dt / 3; s.x += s.v * dt / 3; });
    draw(); if (Math.abs(A.x - A.t) + Math.abs(Z.x - Z.t) + Math.abs(A.v) + Math.abs(Z.v) > .05) raf = requestAnimationFrame(tick); else { raf = 0; last = 0; } };
  const to = (el, flip) => { const [a, z] = P(el); if (a > A.x) { Z.k = 320; A.k = 130; } else { A.k = 320; Z.k = 130; } A.t = a; Z.t = z;
    if (flip) { const lb = el.querySelector(".lb"); lb?.classList.remove("fin"); void lb?.offsetWidth; lb?.classList.add("fin"); }
    if (reduce) { A.x = a; Z.x = z; draw(); return; } if (!raf) raf = requestAnimationFrame(tick); };
  draw(); to(on, false);
  addEventListener("resize", () => { const o = wrap.querySelector("a.on"); if (o) { const [a, z] = P(o); A.x = A.t = a; Z.x = Z.t = z; draw(); } });
  return { to };
}
// pastille des ventes à valider : le chiffre défile quand il change
function updateBadge(n, key = "ventes") { document.querySelectorAll(`[data-badge="${key}"]`).forEach(b => { b.classList.toggle("hidden", !n); const s = String(n), old = b.dataset.v; if (old === s) return; b.dataset.v = s;
  b.innerHTML = s.split("").map(d => `<span class="dg"><span style="transform:translateY(${old ? 10 : -d * 10}%)">${[...Array(10).keys()].join("<br>")}</span></span>`).join("");
  if (old) { requestAnimationFrame(() => requestAnimationFrame(() => b.querySelectorAll(".dg > span").forEach((sp, i) => { sp.style.transition = `transform .9s cubic-bezier(.2,1.4,.4,1) ${i * .06}s`; sp.style.transform = `translateY(${-s[i] * 10}%)`; })));
    b.classList.remove("bump"); void b.offsetWidth; b.classList.add("bump"); } }); }

async function logout() { await api("/api/logout", { method: "POST" }).catch(() => {}); go("/"); }

// Rendu d'un rapport d'évaluation (utilisé côté chatter et côté manager)
function transcriptText(log) {
  return log.map(l => l.who === "fan" ? `[FAN] ${l.text}` : l.who === "chatter" ? `[CRÉATRICE] ${l.text}` :
    l.who === "ppv" ? `[PPV] « ${l.desc} » — ${l.price} € — ${l.status}` : "").filter(Boolean).join("\n");
}
function renderReport(sim) {
  const r = sim.report || {};
  const ppvs = sim.log.filter(l => l.who === "ppv");
  const crit = (r.criteria || []).map(c => `<div class="crit"><div class="row"><b>${esc(c.name)}</b><b style="color:${scoreColor(c.score * 10)}">${esc(c.score)}/10</b></div>
    <div class="meter" style="margin-top:6px"><div style="width:${Number(c.score) * 10}%;background:${scoreColor(c.score * 10)}"></div></div><p>${esc(c.comment)}</p></div>`).join("");
  const rw = (r.rewrites || []).map(x => `<div class="rewrite"><div class="o">✗ ${esc(x.original)}</div><div class="n">✓ ${esc(x.better)}</div><div style="color:var(--muted);margin-top:4px">${esc(x.why)}</div></div>`).join("");
  return `
  <div class="grid">
    <div class="card">
      <div class="row" style="align-items:flex-end;gap:16px"><div class="score" style="color:${scoreColor(sim.score)}">${sim.score}</div><div style="color:var(--muted);padding-bottom:6px">/ 100${sim.hints ? ` &nbsp;(${r.rawScore} − ${sim.hints * 3} pts de conseils)` : ""}</div></div>
      <p style="margin:10px 0 16px;line-height:1.5">${esc(r.verdict)}</p>
      <div class="row" style="gap:24px;flex-wrap:wrap">
        <div class="kpi"><small>Revenu</small><b style="font-size:16px">${sim.revenue} €</b></div>
        <div class="kpi"><small>Tps réponse moy.</small><b style="font-size:16px">${sim.avgRt !== null ? sim.avgRt + " s" : "—"}</b></div>
        <div class="kpi"><small>PPV achetés</small><b style="font-size:16px">${ppvs.filter(p => p.status === "acheté").length} / ${ppvs.length}</b></div>
        <div class="kpi"><small>Conseils</small><b style="font-size:16px">${sim.hints}</b></div>
      </div>
      ${false && r.ethics_flag ? `<div class="flag">⚠️ <b>Point éthique :</b> ${esc(r.ethics_flag)}</div>` : ""}
      <h2 style="margin-top:20px">Points forts</h2><ul>${(r.strengths || []).map(s => `<li>${esc(s)}</li>`).join("")}</ul>
      <h2 style="margin-top:14px">À améliorer</h2><ul>${(r.improvements || []).map(s => `<li>${esc(s)}</li>`).join("")}</ul>
    </div>
    <div class="card"><h2>Détail par critère</h2>${crit}</div>
  </div>
  ${rw ? `<div class="card" style="margin-top:20px"><h2>Réécritures suggérées</h2>${rw}</div>` : ""}
  <div class="card" style="margin-top:20px"><h2>Transcription</h2><pre class="transcript">${esc(transcriptText(sim.log))}</pre></div>`;
}

/* ===== Notifications élégantes (glissent du haut de l'écran) =====
   notify("Vente validée", "40 € ajoutés à la compta", "ok" | "info" | "err") */
const NTF_ICONS = { ok: "M5 12.5 10 17.5 19 7", info: "M12 8v5M12 16.5v.01", err: "M6 6l12 12M18 6 6 18" };
function notify(title, sub = "", kind = "ok") {
  let box = document.getElementById("ntfBox");
  if (!box) { box = document.createElement("div"); box.id = "ntfBox"; box.className = "ntfs"; box.setAttribute("role", "status"); box.setAttribute("aria-live", "polite"); document.body.appendChild(box); }
  const n = document.createElement("div"); n.className = "ntf " + kind;
  n.innerHTML = `<span class="ni"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${NTF_ICONS[kind] || NTF_ICONS.ok}"/></svg></span>
    <div class="nt"><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</div><span class="nl"><i></i></span>`;
  const bye = () => { n.classList.add("out"); setTimeout(() => n.remove(), 300); };
  n.onclick = bye; box.appendChild(n);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(bye, 3400);
}

/* ===== Coche de validation : un cercle et une coche se dessinent sur l'élément ===== */
function stamp(el, kind = "ok") {
  const s = document.createElement("div"); s.className = "stamp " + kind;
  s.innerHTML = kind === "ok"
    ? `<svg width="58" height="58" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="24" cy="24" r="20"/><path d="M15 24.5 21 30.5 33 18"/></svg>`
    : `<svg width="58" height="58" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="24" cy="24" r="20"/><path d="M17 17l14 14M31 17 17 31"/></svg>`;
  if (getComputedStyle(el).position === "static") el.style.position = "relative";
  el.appendChild(s);
  return new Promise(r => setTimeout(r, 1000));
}
// fait disparaître un élément en glissant puis en se repliant
function slideAway(el) {
  return new Promise(r => {
    el.style.maxHeight = el.offsetHeight + "px"; el.classList.add("leave");
    requestAnimationFrame(() => requestAnimationFrame(() => { el.classList.add("leaving"); }));
    setTimeout(r, 650);
  });
}

/* ===== Chargements : cartes grises avec un reflet ===== */
const SK = {
  line: (w = "100%", h = 12, mb = 12) => `<div class="sk" style="width:${w};height:${h}px;margin-bottom:${mb}px"></div>`,
  kpis: (n = 4) => `<div class="sk-kpis">${Array.from({ length: n }, () => `<div class="card sk-card">${SK.line("60%", 10, 14)}${SK.line("45%", 20, 0)}</div>`).join("")}</div>`,
  cards: (n = 2, rows = 3) => `<div class="sk-grid">${Array.from({ length: n }, () => `<div class="card sk-card">${SK.line("140px", 14, 20)}${Array.from({ length: rows }, (_, i) => SK.line(["100%", "85%", "92%", "70%"][i % 4])).join("")}</div>`).join("")}</div>`,
  tiles: (n = 6, h = 230) => `<div class="sk-tiles">${Array.from({ length: n }, () => `<div class="card sk-card" style="padding:0;overflow:hidden"><div class="sk" style="height:${h * 0.6}px;border-radius:0"></div><div style="padding:12px">${SK.line("50%", 18, 8)}${SK.line("70%", 10, 0)}</div></div>`).join("")}</div>`,
  table: (n = 5) => `<div class="card sk-card">${SK.line("160px", 14, 20)}${Array.from({ length: n }, () => `<div class="sk-row">${SK.line("22%", 12, 0)}${SK.line("30%", 12, 0)}${SK.line("15%", 12, 0)}</div>`).join("")}</div>`
};

/* ===== Appli installable (écran d'accueil iPhone / installation sur ordinateur) ===== */
if ("serviceWorker" in navigator) addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));

/* ---------------- Déblocage du son (Safari / Chrome sur Mac) ----------------
   Les navigateurs ne laissent démarrer le son qu'après un geste (clic, touche).
   Safari peut aussi mettre le son en pause (« interrupted ») après une veille ou un changement de sortie audio.
   À chaque geste, on relance tous les moteurs de son de la page. */
// pendant un appel vocal (fenêtre ouverte dans ce navigateur), on ne touche pas à la session audio : Safari couperait le micro
window.stCanPlayback = () => !(window.VOICE_LIVE || (() => { try { return Date.now() - (+localStorage.getItem("vc:live") || 0) < 12e4; } catch (e) { return false; } })());
const stAudio = window.stAudio = (() => {
  const list = [];
  const wake = () => list.forEach(c => { try {
    if (c.state !== "running") c.resume().catch(() => {});
    const b = c.createBuffer(1, 1, 22050), s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(0);   // WebKit : un son joué pendant le geste
  } catch (e) {} });
  ["pointerdown", "mousedown", "keydown", "touchend", "click"].forEach(ev => addEventListener(ev, wake, { capture: true, passive: true }));
  document.addEventListener("visibilitychange", () => { if (!document.hidden) list.forEach(c => { try { if (c.state !== "running") c.resume().catch(() => {}); } catch (e) {} }); });
  return { add: c => { if (c && !list.includes(c)) list.push(c); }, wake };
})();

/* ---------------- Sons (discrets : air et cristal) ---------------- */
const SND = window.SND = (() => {
  let ctx = null, out = null;
  const on = () => { try { return localStorage.getItem("stSound") !== "0"; } catch (e) { return true; } };
  function ac() {
    if (!on()) return null;
    try { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
      try { if (navigator.audioSession && location.pathname !== "/vocal" && window.stCanPlayback()) navigator.audioSession.type = "playback"; } catch (e) {}
      if (!ctx) { ctx = new C(); out = ctx.createGain(); out.gain.value = 0.16; out.connect(ctx.destination); stAudio.add(ctx); }
      if (ctx.state !== "running") ctx.resume().catch(() => {}); return ctx; } catch (e) { return null; }
  }
  let tone = function (f, at, len, peak, type, glide) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || "sine"; o.frequency.setValueAtTime(f, at); if (glide) o.frequency.exponentialRampToValueAtTime(glide, at + len * .9);
    g.gain.setValueAtTime(.0001, at); g.gain.exponentialRampToValueAtTime(peak, at + Math.min(.02, len / 4)); g.gain.exponentialRampToValueAtTime(.0001, at + len);
    o.connect(g); g.connect(out); o.start(at); o.stop(at + len + .05);
  };
  let air = function (at, len, f0, f1, peak, p0, p1) {
    const n = Math.floor(ctx.sampleRate * len), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * i / n);
    const src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = buf; bp.type = "bandpass"; bp.Q.value = 1.4; bp.frequency.setValueAtTime(f0, at); bp.frequency.exponentialRampToValueAtTime(f1, at + len);
    g.gain.value = peak; src.connect(bp); bp.connect(g);
    if (ctx.createStereoPanner && p0 != null) { const p = ctx.createStereoPanner(); p.pan.setValueAtTime(p0, at); p.pan.linearRampToValueAtTime(p1, at + len); g.connect(p); p.connect(out); } else g.connect(out);
    src.start(at);
  };
  // attend que le navigateur autorise le son (au plus ~1,5 s)
  async function ready() {
    const c = ac(); if (!c) return null;
    if (c.state !== "running") { try { await Promise.race([c.resume(), new Promise(r => setTimeout(r, 3000))]); } catch (e) {} }
    return c.state === "running" ? c : null;
  }
  return {
    ready,
    // t0 = moment (performance.now) où l'animation a commencé : les sons restent calés même si le son arrive en retard
    async opening(n, t0) {
      const c = await ready(); if (!c) return false;
      const late = (performance.now() - t0) / 1000, t = c.currentTime - late + .03;
      const _tone = tone, _air = air;
      tone = (f, at, ...r) => { if (at >= c.currentTime) _tone(f, at, ...r); };
      air = (at, ...r) => { if (at >= c.currentTime) _air(at, ...r); };
      tone(2637, t + .05, .35, .06); tone(3951, t + .1, .3, .04);
      air(t + .12, 1.0, 700, 4200, .5, -.8, .5); tone(1760, t + .2, .9, .025, "sine", 2637);
      [[1318.5, 0, 1.3, .18], [1975.5, .07, 1.5, .14], [2637, .16, .7, .05], [3951, .22, .5, .03]].forEach(([f, d, l, p]) => tone(f, t + 1.05 + d, l, p));
      [659.3, 784, 880, 987.8, 1174.7, 1318.5, 1568].slice(0, n).forEach((f, i) => tone(f, t + .95 + i * .07, .35, .045, "triangle"));
      [0, 1, 2, 3].forEach(i => tone(1200 + i * 90, t + 2.25 + i * .12, .08, .05, "triangle"));
      air(t + 2.5, 1.1, 2500, 8000, .22, .6, -.4); tone(2093, t + 2.7, 1.2, .03); tone(3136, t + 2.78, 1, .02);
      tone = _tone; air = _air;
      return true;
    },
    // petit son de bienvenue, si le navigateur a bloqué l'ouverture sonore
    welcome() { const c = ac(); if (!c) return; const t = c.currentTime + .03; [[1318.5, 0, 1.1, .14], [1975.5, .08, 1.3, .1], [2637, .18, .6, .04]].forEach(([f, d, l, p]) => tone(f, t + d, l, p)); },
    shift() { const c = ac(); if (!c) return; const t = c.currentTime + .02; air(t, .6, 500, 3000, .35, -.6, .6); tone(987.8, t + .5, .5, .12); tone(1318.5, t + .57, .6, .1); },
    unlock: ac
  };
})();


/* ---------------- Rappels de planning (chatters) ----------------
   Vérifie chaque minute : shift dans 30 min, shift commencé sans pointage, shift à reprendre.
   Affiche une notification dans l'appli et, si autorisé, une notification de l'appareil. */
const PLANREM = (() => {
  let on = false;
  const seen = k => { try { const m = JSON.parse(localStorage.getItem("stRem") || "{}"); if (m[k]) return true; m[k] = Date.now();
    Object.keys(m).forEach(x => { if (Date.now() - m[x] > 3 * 864e5) delete m[x]; }); localStorage.setItem("stRem", JSON.stringify(m)); return false; } catch (e) { return false; } };
  const hm = ms => new Date(ms).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  // heure de Paris (agence) → timestamp, quel que soit le fuseau du téléphone (chatters à l'étranger)
  window.parisTs = (date, hhmm) => { const [y, mo, d] = date.split("-").map(Number), [h, mi] = String(hhmm).split(":").map(Number), utc = Date.UTC(y, mo - 1, d, h, mi || 0);
    const off = (new Date(utc).toLocaleString("en-US", { timeZone: "Europe/Paris", timeZoneName: "shortOffset" }).match(/GMT([+-]\d+)/) || [])[1]; return utc - (off ? +off : 1) * 3600e3; };
  // heure locale du téléphone pour un créneau en heure de Paris (« 23h – 5h chez toi ») ; vide si le téléphone est à l'heure de Paris
  window.chezToi = s => { if (!s || !s.date || !s.start || !s.end) return ""; const a = parisTs(s.date, s.start); let b = parisTs(s.date, s.end); if (b <= a) b += 864e5;
    const par = new Date(a).toLocaleTimeString("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" }), loc = new Date(a).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    if (par === loc) return ""; const f = ms => { const d = new Date(ms); return d.getHours() + "h" + (d.getMinutes() ? String(d.getMinutes()).padStart(2, "0") : ""); };
    return `${f(a)} – ${f(b)} chez toi`; };
  function push(title, body, url) {
    notify(title, body, "info");
    try { if (window.Notification && Notification.permission === "granted" && navigator.serviceWorker)
      navigator.serviceWorker.ready.then(r => r.showNotification(title, { body, icon: "/icon-192.png", badge: "/icon-192.png", tag: title, data: { url: url || "/planning" } })).catch(() => {}); } catch (e) {}
  }
  async function check() {
    let d; try { d = await api("/api/planning/ping"); } catch (e) { return; }
    if (!d || !d.prefs) return;
    const now = Date.now(), n = d.next;
    if (n && d.prefs.before && n.state === "future" && n.start_ms - now <= (d.remind || 30) * 60000 && n.start_ms - now > 0 && !seen("b" + n.id + n.start_ms))
      push("Ton shift commence bientôt", `${n.model_name} · ${n.start} → ${n.end} · dans ${Math.max(1, Math.round((n.start_ms - now) / 60000))} min`);
    if (n && d.prefs.missed && n.state === "missing" && now - n.start_ms >= 5 * 60000 && !seen("m" + n.id + n.start_ms))
      push("Tu n'as pas encore pointé", `Ton shift sur ${n.model_name} a commencé à ${hm(n.start_ms)}`);
    if (d.prefs.swaps) (d.swaps || []).filter(w => now - w.created_at < 6 * 3.6e6).forEach(w => { if (!seen("s" + w.id))
      push("Un shift est à reprendre", `${w.from_name} · ${w.model_name} · ${w.start} → ${w.end}`); });
  }
  return { start() { if (on) return; on = true; setTimeout(check, 2500); setInterval(() => { if (!document.hidden) check(); }, 60000); document.addEventListener("visibilitychange", () => { if (!document.hidden) check(); }); } };
})();

/* =====================================================================
   Vidéo de présentation : obligatoire une fois, à la première connexion d'un chatter
   ===================================================================== */
// vidéo d'accueil : obligatoire pour les élèves, revisionnable à tout moment (fichier /video/presentation-v4.mp4)
const INTRO_ON = true;
const INTRO = window.INTRO = (() => {
  const SRC = "/video/presentation-v4.mp4", PSRC = "/video/ton-parcours.mp4";
  let box = null;
  const css = `
  .in-ov{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(5,5,5,.94);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);opacity:0;transition:opacity .5s}
  .in-ov.on{opacity:1}
  .in-w{width:min(1100px,100%);display:flex;flex-direction:column;gap:18px;transform:translateY(16px) scale(.98);transition:transform .7s cubic-bezier(.2,.9,.2,1)}
  .in-ov.on .in-w{transform:none}
  .in-hd{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap}
  .in-eb{font-size:11px;letter-spacing:.18em;color:#7a7a7a;font-weight:700}
  .in-t{font-family:Inter,sans-serif;font-weight:900;letter-spacing:-.045em;font-size:clamp(28px,4.4vw,46px);line-height:1.04;margin-top:6px;color:#f5f5f5}
  .in-t em{font-style:italic;background:linear-gradient(100deg,#fff,#8a8a8a 55%,#e6e6e6);-webkit-background-clip:text;background-clip:text;color:transparent;padding-right:.08em}
  .in-sub{font-size:13px;color:#8a8a8a;font-weight:600;max-width:340px}
  .in-v{position:relative;aspect-ratio:16/9;border-radius:22px;overflow:hidden;background:#000;border:1px solid #232323;box-shadow:0 40px 120px -30px rgba(0,0,0,.9)}
  .in-v video{display:block;width:100%;height:100%;object-fit:contain;background:#000}
  .in-cv{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;background:radial-gradient(circle at 50% 45%,rgba(20,20,20,.55),rgba(0,0,0,.85));transition:opacity .4s;text-align:center;padding:20px}
  .in-cv.off{opacity:0;pointer-events:none}
  .in-play{width:86px;height:86px;border-radius:50%;border:0;background:#ededed;color:#0a0a0a;display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 0 0 0 rgba(255,255,255,.4);animation:inPulse 2s infinite}
  .in-play svg{width:34px;height:34px;margin-left:5px}
  @keyframes inPulse{0%{box-shadow:0 0 0 0 rgba(255,255,255,.35)}70%{box-shadow:0 0 0 22px rgba(255,255,255,0)}100%{box-shadow:0 0 0 0 rgba(255,255,255,0)}}
  .in-cv b{font-weight:900;font-size:18px;color:#fff}.in-cv small{font-size:13px;color:#8a8a8a;font-weight:600}
  .in-ft{display:flex;align-items:center;gap:14px}
  .in-bar{flex:1;height:6px;border-radius:4px;background:#1f1f1f;overflow:hidden}.in-bar i{display:block;height:100%;width:0;background:linear-gradient(90deg,#bdbdbd,#fff);border-radius:4px}
  .in-tm{font-size:12px;font-weight:800;color:#8a8a8a;font-variant-numeric:tabular-nums;min-width:86px;text-align:right}
  .in-go{height:52px;border:0;border-radius:15px;padding:0 26px;background:#ededed;color:#0a0a0a;font-weight:900;font-size:16px;cursor:pointer;font-family:inherit}
  .in-ghost{height:44px;border:1px solid #2a2a2a;border-radius:13px;padding:0 18px;background:#161616;color:#e6e6e6;font-weight:800;font-size:14px;cursor:pointer;font-family:inherit}
  .in-ps{position:absolute;left:50%;top:50%;width:70px;height:70px;margin:-35px 0 0 -35px;border-radius:50%;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;color:#fff;opacity:0;transition:opacity .25s;pointer-events:none}
  .in-ps.on{opacity:1}
  @media (max-width:640px){.in-ov{padding:14px}.in-v{border-radius:16px}.in-sub{display:none}}`;
  const fmt = s => { s = Math.max(0, Math.round(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  // une vidéo qui n'a pas chargé n'est pas reproposée à chaque page : on attend 12 h sur ce navigateur
  const errSet = (src, on) => { try { on ? localStorage.setItem("intro-err:" + src, String(Date.now())) : localStorage.removeItem("intro-err:" + src); } catch (e) {} };
  const errRecent = src => { try { return Date.now() - (+localStorage.getItem("intro-err:" + src) || 0) < 12 * 3600e3; } catch (e) { return false; } };
  function show(me, opts = {}) {
    if (box) return;
    // candidat en sélection : la vidéo « Ton parcours chez StellADS » (ce qui va se passer pour lui), à la place de la présentation de l'agence
    const tr = me && me.role === "trainee" && !opts.src;
    const src = opts.src || (tr ? PSRC : SRC), seen = opts.seen || "/api/me/intro-seen";
    if (tr) opts = { eb: opts.replay ? "TON PARCOURS" : "BIENVENUE", title: opts.replay ? "Ton parcours en <em>2 minutes.</em>" : `Salut <em>${esc(me.name || me.username)}.</em>`,
      sub: opts.replay ? "Tu peux avancer, revenir en arrière ou fermer quand tu veux." : "Avant de commencer, regarde cette vidéo de 2 minutes : elle t'explique ce qui va se passer pour toi.", endSub: "Tu peux la revoir quand tu veux en haut de la page.", ...opts };
    const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
    box = document.createElement("div"); box.className = "in-ov"; box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", "Vidéo de présentation");
    box.innerHTML = `<div class="in-w">
      <div class="in-hd"><div><div class="in-eb">${opts.eb || (opts.replay ? "PRÉSENTATION" : "BIENVENUE")}</div><div class="in-t">${opts.title || (opts.replay ? "Tout StellADS en <em>3 minutes.</em>" : `Salut <em>${esc(me.name || me.username)}.</em>`)}</div></div>
        <div class="in-sub">${opts.sub || (opts.replay ? "Tu peux avancer, revenir en arrière ou fermer quand tu veux." : "Avant de commencer, regarde cette présentation de 3 minutes : elle t'explique tout le site.")}</div></div>
      <div class="in-v"><video playsinline preload="auto" src="${src}"></video>
        <div class="in-ps"><svg width="26" height="26" viewBox="0 0 24 24" fill="#fff"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg></div>
        <div class="in-cv" data-start><button class="in-play" aria-label="Lancer la présentation"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l12.5-7.5z"/></svg></button><b>Lancer la présentation</b><small>Monte le son 🔊</small></div>
        <div class="in-cv off" data-end><b style="font-size:24px">Tu es prêt.</b><small>${opts.endSub || "Tu peux la revoir quand tu veux depuis le menu."}</small><div style="display:flex;gap:10px;margin-top:6px"><button class="in-ghost" data-again>Revoir</button><button class="in-go" data-go>C'est parti</button></div></div>
        <div class="in-cv off" data-err><b>La vidéo ne se charge pas</b><small data-errt></small><button class="in-go" data-go>Continuer</button></div></div>
      <div class="in-ft"><span class="in-bar"><i></i></span><span class="in-tm">—</span>${opts.replay ? '<button class="in-ghost" data-close>Fermer</button>' : opts.skip ? '<button class="in-ghost" data-skip>Passer la vidéo</button>' : ""}</div></div>`;
    document.body.appendChild(box); document.body.style.overflow = "hidden";
    requestAnimationFrame(() => box.classList.add("on"));
    const v = box.querySelector("video"), bar = box.querySelector(".in-bar i"), tm = box.querySelector(".in-tm"), ps = box.querySelector(".in-ps");
    let maxT = 0, started = false;
    const start = () => { box.querySelector("[data-start]").classList.add("off"); box.querySelector("[data-end]").classList.add("off"); started = true; v.play().catch(() => {}); };
    box.querySelector("[data-start]").onclick = start;
    // lancement automatique quand le navigateur l'autorise (sinon, le bouton reste affiché)
    if (!opts.replay) v.play().then(() => { box.querySelector("[data-start]").classList.add("off"); started = true; }).catch(() => {});
    v.addEventListener("timeupdate", () => { if (!v.seeking) maxT = Math.max(maxT, v.currentTime); bar.style.width = (v.currentTime / (v.duration || 1) * 100) + "%"; tm.textContent = v.duration ? `${fmt(v.duration - v.currentTime)} restantes` : "—"; });
    // pas d'avance rapide : on revient au plus loin déjà regardé
    v.addEventListener("seeking", () => { if (!opts.replay && !opts.skip && v.currentTime > maxT + .5) v.currentTime = maxT; });
    v.addEventListener("click", () => { if (!started) return; if (v.paused) v.play(); else v.pause(); });
    v.addEventListener("pause", () => { if (!v.ended) ps.classList.add("on"); }); v.addEventListener("play", () => ps.classList.remove("on"));
    v.addEventListener("ended", () => { box.querySelector("[data-end]").classList.remove("off"); errSet(src, false); if (!opts.replay) api(seen, { body: {} }).catch(() => {}); });
    // vidéo qui ne charge pas : un nouvel essai, puis un message (avec le code d'erreur du navigateur) à la place du bouton de lecture
    let tries = 0;
    v.addEventListener("error", () => {
      if (!box || box.querySelector("video") !== v) return;
      if (tries++ < 1) { setTimeout(() => { if (!box) return; v.src = src + (src.includes("?") ? "&" : "?") + "r=" + Date.now(); v.load(); if (started) v.play().catch(() => {}); }, 1500); return; }
      const code = v.error ? v.error.code : 0;
      box.querySelector("[data-start]").classList.add("off"); box.querySelector("[data-end]").classList.add("off");
      box.querySelector("[data-errt]").textContent = (code === 3 || code === 4 ? "Ton navigateur n'arrive pas à la lire. Vérifie ta connexion ou essaie avec Google Chrome." : "Vérifie ta connexion.")
        + (opts.replay ? "" : " Elle te sera reproposée plus tard.") + (code ? ` (code ${code})` : "");
      box.querySelector("[data-err]").classList.remove("off");
      if (!opts.replay) errSet(src, true);
    });
    box.querySelector("[data-again]").onclick = () => { v.currentTime = 0; start(); };
    box.querySelectorAll("[data-go], [data-close]").forEach(b => b.onclick = close);
    // chatter : il peut passer la vidéo (elle compte comme vue) ; un élève doit la regarder en entier
    const sk = box.querySelector("[data-skip]"); if (sk) sk.onclick = () => { api(seen, { body: {} }).catch(() => {}); close(); };
    document.addEventListener("keydown", key);
  }
  function key(e) { if (!box) return; const v = box.querySelector("video"); if (e.key === " " && !box.querySelector("[data-start]").classList.contains("off")) return;
    if (e.key === " ") { e.preventDefault(); v.paused ? v.play() : v.pause(); } }
  function close() { if (!box) return; const b = box; b.querySelector("video").pause(); b.classList.remove("on"); setTimeout(() => b.remove(), 500); box = null; document.body.style.overflow = ""; document.removeEventListener("keydown", key); }
  // manager ou fondateur : la vidéo « côté manager », une seule fois, à la première connexion
  const mgr = me => errRecent("/video/manager.mp4") ? null : fetch("/video/manager.mp4", { method: "HEAD" }).then(r => { if (r.ok) show(me, { src: "/video/manager.mp4", seen: "/api/me/mgr-intro-seen", eb: "CÔTÉ MANAGER",
    title: "Tout piloter <em>de A à Z.</em>", sub: "Moins de trois minutes pour voir comment gérer l'équipe, du recrutement jusqu'à la paie.", endSub: "Tout est là. À toi de piloter." }); }).catch(() => {});
  return { show, check: me => { if (!INTRO_ON || !me) return; if ((me.role === "trainee" || me.role === "chatter") && !me.introSeen && me.stage !== "formation") { if (!errRecent(me.role === "trainee" ? PSRC : SRC)) show(me, me.role === "chatter" ? { skip: true } : {}); }
    else if (me.role === "admin" && ["founder", "manager"].includes(me.rk) && !me.mgrIntroSeen) mgr(me); } };
})();

// Compte à rebours de l'élève : 24 h après sa première connexion pour remplir tous ses critères
const DEADLINE = window.DEADLINE = (() => {
  let el, end = 0, t, poll;
  const p2 = n => String(n).padStart(2, "0");
  function paint() {
    if (!el) return; const left = Math.max(0, end - Date.now()), h = Math.floor(left / 3600e3), m = Math.floor(left / 6e4) % 60, sec = Math.floor(left / 1e3) % 60;
    el.querySelector("[data-clk]").innerHTML = `${p2(h)}<i>:</i>${p2(m)}<i>:</i>${p2(sec)}`;
    el.classList.toggle("warn", left < 6 * 3600e3); el.classList.toggle("crit", left < 2 * 3600e3);
    el.querySelector(".dlb-fill").style.width = Math.max(0, Math.min(100, left / (24 * 3600e3) * 100)) + "%";
    if (left <= 0) { clearInterval(t); setTimeout(() => location.reload(), 2500); }
  }
  function set(d) {
    if (d && d.state === "rejected") return location.reload();
    if (!d || d.state !== "running") { if (el) { el.classList.add("gone"); setTimeout(() => el && el.remove(), 400); el = null; } clearInterval(t); clearInterval(poll); return; }
    end = d.end;
    if (!el) {
      const main = document.querySelector(".main-area"); if (!main) return;
      el = document.createElement("div"); el.className = "dlb"; el.setAttribute("role", "timer");
      el.innerHTML = `<span class="dlb-ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2h12M6 22h12M7 2c0 5 10 6 10 10S7 17 7 22M17 2c0 5-10 6-10 10s10 5 10 10"/></svg></span>
        <div class="dlb-tx"><b>Temps restant pour réussir ta sélection</b><small>Si tous tes critères ne sont pas verts à la fin du compte à rebours, ton compte sera désactivé et ta candidature refusée.</small></div>
        <span class="dlb-clk" data-clk></span><span class="dlb-bar"><span class="dlb-fill"></span></span>`;
      main.prepend(el);
      t = setInterval(paint, 1000);
      poll = setInterval(() => api("/api/me").then(m => set(m.deadline)).catch(() => {}), 60e3);
    }
    paint();
  }
  return { mount: set, set };
})();

// fête (anniversaire, ancienneté) : pluie de confettis + carte au centre, se ferme d'un clic
function celebrateFx(c) {
  const red = matchMedia("(prefers-reduced-motion: reduce)").matches, ic = c.type === "bday" ? ["🎂", "🎉", "🎈", "✨", "🥳"] : ["⭐", "🎉", "✨", "🏆", "💫"];
  const ov = document.createElement("div"); ov.className = "cel-ov";
  ov.innerHTML = `<style>.cel-ov{position:fixed;inset:0;z-index:2147482500;display:grid;place-items:center;background:rgba(0,0,0,.55);-webkit-backdrop-filter:blur(5px);backdrop-filter:blur(5px);opacity:0;transition:opacity .4s;overflow:hidden;cursor:pointer}
    .cel-ov.on{opacity:1}.cel-ov i{position:absolute;top:-60px;font-style:normal;animation:celF linear forwards;pointer-events:none}
    @keyframes celF{to{transform:translate(var(--dx),115vh) rotate(var(--r))}}
    .cel-bx{position:relative;text-align:center;padding:30px 34px 26px;border-radius:26px;background:radial-gradient(120% 120% at 50% 0,rgba(255,210,63,.18),#121212 65%);border:1px solid rgba(255,210,63,.35);box-shadow:0 40px 90px -20px #000;max-width:min(420px,calc(100vw - 32px));transform:scale(.85);transition:transform .5s cubic-bezier(.2,.9,.3,1.3)}
    .cel-ov.on .cel-bx{transform:none}.cel-bx .e{font-size:54px;line-height:1;animation:celB 1.6s ease-in-out infinite}
    @keyframes celB{50%{transform:translateY(-6px) rotate(-6deg)}}
    .cel-bx b{display:block;margin-top:14px;font:900 24px/1.2 Inter,system-ui,sans-serif;letter-spacing:-.02em;color:#fff}
    .cel-bx p{margin:8px 0 18px;color:#c9c9c9;font:500 14.5px/1.45 Inter,system-ui,sans-serif}
    .cel-bx button{height:40px;padding:0 18px;border-radius:12px;border:0;background:linear-gradient(120deg,#ffd23f,#ff9a3d);color:#1b1306;font:800 13.5px Inter,system-ui,sans-serif;cursor:pointer}</style>
    <div class="cel-bx" role="dialog" aria-label="${esc(c.title)}"><div class="e">${ic[0]}</div><b>${esc(c.title)}</b><p>${esc(c.sub)}</p><button type="button">Merci ✨</button></div>`;
  if (!red) for (let i = 0; i < 70; i++) { const p = document.createElement("i"); p.textContent = ic[i % ic.length];
    p.style.cssText = `left:${Math.random() * 100}%;font-size:${16 + Math.random() * 20}px;animation-duration:${3 + Math.random() * 3}s;animation-delay:${Math.random() * 1.8}s;--dx:${(Math.random() - .5) * 160}px;--r:${(Math.random() - .5) * 720}deg`; ov.appendChild(p); }
  document.body.appendChild(ov); requestAnimationFrame(() => ov.classList.add("on"));
  const close = () => { ov.classList.remove("on"); setTimeout(() => ov.remove(), 400); }; ov.onclick = close; setTimeout(close, 9000);
}
