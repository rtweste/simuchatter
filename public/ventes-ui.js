// Accueil du fondateur : détail des ventes (maquette « Refonte CRM ») — le fil de la journée, d'où vient l'argent (cartes),
// la liste des ventes (lignes avec la bande de type) et la comète qui arrive à chaque nouvelle vente
window.VENTES = (() => {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const eur = x => (Math.round((x || 0) * 100) / 100).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
  const pc = x => (Math.round(x * 1000) / 10).toLocaleString("fr-FR") + " %";
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const CAT = { chat: ["Média privé", "#f5f5f5"], coll: ["Collections", "#c4c4c4"], abo: ["Abonnements", "#8f8f8f"], live: ["Lives", "#5c5c5c"], push: ["Push", "#3a3a3a"] };
  const ICON = { chat: '<path d="M4 5h16v11H9l-5 4Z"/>', coll: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    abo: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z"/>', live: '<circle cx="12" cy="12" r="2.5"/><path d="M7 7a7 7 0 0 0 0 10M17 7a7 7 0 0 1 0 10"/>', push: '<path d="M4 12 20 5l-5 15-3-6Z"/>', autre: '<circle cx="12" cy="12" r="8"/>' };
  const svg = (k, s = 15) => `<svg aria-hidden="true" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON[k] || ICON.autre}</svg>`;
  // minutes depuis 1 h du matin (heure de Paris) : place d'une vente dans la journée
  const fmtHM = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hour12: false });
  const fmtDay = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", weekday: "long", day: "numeric", month: "long" });
  const dayMin = ms => { const [h, m] = fmtHM.format(new Date(ms)).split(":").map(Number); return ((h + 23) % 24) * 60 + m; };
  const STYLE = `
.vt{margin-top:34px}
.vt-hd{display:flex;align-items:flex-end;justify-content:space-between;gap:16px 24px;flex-wrap:wrap}
.vt-hd h2{margin:0;font:500 11px 'JetBrains Mono',monospace;letter-spacing:.2em;text-transform:uppercase;color:#8f8f8f}
.vt-tot{margin-top:10px;display:flex;align-items:baseline;gap:12px;flex-wrap:wrap}.vt-tot b{font:900 34px Inter;letter-spacing:-.04em;font-variant-numeric:tabular-nums}.vt-tot span{color:#8f8f8f;font-size:14px}
.vt-tools{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.vt-q{display:flex;align-items:center;gap:10px;height:44px;padding:0 14px;border-radius:13px;background:#0f0f0f;border:1px solid #222;min-width:220px;color:#8f8f8f;transition:border-color .25s}.vt-q:focus-within{border-color:#8f8f8f}
.vt-q input{flex:1;min-width:0;background:none;border:0;outline:none;color:#f5f5f5;font:500 14px Inter}
.vt-ms{display:flex;gap:6px;flex-wrap:wrap}
.vt-m{display:inline-flex;align-items:center;gap:8px;height:40px;padding:0 13px 0 4px;border-radius:99px;border:1px solid #262626;background:rgba(255,255,255,.03);color:#f5f5f5;font:800 12.5px Inter;letter-spacing:.04em;cursor:pointer;transition:all .3s}
.vt-m i{width:30px;height:30px;border-radius:50%;display:grid;place-items:center;background:#1c1c1c;font-style:normal;font-size:11.5px}
.vt-m:hover{border-color:#555}.vt-m.on{background:linear-gradient(135deg,#fff,#d9d9d9);color:#0a0a0a;border-color:#f5f5f5}.vt-m.on i{background:#0a0a0a;color:#f5f5f5}
.vt-fil{margin-top:18px;padding:22px 24px 16px}
.vt-fil .tp{display:flex;justify-content:space-between;align-items:baseline;gap:10px}.vt-info{font:500 11px 'JetBrains Mono',monospace;color:#8f8f8f}
.vt-box{position:relative;height:172px;margin-top:14px}.vt-box svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.vt-dot{position:absolute;bottom:0;width:12px;margin-left:-6px;display:flex;flex-direction:column;align-items:center;border:0;background:none;padding:0;cursor:pointer;animation:vtDot .9s cubic-bezier(.16,1,.3,1) both}
.vt-dot b{flex:none;border-radius:50%;transition:transform .3s cubic-bezier(.16,1,.3,1),box-shadow .3s}.vt-dot i{flex:1;width:1px;opacity:.5}
.vt-dot:hover b,.vt-dot.hi b{transform:scale(1.4);box-shadow:0 0 0 6px rgba(255,255,255,.16),0 0 22px rgba(255,255,255,.7)!important}
@keyframes vtDot{from{opacity:0;transform:translateY(30px)}}
.vt-ax{margin-top:10px;display:flex;justify-content:space-between;font:500 10.5px 'JetBrains Mono',monospace;color:#6f6f6f}
.vt-line{stroke-dasharray:1600;stroke-dashoffset:1600;animation:vtDash 2s cubic-bezier(.3,.6,.2,1) .2s forwards}@keyframes vtDash{to{stroke-dashoffset:0}}
.vt-cards{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:14px;margin-top:18px}
.vt-c{text-align:left;padding:18px 18px 16px;border-radius:22px;cursor:pointer;color:#f5f5f5;font:inherit;background:linear-gradient(180deg,rgba(255,255,255,.05),rgba(255,255,255,.012));border:1px solid rgba(255,255,255,.085);transition:transform .5s cubic-bezier(.16,1,.3,1),background .35s,border-color .3s,color .3s;animation:vtIn .9s cubic-bezier(.16,1,.3,1) both}
.vt-c:hover{transform:translateY(-4px);border-color:rgba(255,255,255,.22)}
.vt-c.on{background:linear-gradient(135deg,#fff,#d4d4d4);color:#0a0a0a;border-color:#fff}
.vt-c .t{display:flex;justify-content:space-between;align-items:center;gap:6px}.vt-c .t span:first-child{font:500 10px 'JetBrains Mono',monospace;letter-spacing:.16em;text-transform:uppercase;opacity:.7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.vt-c .tr{font:500 11px 'JetBrains Mono',monospace;white-space:nowrap}.vt-c .tr.dn{color:#ff6b6b}.vt-c.on .tr.dn{color:#c62828}
.vt-c b{display:block;margin-top:16px;font:900 25px Inter;letter-spacing:-.03em;white-space:nowrap;font-variant-numeric:tabular-nums}
.vt-c svg{display:block;width:100%;height:40px;margin-top:12px;overflow:visible}
.vt-c .br{display:block;margin-top:12px;height:4px;border-radius:4px;background:rgba(255,255,255,.07);overflow:hidden}.vt-c.on .br{background:rgba(0,0,0,.12)}
.vt-c .br i{display:block;height:100%;width:0;background:currentColor;transition:width 1.1s cubic-bezier(.16,1,.3,1)}
.vt-c small{display:block;margin-top:8px;font-size:12px;opacity:.65}
.vt-list{margin-top:18px;display:flex;flex-direction:column;gap:6px}
.vt-day{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:2px 12px;padding:14px 6px 6px}.vt-day span{white-space:nowrap}.vt-day b{font-size:14px;font-weight:800}.vt-day span{font:500 11.5px 'JetBrains Mono',monospace;color:#8f8f8f}
.vt-r{position:relative;overflow:hidden;display:grid;grid-template-columns:44px 64px 160px minmax(0,1fr) auto 130px;gap:16px;align-items:center;min-height:62px;padding:0 20px 0 26px;border-radius:16px;color:#f5f5f5;text-decoration:none;background:linear-gradient(180deg,rgba(255,255,255,.045),rgba(255,255,255,.01));border:1px solid rgba(255,255,255,.075);transition:transform .45s cubic-bezier(.16,1,.3,1),border-color .3s,background .3s;animation:vtIn .7s cubic-bezier(.16,1,.3,1) both}
.vt-r:hover{transform:translateX(3px);border-color:rgba(255,255,255,.2)}
.vt-r .st{position:absolute;left:0;top:0;bottom:0;width:4px;transition:width .45s cubic-bezier(.16,1,.3,1)}.vt-r:hover .st{width:8px}
.vt-r .ic{width:36px;height:36px;border-radius:11px;display:grid;place-items:center}
.vt-r .hm{font:500 13px 'JetBrains Mono',monospace;color:#a8a8a8}
.vt-r .md b{display:block;font-size:13.5px;letter-spacing:.04em}.vt-r .md span{font-size:12px;color:#8f8f8f}
.vt-r .fn{display:flex;align-items:center;gap:10px;min-width:0}.vt-r .fn span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14.5px}.vt-r .fn span+span{font:500 10.5px 'JetBrains Mono',monospace;color:#6f6f6f;white-space:nowrap}
.vt-r .go{opacity:0;transform:translateX(-6px);transition:all .3s;height:30px;padding:0 12px;border-radius:10px;border:1px solid #2a2a2a;display:inline-flex;align-items:center;font-size:12px;font-weight:700;white-space:nowrap}.vt-r:hover .go{opacity:1;transform:none}
.vt-r .nt{text-align:right}.vt-r .nt b{font:900 17px Inter;letter-spacing:-.02em;font-variant-numeric:tabular-nums}.vt-r .nt small{display:block;font-size:11px;font-weight:700;color:#ff6b6b}
.vt-r.rf .nt b{color:#6f6f6f;text-decoration:line-through}
.vt-r.fresh{border-color:rgba(255,255,255,.35);background:linear-gradient(180deg,rgba(255,255,255,.09),rgba(255,255,255,.03))}
.vt-r.fresh::after{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;background:linear-gradient(100deg,transparent 30%,rgba(255,255,255,.16) 50%,transparent 70%);background-size:260% 100%;animation:vtSw 1.5s cubic-bezier(.3,.6,.2,1) .2s both}
@keyframes vtSw{from{background-position:130% 0}to{background-position:-30% 0}}
@keyframes vtIn{from{opacity:0;transform:translateY(10px)}}
.vt-more{align-self:center;margin-top:10px;height:44px;padding:0 22px;border-radius:13px;border:1px solid #262626;background:transparent;color:#f5f5f5;font:700 13.5px Inter;cursor:pointer}.vt-more:hover{border-color:#555}
.vt-empty{padding:30px 6px;color:#8f8f8f;font-size:14px}
@media(max-width:1250px){.vt-cards{grid-template-columns:repeat(3,minmax(0,1fr))}.vt-r{grid-template-columns:44px 56px 130px minmax(0,1fr) 120px}.vt-r .go{display:none}}
@media(max-width:760px){.vt-cards{grid-template-columns:repeat(2,minmax(0,1fr))}.vt-r{grid-template-columns:36px minmax(0,1fr) auto;padding-left:20px}.vt-r .hm,.vt-r .md{display:none}.vt-r .ic{width:30px;height:30px}}
/* le cheval : médaillon qui apparaît quand la journée dépasse 250 € net */
.vh{position:fixed;right:40px;bottom:92px;width:150px;z-index:60;pointer-events:none;animation:vhIn 1.1s cubic-bezier(.2,1.2,.3,1) both}
@keyframes vhIn{0%{opacity:0;transform:translateY(40px) scale(.6);filter:blur(8px)}100%{opacity:1;transform:none;filter:none}}
.vh .hb{position:relative;aspect-ratio:1;perspective:700px;animation:vhFloat 5s ease-in-out infinite}
@keyframes vhFloat{50%{transform:translateY(-7px)}}
.vh .md{position:absolute;inset:0;border-radius:50%;overflow:hidden;background:#0a0a0a;border:1px solid rgba(255,255,255,.55);box-shadow:0 30px 60px rgba(0,0,0,.65),inset 0 0 0 6px rgba(255,255,255,.05),inset 0 1px 0 rgba(255,255,255,.5)}
.vh .md img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.vh .md::after{content:"";position:absolute;inset:0;border-radius:50%;background:radial-gradient(120% 80% at 30% 0%,rgba(255,255,255,.22),transparent 45%),radial-gradient(110% 55% at 50% 112%,rgba(10,10,10,.95) 35%,transparent 75%)}
.vh .sh{position:absolute;top:-20%;bottom:-20%;left:-60%;width:40%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.35),transparent);transform:skewX(-18deg);animation:vhSh 4.2s cubic-bezier(.6,0,.2,1) infinite;z-index:1}
@keyframes vhSh{0%,55%{left:-60%}85%,100%{left:130%}}
.vh .r1{position:absolute;inset:-9px;border-radius:50%;border:1px solid rgba(255,255,255,.22);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}
.vh .r2{position:absolute;inset:-24px;width:calc(100% + 48px);height:calc(100% + 48px);animation:vhSpin 22s linear infinite,vhRing .9s cubic-bezier(.2,1.3,.4,1) both;filter:drop-shadow(0 0 6px rgba(255,255,255,.6))}
@keyframes vhSpin{to{transform:rotate(360deg)}}@keyframes vhRing{from{opacity:0;scale:.7}}
.vh .gl{position:absolute;inset:-45%;border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,.4),transparent 60%);opacity:0;transition:opacity .8s}
.vh.rec .gl{opacity:1;animation:vhGl 1.8s ease-in-out infinite}@keyframes vhGl{50%{transform:scale(1.1);opacity:.7}}
.vh .cr{position:absolute;left:50%;top:-60px;width:64px;margin-left:-32px;filter:drop-shadow(0 0 10px rgba(255,255,255,.55));animation:vhCrIn 1s cubic-bezier(.2,1.5,.4,1) both,vhCr 3s 1s ease-in-out infinite}
@keyframes vhCrIn{from{opacity:0;transform:translateY(-60px) rotate(-25deg) scale(1.6)}}@keyframes vhCr{50%{transform:translateY(-4px) rotate(-3deg)}}
.vh .bb{position:absolute;right:108%;top:4%;width:max-content;max-width:260px;padding:11px 15px;border-radius:18px 18px 4px 18px;background:rgba(245,245,245,.96);color:#0a0a0a;box-shadow:0 20px 40px rgba(0,0,0,.5);transform-origin:100% 100%}
.vh .bb b{display:block;font:800 15px/1.25 Inter,sans-serif;letter-spacing:-.01em}.vh .bb span{display:block;margin-top:4px;font:600 11.5px Inter,sans-serif;color:#5a5a5a}
.vh .bb.pa{animation:vhBa .6s cubic-bezier(.34,1.56,.64,1) both}.vh .bb.pb{animation:vhBb .6s cubic-bezier(.34,1.56,.64,1) both}
@keyframes vhBa{from{opacity:0;transform:translateX(10px) scale(.6)}}@keyframes vhBb{from{opacity:0;transform:translateX(10px) scale(.6)}}
.vh .ti{position:absolute;left:50%;bottom:-42px;transform:translateX(-50%);white-space:nowrap;padding:6px 12px;border-radius:99px;background:rgba(10,10,10,.7);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,.35);color:#f5f5f5;font:500 10.5px 'JetBrains Mono',monospace;letter-spacing:.18em}
.vh .cf{position:absolute;left:-160px;right:-40px;top:-260px;height:560px;overflow:hidden}
.vh .cf i{position:absolute;top:-20px;border-radius:2px;animation:vhCf linear infinite}@keyframes vhCf{to{transform:translateY(600px) rotate(720deg)}}
.vh.rec .md{border-color:#fff;animation:vhRec 1.6s ease-in-out infinite}
@keyframes vhRec{0%,100%{box-shadow:0 0 0 1px #fff,0 0 30px rgba(255,255,255,.7),0 0 80px rgba(255,255,255,.35),0 30px 60px rgba(0,0,0,.6)}50%{box-shadow:0 0 0 1px #fff,0 0 46px rgba(255,255,255,.9),0 0 120px rgba(255,255,255,.45),0 30px 60px rgba(0,0,0,.6)}}
.vh-band{position:fixed;left:50%;top:26px;transform:translateX(-50%);z-index:61;display:flex;align-items:center;gap:14px;padding:12px 20px;border-radius:16px;background:linear-gradient(135deg,#fff,#d4d4d4);color:#0a0a0a;box-shadow:0 20px 60px rgba(255,255,255,.25);pointer-events:none;animation:vhBand 8s cubic-bezier(.2,1.4,.4,1) both}
.vh-band span{font:500 11px 'JetBrains Mono',monospace;letter-spacing:.3em}.vh-band b{font:900 18px Inter,sans-serif}
@keyframes vhBand{0%{opacity:0;transform:translateX(-50%) translateY(-40px) scale(.8)}8%,88%{opacity:1;transform:translateX(-50%)}100%{opacity:0;transform:translateX(-50%) translateY(-20px)}}
/* le dormeur : à partir de 500 € net dans la journée, il flotte à travers l'écran et rebondit sur les bords */
.vh.out{animation:vhOut .75s cubic-bezier(.6,0,.9,.4) forwards}@keyframes vhOut{0%{transform:none;opacity:1}30%{transform:translateX(-14px) rotate(-6deg)}100%{transform:translateX(150%) rotate(24deg);opacity:0}}
.vd{position:fixed;left:0;top:0;width:var(--vdw,220px);aspect-ratio:560/573;z-index:62;pointer-events:none;will-change:transform;transform:translate3d(-400px,200px,0)}
.vd .ro{position:absolute;inset:0;transform-origin:52% 50%;will-change:transform}.vd .sq{position:absolute;inset:0}
.vd img{position:absolute;inset:0;width:100%;height:100%;display:block;filter:drop-shadow(0 22px 30px rgba(0,0,0,.6))}
.vd .zz{position:absolute;left:30%;top:44%;font:900 19px Inter,sans-serif;color:#f5f5f5;opacity:0;text-shadow:0 0 14px rgba(255,255,255,.7);animation:vdZ 4.2s ease-in infinite}
.vd .z2{animation-delay:1.4s;font-size:15px}.vd .z3{animation-delay:2.8s;font-size:12px}
@keyframes vdZ{0%{opacity:0;transform:translate(0,0) rotate(-8deg) scale(.5)}15%{opacity:.95}100%{opacity:0;transform:translate(-34px,-110px) rotate(18deg) scale(1.7)}}
.vd .cr{position:absolute;left:-7%;top:52%;width:29%;transform:rotate(-104deg);filter:drop-shadow(0 0 10px rgba(255,255,255,.7));animation:vdCr 1.1s cubic-bezier(.2,1.5,.4,1) both}
@keyframes vdCr{0%{opacity:0;transform:translate(-30px,-200px) rotate(30deg) scale(1.6)}60%{opacity:1;transform:translate(3px,5px) rotate(-116deg)}100%{transform:rotate(-104deg)}}
.vd .pl{position:absolute;left:56%;top:44%;transform:translate(-50%,-50%);padding:6px 12px;border-radius:99px;background:linear-gradient(135deg,#fff,#d4d4d4);color:#0a0a0a;font:900 15px Inter,sans-serif;letter-spacing:-.02em;white-space:nowrap;opacity:0;box-shadow:0 14px 34px rgba(0,0,0,.6);z-index:3}
.vd .pl.ja{animation:vdPa 2.2s cubic-bezier(.2,1.3,.3,1) both}.vd .pl.jb{animation:vdPb 2.2s cubic-bezier(.2,1.3,.3,1) both}
@keyframes vdPa{0%{opacity:0;transform:translate(-50%,-50%) scale(.3)}12%{opacity:1;transform:translate(-50%,-150%) scale(1.15)}70%{opacity:1;transform:translate(-50%,-300%) scale(1)}100%{opacity:0;transform:translate(-50%,-380%) scale(.9)}}
@keyframes vdPb{0%{opacity:0;transform:translate(-50%,-50%) scale(.3)}12%{opacity:1;transform:translate(-50%,-150%) scale(1.15)}70%{opacity:1;transform:translate(-50%,-300%) scale(1)}100%{opacity:0;transform:translate(-50%,-380%) scale(.9)}}
.vd .bu{position:absolute;left:50%;top:-30px;transform:translateX(-50%);width:max-content;max-width:230px;padding:9px 13px;border-radius:15px;background:rgba(245,245,245,.96);color:#0a0a0a;box-shadow:0 18px 36px rgba(0,0,0,.5);z-index:2}
.vd .bu b{display:block;font:800 13px/1.25 Inter,sans-serif;letter-spacing:-.01em}.vd .bu span{display:block;margin-top:2px;font:600 11px Inter,sans-serif;color:#5a5a5a}
.vd .bu.pa{animation:vdBa .55s cubic-bezier(.34,1.56,.64,1) both}.vd .bu.pb{animation:vdBb .55s cubic-bezier(.34,1.56,.64,1) both}
@keyframes vdBa{from{opacity:0;transform:translateX(-50%) translateY(8px) scale(.6)}}@keyframes vdBb{from{opacity:0;transform:translateX(-50%) translateY(8px) scale(.6)}}
.vd .ct{position:absolute;left:50%;bottom:-12px;transform:translateX(-50%);white-space:nowrap;padding:5px 11px;border-radius:99px;background:rgba(10,10,10,.75);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,.3);color:#f5f5f5;font:500 10px 'JetBrains Mono',monospace;letter-spacing:.14em;text-transform:uppercase}
.vd-ban{position:fixed;left:50%;top:36%;z-index:9001;transform:translate(-50%,-50%);text-align:center;pointer-events:none;animation:vdBan 3.4s cubic-bezier(.2,1.3,.3,1) both}
.vd-ban b{display:block;font:900 clamp(44px,7vw,86px)/.95 Inter,sans-serif;letter-spacing:-.05em;color:#fff;text-shadow:0 0 60px rgba(255,255,255,.55)}
.vd-ban span{display:inline-block;margin-top:16px;padding:9px 16px;border-radius:99px;background:#f5f5f5;color:#0a0a0a;font:800 14px Inter,sans-serif}
@keyframes vdBan{0%{opacity:0;transform:translate(-50%,-50%) scale(.2) rotate(-12deg)}10%{opacity:1;transform:translate(-50%,-50%) scale(1.12) rotate(3deg)}18%{transform:translate(-50%,-50%) scale(1) rotate(0)}82%{opacity:1;transform:translate(-50%,-50%) scale(1)}100%{opacity:0;transform:translate(-50%,-60%) scale(.96)}}
@media (prefers-reduced-motion:reduce){.vd .zz,.vh.out{animation:none!important}}
@media(max-width:760px){.vh{width:70px;right:14px;bottom:104px}.vh .bb,.vh .ti,.vh .cf{display:none!important}.vh .r1{inset:-5px}.vh .r2{inset:-12px;width:calc(100% + 24px);height:calc(100% + 24px)}.vh .cr{top:-34px;width:40px;margin-left:-20px}}
@media(prefers-reduced-motion:reduce){.vh,.vh .hb,.vh .sh,.vh .r2,.vh .cr,.vh .bb,.vh-band,.vh.rec .md,.vh.rec .gl{animation:none!important}.vh .cf{display:none}}
@media(prefers-reduced-motion:reduce){.vt-dot,.vt-c,.vt-r,.vt-line,.vt-r.fresh::after{animation:none!important}.vt-line{stroke-dashoffset:0}}`;
  let OFF = false; try { OFF = localStorage.getItem("stelAnimOff") === "1"; } catch (e) {}   // animations masquées (réglage gardé sur ce navigateur)
  let JOUR = null, SEQ = 0, host = null, V = null, PER = "jour", CAT0 = "", MOD = null, Q = "", LIMIT = 60, SEEN = null, FRESH = new Set(), HI = null, models = [], qT = 0;
  const q = s => host.querySelector(s);
  async function load(per, jour) {
    if (per) PER = per; if (jour !== undefined && jour !== JOUR) { JOUR = jour; SEEN = null; LIMIT = 60; } if (!host) return; const n0 = ++SEQ;
    let d; try { d = await api(`/api/admin/ventes?per=${PER}${JOUR ? "&jour=" + JOUR : ""}${MOD ? "&model=" + MOD : ""}${Q ? "&q=" + encodeURIComponent(Q) : ""}`); } catch (e) { q(".vt-tot span").textContent = "Les ventes ne se chargent pas : " + (e.message || "erreur"); return; }
    if (n0 !== SEQ) return;
    // nouvelles ventes depuis le dernier passage : la comète part pour chacune
    const ids = new Set((d.fil || []).map(x => x.id)); let news = [];
    if (SEEN) news = (d.fil || []).filter(x => !SEEN.has(x.id) && Date.now() - x.at < 15 * 60e3).sort((a, b) => a.at - b.at);
    SEEN = SEEN ? new Set([...SEEN, ...ids]) : ids; news.forEach(n => FRESH.add(n.id)); V = d; paint(); horse(d.cheval);
    news.slice(-4).forEach((n, i) => setTimeout(() => comet(n), 400 + i * 1900));
  }
  function paint() {
    const d = V, C = d.cats, tot = Object.values(C).reduce((t, c) => t + c.v, 0) || 1;
    q(".vt-tot").innerHTML = `<b>+ ${eur(d.total)}</b><span>${d.count} vente${d.count > 1 ? "s" : ""}${d.refunds ? ` · ${d.refunds} remboursée${d.refunds > 1 ? "s" : ""}` : ""} · ${JOUR ? "ce jour-là" : PER === "jour" ? "depuis 1 h du matin" : PER === "quinzaine" ? "sur la quinzaine" : "sur le mois"}</span>`;
    q(".vt-ms").innerHTML = [[null, "Toutes"], ...models.map(m => [m.id, m.name])].map(([id, n]) => `<button class="vt-m ${MOD === id ? "on" : ""}" data-m="${id == null ? "" : id}" aria-pressed="${MOD === id}"><i>${id == null ? "∗" : esc(n[0])}</i>${esc(n)}</button>`).join("");
    host.querySelectorAll(".vt-m").forEach(b => b.onclick = () => { MOD = b.dataset.m ? +b.dataset.m : null; SEEN = null; load(); });
    // le fil de la journée
    const F = [...(d.fil || [])].sort((a, b) => a.at - b.at), ft = F.reduce((t, x) => t + x.net, 0) || 1, mx = Math.max(1, ...F.map(x => x.net)), nowX = JOUR ? 100 : dayMin(Date.now()) / 1440 * 100;
    let cum = 0, line = "M0 100"; F.forEach(x => { line += " H" + (dayMin(x.at) / 1440 * 100).toFixed(2); cum += x.net; line += " V" + (100 - cum / ft * 82).toFixed(2); }); line += " H" + nowX.toFixed(2);
    q(".vt-box").innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="vtCum" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
      <path d="M0 25H100M0 50H100M0 75H100" stroke="#232323" stroke-width="1" stroke-dasharray="3 5" vector-effect="non-scaling-stroke" fill="none"/>${F.length ? `<path d="${line} V100 Z" fill="url(#vtCum)"/><path class="vt-line" d="${line}" fill="none" stroke="#f5f5f5" stroke-width="2" vector-effect="non-scaling-stroke" style="filter:drop-shadow(0 0 6px rgba(255,255,255,.45))"/>` : ""}</svg>
      ${F.map((x, i) => { const s = 8 + x.net / mx * 10, c = (CAT[x.cat] || CAT.push)[1]; return `<button class="vt-dot ${HI === x.id ? "hi" : ""}" data-id="${x.id}" aria-label="${fmtHM.format(new Date(x.at))}, ${esc(x.model)}, ${esc(x.fan)}, ${eur(x.net)}" style="left:${(dayMin(x.at) / 1440 * 100).toFixed(2)}%;height:${(24 + x.net / mx * 62).toFixed(1)}%;animation-delay:${(.3 + i * .05).toFixed(2)}s"><b style="width:${s.toFixed(1)}px;height:${s.toFixed(1)}px;background:${c};box-shadow:0 0 12px rgba(255,255,255,.35)"></b><i style="background:linear-gradient(${c},transparent)"></i></button>`; }).join("")}
      ${F.length ? "" : `<div class="vt-empty" style="position:absolute;inset:0;display:grid;place-items:center">${JOUR ? "Aucune vente ce jour-là." : "Pas encore de vente depuis 1 h du matin."}</div>`}`;
    const info = q(".vt-info"); info.textContent = F.length ? "Survole un point" : "";
    host.querySelectorAll(".vt-dot").forEach(b => { const x = F.find(y => y.id === b.dataset.id); b.onmouseenter = b.onfocus = () => { info.textContent = `${fmtHM.format(new Date(x.at))} · ${x.model} · ${x.fan} · ${eur(x.net)}`; }; });
    // d'où vient l'argent : une carte par type
    const sp = v => { const n = v.length; if (n < 2) return ""; const m = Math.max(...v, 1), X = i => i / (n - 1) * 100, Y = y => 32 - y / m * 28; let p = "M0 " + Y(v[0]).toFixed(1);
      for (let i = 1; i < n; i++) { const xm = (X(i - 1) + X(i)) / 2; p += ` C${xm.toFixed(1)} ${Y(v[i - 1]).toFixed(1)} ${xm.toFixed(1)} ${Y(v[i]).toFixed(1)} ${X(i).toFixed(1)} ${Y(v[i]).toFixed(1)}`; } return p; };
    q(".vt-cards").innerHTML = Object.keys(CAT).map((k, i) => { const c = C[k], on = CAT0 === k, tr = c.prev > 0 ? (c.v - c.prev) / c.prev : null, l = sp(c.spark);
      return `<button class="vt-c ${on ? "on" : ""}" data-c="${k}" aria-pressed="${on}" style="animation-delay:${(i * .06).toFixed(2)}s"><span class="t"><span>${CAT[k][0]}</span><span class="tr ${tr != null && tr < 0 ? "dn" : ""}">${tr == null ? "" : (tr >= 0 ? "▲ " : "▼ ") + pc(Math.abs(tr))}</span></span>
        <b>${eur(c.v)}</b>${l ? `<svg viewBox="0 0 100 34" preserveAspectRatio="none" aria-hidden="true"><path d="${l} L100 34 L0 34 Z" fill="${on ? "rgba(0,0,0,.08)" : "rgba(255,255,255,.06)"}"/><path d="${l}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>` : ""}
        <span class="br"><i data-w="${(c.v / tot * 100).toFixed(1)}%"></i></span><small>${pc(c.v / tot)} du net${tr == null ? "" : " · comparé à la période d'avant"}</small></button>`; }).join("");
    host.querySelectorAll(".vt-c").forEach(b => b.onclick = () => { CAT0 = CAT0 === b.dataset.c ? "" : b.dataset.c; LIMIT = 60; paint(); });
    requestAnimationFrame(() => requestAnimationFrame(() => host.querySelectorAll(".vt-c .br i").forEach(i => i.style.width = i.dataset.w)));
    // la liste, rangée par jour
    const items = d.items.filter(x => !CAT0 || x.cat === CAT0), shown = items.slice(0, LIMIT), G = [];
    shown.forEach(x => { const k = fmtDay.format(new Date(x.at - 3600e3)); let g = G[G.length - 1]; if (!g || g.k !== k) G.push(g = { k, L: [] }); g.L.push(x); });
    const today = fmtDay.format(new Date(Date.now() - 3600e3)), yest = fmtDay.format(new Date(Date.now() - 3600e3 - 864e5)), cap = s => s[0].toUpperCase() + s.slice(1);
    let k = 0;
    q(".vt-list").innerHTML = G.length ? G.map(g => { const sum = g.L.filter(x => !x.refund).reduce((t, x) => t + x.net, 0);
      return `<div class="vt-day"><b>${g.k === today ? "Aujourd'hui · " + g.k : g.k === yest ? "Hier · " + g.k : cap(g.k)}</b><span>${g.L.length} vente${g.L.length > 1 ? "s" : ""} · ${eur(sum)}</span></div>` +
        g.L.map(x => { const c = CAT[x.cat] || ["Autre", "#3a3a3a"], light = ["chat", "coll"].includes(x.cat), tag = x.link ? "a" : "div";
          return `<${tag} class="vt-r ${x.refund ? "rf" : ""} ${FRESH.has(x.id) ? "fresh" : ""}" ${x.link ? `href="${esc(x.link)}"` : ""} style="animation-delay:${Math.min(.6, k++ * .03).toFixed(2)}s">
            <i class="st" style="background:${c[1]}"></i><span class="ic" title="${esc(x.type)}" style="background:${light ? c[1] : "rgba(255,255,255,.05)"};color:${light ? "#0a0a0a" : "#d6d6d6"}">${svg(x.cat)}</span>
            <span class="hm">${fmtHM.format(new Date(x.at))}</span><span class="md"><b>${esc(x.model)}</b><span>${esc(x.type)}</span></span>
            <span class="fn"><span>${esc(x.fan)}</span><span>${x.n > 1 ? x.n + "e achat" : "1er achat"}</span></span><span class="go">${x.link ? "Conversation →" : ""}</span>
            <span class="nt"><b>${x.refund ? "" : "+ "}${eur(x.net)}</b>${x.refund ? "<small>Remboursée</small>" : ""}</span></${tag}>`; }).join(""); }).join("")
      + (items.length > LIMIT || d.more ? `<button class="vt-more">Afficher plus de ventes</button>` : "")
      : `<div class="vt-empty">Aucune vente sur cette période${CAT0 ? " pour ce type" : ""}.</div>`;
    const mb = q(".vt-more"); if (mb) mb.onclick = () => { LIMIT += 60; paint(); };
  }

  /* ---------- le cheval : au-dessus de 250 € net dans la journée (toute l'agence) ---------- */
  const HZ = { el: null, d: null, ph: 0, iv: 0, lvl: -1, band: false };
  const fmtH = new Intl.DateTimeFormat("fr-FR", { hour: "numeric", hour12: false, timeZone: "Europe/Paris" });
  function horseOn() { return !!(HZ.el && HZ.el.style.display !== "none"); }
  function horse(ch) {
    if (!ch) return; HZ.d = ch; if (OFF) { if (HZ.el) HZ.el.style.display = "none"; if (DV.el) DV.el.style.display = "none"; DV.on = false; return; } const t = ch.today, nap = t >= 500, on = t >= 250 && !nap, rec = ch.rec > 0 && t > ch.rec; dvd(ch);
    if (nap && HZ.el && HZ.el.style.display !== "none" && !HZ.el.classList.contains("out")) { HZ.el.classList.add("out"); setTimeout(() => { if (HZ.el) { HZ.el.style.display = "none"; HZ.el.classList.remove("out"); } }, 760); return; }
    if (!HZ.el) { const e = document.createElement("div"); e.className = "vh"; e.setAttribute("aria-hidden", "true"); e.style.display = "none";
      const cf = Array.from({ length: 26 }, (_, i) => { const r = Math.sin(i * 12.9898) * 43758.5453, f = r - Math.floor(r); return `<i style="left:${(f * 100).toFixed(1)}%;width:${(5 + f * 6).toFixed(0)}px;height:${(9 + f * 8).toFixed(0)}px;background:${i % 3 ? "#f5f5f5" : "#8f8f8f"};animation-delay:${(-f * 3).toFixed(2)}s;animation-duration:${(2.2 + f * 1.8).toFixed(2)}s"></i>`; }).join("");
      e.innerHTML = `<div class="cf" style="display:none">${cf}</div><div class="bb pa"><b></b><span></span></div><div class="hb"><div class="gl"></div>
        <svg class="r2" viewBox="0 0 200 200" style="display:none"><circle cx="100" cy="100" r="97" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="1" stroke-dasharray="2 6" stroke-linecap="round"/><circle cx="100" cy="3" r="2.6" fill="#fff"/><circle cx="100" cy="197" r="1.6" fill="rgba(255,255,255,.6)"/></svg>
        <div class="r1"></div><div class="md"><img src="/img/cheval.jpg" alt=""><i class="sh"></i></div>
        <svg class="cr" viewBox="0 0 120 64" style="display:none"><path d="M14 54 L8 16 L36 36 L60 6 L84 36 L112 16 L106 54 Z" fill="rgba(255,255,255,.08)" stroke="#f5f5f5" stroke-width="2.2" stroke-linejoin="round"/><path d="M16 60 H104" stroke="#f5f5f5" stroke-width="2.2" stroke-linecap="round"/><circle cx="60" cy="6" r="3.4" fill="#fff"/><circle cx="8" cy="16" r="2.6" fill="#fff"/><circle cx="112" cy="16" r="2.6" fill="#fff"/></svg></div><div class="ti"></div>`;
      document.body.appendChild(e); HZ.el = e; HZ.iv = setInterval(() => { HZ.ph++; say(); }, 6000); }
    const e = HZ.el, lvl = t >= 600 ? 2 : t >= 400 ? 1 : 0;
    e.style.display = on ? "" : "none"; e.classList.toggle("rec", rec);
    e.querySelector(".r2").style.display = lvl >= 1 ? "" : "none"; e.querySelector(".cr").style.display = lvl >= 2 ? "" : "none"; e.querySelector(".cf").style.display = lvl >= 2 ? "" : "none";
    e.querySelector(".ti").textContent = rec ? "NOUVEAU RECORD" : "PALIER " + [250, 400, 600][lvl] + " €";
    if (lvl !== HZ.lvl) { HZ.lvl = lvl; say(); }
    // bandeau « nouveau record » : une fois par jour et par navigateur
    if (rec && !HZ.band) { HZ.band = true; let k = "vhRec" + new Date(Date.now() - 3600e3).toISOString().slice(0, 10), seen = false; try { seen = localStorage.getItem(k) === "1"; localStorage.setItem(k, "1"); } catch (x) {}
      if (!seen) { const b = document.createElement("div"); b.className = "vh-band"; b.setAttribute("role", "status"); b.innerHTML = `<span>NOUVEAU RECORD</span><b>${eur(t)} aujourd'hui</b>`; document.body.appendChild(b); setTimeout(() => b.remove(), 8200); } }
  }
  function say() {
    const d = HZ.d; if (!d || !HZ.el) return; const t = d.today, rec = d.rec > 0 && t > d.rec, next = t < 400 ? 400 : t < 600 ? 600 : null, h = parseInt(fmtH.format(new Date()), 10);
    const L = [[eur(t) + " et il n'est que " + h + " h", "La journée est validée"]];
    if (d.top) L.push([d.top.model + " porte l'équipe", eur(d.top.net) + " rien que pour elle"]);
    if (d.rec > 0) L.push(rec ? ["Record battu de " + eur(t - d.rec), "Ancien record : " + eur(d.rec)] : ["Encore " + eur(d.rec - t) + " pour le record", (d.recMonth ? "Meilleur jour du mois : " : "Meilleur jour récent : ") + eur(d.rec)]);
    L.push(next ? ["Prochain palier : " + eur(next), "Plus que " + eur(next - t)] : ["Plus de palier, que de la gloire", eur(t) + " aujourd'hui"]);
    const p = L[HZ.ph % L.length], bb = HZ.el.querySelector(".bb"); bb.className = "bb " + (HZ.ph % 2 ? "pa" : "pb"); bb.querySelector("b").textContent = p[0]; bb.querySelector("span").textContent = p[1];
  }
  /* ---------- le dormeur : palier 500 € ---------- */
  const DV = { el: null, on: false, x: -400, y: 200, vx: 150, vy: 98, rot: 0, spin: 0, boost: 0, bounces: 0, hits: 0, corners: 0, lastBX: -1e9, lastBY: -1e9, lastCorner: -1e9, last: 0, hover: false, mx: -1e4, my: -1e4, ph: 0, d: null, raf: 0 };
  const dvW = () => innerWidth < 700 ? 150 : 220, dvH = () => dvW() * 573 / 560;
  const dvPos = () => ({ x: DV.x + dvW() * .56, y: DV.y + dvH() * .445 });
  function dvSay(force) { if (!DV.el || !DV.d) return; const d = DV.d, t = d.today, k = DV.hits, rec = d.rec > 0 && t > d.rec;
    const L = t >= 600 ? [["Roi de la sieste", eur(t) + " aujourd'hui"], ["600 € les yeux fermés", "Ne le réveillez surtout pas"], ["La couronne gratte un peu", "Mais il dort quand même"]] : [["500 € et je n'ai pas bougé", eur(t) + " aujourd'hui"], ["Réveillez-moi à 600", "Plus que " + eur(Math.max(0, 600 - t))], ["Le téléphone travaille", "Moi je récupère"]];
    L.push(["Chut, ça encaisse", k ? k + " vente" + (k > 1 ? "s" : "") + " en dormant" : "La journée roule toute seule"]);
    if (d.top) L.push([d.top.model + " porte l'équipe", eur(d.top.net) + " rien que pour elle"]);
    if (d.rec > 0) L.push(rec ? ["Record battu en dormant", "Ancien record : " + eur(d.rec)] : ["Encore " + eur(d.rec - t) + " pour le record", "Je me retourne et j'y vais"]);
    const G = [["5 minutes…", "Laisse-moi flotter"], ["C'est qui qui paie ?", "Peu importe, encaisse"], ["Lâche-moi", "Je travaille, là"], ["Mmmh… encore une ?", "Pose ça sur le téléphone"]];
    const p = DV.hover ? G[DV.ph % G.length] : L[DV.ph % L.length], bu = DV.el.querySelector(".bu"); if (!force && bu.querySelector("b").textContent === p[0]) return;
    bu.className = "bu " + (DV.ph % 2 ? "pa" : "pb"); bu.querySelector("b").textContent = p[0]; bu.querySelector("span").textContent = p[1]; }
  function dvCount() { if (!DV.el) return; const b = DV.bounces, k = DV.hits, c = DV.corners; DV.el.querySelector(".ct").textContent = b + " rebond" + (b > 1 ? "s" : "") + (k ? " · " + k + " vente" + (k > 1 ? "s" : "") + " en dormant" : "") + (c ? " · " + c + " coin" + (c > 1 ? "s" : "") : ""); }
  function dvd(ch) { DV.d = ch; const on = ch.today >= 500;
    if (!on) { if (DV.el) DV.el.style.display = "none"; DV.on = false; return; }
    if (!DV.el) { const e = document.createElement("div"); e.className = "vd"; e.setAttribute("aria-hidden", "true");
      e.innerHTML = `<div class="bu pa"><b></b><span></span></div><span class="zz">Z</span><span class="zz z2">z</span><span class="zz z3">z</span>
        <div class="ro"><div class="sq"><img src="/img/dormeur.webp" alt="" draggable="false">
        <svg class="cr" viewBox="0 0 120 64" style="display:none"><path d="M14 54 L8 16 L36 36 L60 6 L84 36 L112 16 L106 54 Z" fill="#f5f5f5" stroke="#0a0a0a" stroke-width="3" stroke-linejoin="round"/><path d="M16 60 H104" stroke="#f5f5f5" stroke-width="5" stroke-linecap="round"/><circle cx="60" cy="6" r="3.8" fill="#fff"/><circle cx="8" cy="16" r="3" fill="#fff"/><circle cx="112" cy="16" r="3" fill="#fff"/></svg></div></div>
        <span class="pl"></span><div class="ct"></div>`;
      document.body.appendChild(e); DV.el = e; setInterval(() => { DV.ph++; dvSay(); }, 6000);
      addEventListener("pointermove", ev => { DV.mx = ev.clientX; DV.my = ev.clientY; }, { passive: true }); addEventListener("pointerleave", () => { DV.mx = DV.my = -1e4; });
      document.addEventListener("visibilitychange", () => { DV.last = performance.now(); }); }
    DV.el.style.display = ""; DV.el.style.setProperty("--vdw", dvW() + "px"); DV.el.querySelector(".cr").style.display = ch.today >= 600 ? "" : "none"; dvSay(); dvCount();
    if (!DV.on) { DV.on = true; DV.in = false; DV.x = -dvW() - 20; DV.y = innerHeight * .2; DV.vx = 150; DV.vy = 98; DV.spin = 0; DV.rot = 0; DV.boost = 1.6; DV.last = performance.now(); if (!DV.raf) DV.raf = requestAnimationFrame(dvLoop); } }
  function dvHit(c) { DV.spin += c.big ? 720 : 360; DV.boost = c.big ? 3.4 : 2.3; DV.hits++; dvCount(); const p = DV.el && DV.el.querySelector(".pl"); if (p) { p.textContent = "+ " + eur(c.amt); p.className = "pl " + (DV.hits % 2 ? "ja" : "jb"); } }
  function dvCorner(now, cx, cy) { DV.lastCorner = now; DV.corners++; dvCount(); ensure();
    for (let i = 0; i < 260; i++) { const a = Math.random() * Math.PI * 2, v = 3 + Math.random() * 15; E.parts.push({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 3, g: .22, dr: .972, t0: now, life: 1100 + Math.random() * 1300, r: 1.4 + Math.random() * 3.4, c: Math.random() < .7 ? 255 : 170 }); }
    [0, 120, 260, 420].forEach((dl, i) => E.rings.push({ x: cx, y: cy, t0: now + dl, dur: 1200 + i * 160, max: 520 * (1 - i * .15), w: 4 - i * .6 })); E.flashes.push({ x: cx, y: cy, t0: now, dur: 900, r: 900 });
    if (!E.run) { E.run = true; requestAnimationFrame(loop); }
    const m = document.querySelector(".plt"); if (m && m.animate) m.animate([{ transform: "none" }, { transform: "translate(-14px,9px) rotate(-.4deg)" }, { transform: "translate(12px,-10px) rotate(.4deg)" }, { transform: "translate(-9px,6px)" }, { transform: "translate(6px,-3px)" }, { transform: "none" }], { duration: 900, easing: "ease-out" });
    const b = document.createElement("div"); b.className = "vd-ban"; b.setAttribute("role", "status"); b.innerHTML = `<b>PILE DANS<br>LE COIN</b><span>${DV.corners > 1 ? DV.corners + " fois aujourd'hui. Il dort toujours." : "Ça n'arrive jamais. Il dort toujours."}</span>`; document.body.appendChild(b); setTimeout(() => b.remove(), 3500);
    DV.spin += 1080; DV.boost = 2.6; }
  function dvLoop(now) { DV.raf = 0; const el = DV.el; if (!el || !DV.on) return; DV.raf = requestAnimationFrame(dvLoop);
    const W = dvW(), H = dvH(), IW = innerWidth, IH = innerHeight, dt = Math.min(.05, Math.max(0, (now - DV.last) / 1000)); DV.last = now;
    if (still()) { DV.x = IW - W - 30; DV.y = IH - H - 110; el.style.transform = `translate3d(${DV.x}px,${DV.y}px,0)`; return; }
    const hv = DV.mx > DV.x + W * .08 && DV.mx < DV.x + W * .94 && DV.my > DV.y + H * .1 && DV.my < DV.y + H * .92; if (hv !== DV.hover) { DV.hover = hv; dvSay(true); }
    const k = (1 + DV.boost) * (hv ? .06 : 1); DV.boost *= Math.exp(-dt * 1.15); DV.x += DV.vx * k * dt; DV.y += DV.vy * k * dt; let bx = 0, by = 0;
    if (!DV.in && DV.x >= 0) DV.in = true;
    if (DV.in) { if (DV.x < 0) { DV.x = 0; DV.vx = Math.abs(DV.vx); bx = 1; } else if (DV.x > IW - W) { DV.x = IW - W; DV.vx = -Math.abs(DV.vx); bx = 1; } }
    if (DV.y < 0) { DV.y = 0; DV.vy = Math.abs(DV.vy); by = 1; } else if (DV.y > IH - H) { DV.y = IH - H; DV.vy = -Math.abs(DV.vy); by = 1; }
    if (bx) DV.lastBX = now; if (by) DV.lastBY = now;
    if (bx || by) { DV.bounces++; const sq = el.querySelector(".sq"); if (sq && sq.animate) sq.animate(bx ? [{ transform: "scaleX(.84) scaleY(1.1)" }, { transform: "scaleX(1.06) scaleY(.97)" }, { transform: "none" }] : [{ transform: "scaleY(.84) scaleX(1.1)" }, { transform: "scaleY(1.06) scaleX(.97)" }, { transform: "none" }], { duration: 420, easing: "cubic-bezier(.3,1.6,.4,1)" });
      if (Math.abs(DV.lastBX - DV.lastBY) < 140 && now - DV.lastCorner > 1500) dvCorner(now, DV.x < IW / 2 ? 0 : IW, DV.y < IH / 2 ? 0 : IH); else dvCount(); }
    if (DV.spin > 0) { const stp = Math.min(DV.spin, (520 + DV.spin * 1.4) * dt); DV.rot += stp; DV.spin -= stp; }
    el.style.transform = `translate3d(${DV.x.toFixed(1)}px,${DV.y.toFixed(1)}px,0)`; el.querySelector(".ro").style.transform = `rotate(${(DV.rot + Math.sin(now / 1300) * 5 + Math.sin(now / 470) * 1.2).toFixed(2)}deg)`; }
  /* ---------- la comète : la tête traverse l'écran et se pose sur le point de la vente ---------- */
  const E = { cv: null, g: null, img: null, parts: [], rings: [], comets: [], flashes: [], run: false };
  function ensure() {
    if (E.cv) return; const c = document.createElement("canvas"); c.setAttribute("aria-hidden", "true"); c.style.cssText = "position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:9000";
    document.body.appendChild(c); E.cv = c; E.g = c.getContext("2d"); E.img = new Image(); E.img.src = "/img/tete.png";
    const rs = () => { const d = Math.min(2, devicePixelRatio || 1); c.width = innerWidth * d; c.height = innerHeight * d; E.g.setTransform(d, 0, 0, d, 0, 0); }; rs(); addEventListener("resize", rs);
  }
  // masquer ou afficher les animations : cheval, dormeur, comète et bandeau de record
  function anim(on) { if (on === undefined) return !OFF; OFF = !on; try { localStorage.setItem("stelAnimOff", OFF ? "1" : "0"); } catch (e) {}
    if (OFF) { E.comets = []; E.parts = []; E.rings = []; E.flashes = []; document.querySelectorAll(".vd-ban,.vh-band").forEach(b => b.remove()); } if (HZ.d) horse(HZ.d); return !OFF; }
  function comet(n) {
    if (OFF) return;
    const onD = DV.on && !!DV.el, onH = !onD && horseOn(), b = onD ? DV.el : onH ? HZ.el.querySelector(".md") : host && host.querySelector(`.vt-dot[data-id="${CSS.escape(n.id)}"]`); if (!b) return;
    const r = b.getBoundingClientRect(), dp = onD ? dvPos() : null, tx = onD ? dp.x : r.left + r.width / 2, ty = onD ? Math.max(0, Math.min(innerHeight, dp.y)) : onH ? r.top + r.height / 2 : r.top + 9;
    if (ty < -50 || ty > innerHeight + 50) return;   // le fil n'est pas à l'écran : pas de comète
    ensure(); const big = n.net >= 50, H = innerHeight, st = still();
    E.comets.push({ sx: -180, sy: H + 180, cx: Math.max(80, tx * .18), cy: Math.max(-120, Math.min(ty - 380, 60)), tx, ty, amt: n.net, big, model: n.model, fan: n.fan, id: n.id, t0: performance.now(), pre: st ? 0 : 380, dur: st ? 0 : (big ? 1500 : 1250), size: onH || onD ? 92 : big ? 150 : 108, hist: [], hit: false, still: st, onH, onD });
    if (!E.run) { E.run = true; requestAnimationFrame(loop); }
  }
  const bez = (c, e) => { const u = 1 - e; return [u * u * c.sx + 2 * u * e * c.cx + e * e * c.tx, u * u * c.sy + 2 * u * e * c.cy + e * e * c.ty]; };
  function impact(c, now) {
    c.hit = true; c.ti = now; HI = c.id; const dot = host.querySelector(`.vt-dot[data-id="${CSS.escape(c.id)}"]`); if (dot) dot.classList.add("hi");
    setTimeout(() => { if (HI === c.id) HI = null; const d2 = host.querySelector(`.vt-dot[data-id="${CSS.escape(c.id)}"]`); if (d2) d2.classList.remove("hi"); }, 2600);
    if (c.onD && DV.on) dvHit(c);
    if (c.still) return;
    if (c.onH && HZ.el) { const m = HZ.el.querySelector(".md"); if (m && m.animate) m.animate([{ transform: "rotateY(0) scale(1)" }, { transform: "rotateY(200deg) scale(1.12)", offset: .5 }, { transform: "rotateY(340deg) scale(1.03)", offset: .8 }, { transform: "rotateY(360deg) scale(1)" }], { duration: 1200, easing: "cubic-bezier(.3,.7,.25,1)" }); }
    for (let i = 0, n = c.big ? 120 : 70; i < n; i++) { const a = Math.random() * Math.PI * 2, v = (2 + Math.random() * 7) * (c.big ? 1.35 : 1);
      E.parts.push({ x: c.tx, y: c.ty, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, g: .2, dr: .965, t0: now, life: 700 + Math.random() * 700, r: 1.2 + Math.random() * 2.6, c: Math.random() < .7 ? 255 : 170 }); }
    [0, 110, 240].slice(0, c.big ? 3 : 2).forEach((d, i) => E.rings.push({ x: c.tx, y: c.ty, t0: now + d, dur: 900 + i * 150, max: (c.big ? 230 : 150) * (1 - i * .18), w: 3 - i }));
    E.flashes.push({ x: c.tx, y: c.ty, t0: now, dur: c.big ? 650 : 420, r: c.big ? 420 : 260 });
    const m = document.querySelector(".plt"); if (m && m.animate) m.animate([{ transform: "none" }, { transform: "translate(-7px,4px)" }, { transform: "translate(6px,-5px)" }, { transform: "translate(-4px,3px)" }, { transform: "translate(2px,-1px)" }, { transform: "none" }], { duration: c.big ? 480 : 340, easing: "ease-out" });
  }
  function pill(x, y, txt, sub, k, a) {
    const g = E.g; g.save(); g.globalAlpha = a; g.translate(x, y); g.scale(k, k);
    g.font = "900 24px Inter, sans-serif"; const w1 = g.measureText(txt).width; g.font = "600 12px Inter, sans-serif"; const w = Math.max(w1, g.measureText(sub).width) + 34, h = 62;
    g.shadowColor = "rgba(0,0,0,.55)"; g.shadowBlur = 30; g.shadowOffsetY = 14; g.fillStyle = "#f5f5f5"; g.beginPath(); g.roundRect ? g.roundRect(-w / 2, -h, w, h, 16) : g.rect(-w / 2, -h, w, h); g.fill();
    g.shadowColor = "transparent"; g.beginPath(); g.moveTo(-8, 0); g.lineTo(8, 0); g.lineTo(0, 9); g.fill();
    g.fillStyle = "#0a0a0a"; g.textAlign = "center"; g.font = "900 24px Inter, sans-serif"; g.fillText(txt, 0, -h + 31); g.fillStyle = "#5a5a5a"; g.font = "600 12px Inter, sans-serif"; g.fillText(sub, 0, -h + 50); g.restore();
  }
  function head(x, y, size, rot, sx, sy, a, glow) {
    const g = E.g, im = E.img; if (!im.complete || !im.naturalWidth) return; const w = size, h = size * im.naturalHeight / im.naturalWidth;
    g.save(); g.globalAlpha = a; g.translate(x, y); g.rotate(rot); g.scale(sx, sy);
    if (glow) { const rg = g.createRadialGradient(0, 0, 0, 0, 0, w * .95); rg.addColorStop(0, `rgba(255,255,255,${.42 * glow})`); rg.addColorStop(1, "rgba(255,255,255,0)"); g.globalCompositeOperation = "lighter"; g.fillStyle = rg; g.beginPath(); g.arc(0, 0, w * .95, 0, 7); g.fill(); g.globalCompositeOperation = "source-over"; }
    g.drawImage(im, -w / 2, -h * .45, w, h); g.restore();
  }
  function arc(c, p, alpha) { const g = E.g; g.save(); g.setLineDash([2, 9]); g.lineCap = "round"; g.strokeStyle = `rgba(255,255,255,${alpha})`; g.lineWidth = 2; g.beginPath(); for (let i = 0; i <= 40 * p; i++) { const [x, y] = bez(c, i / 40); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); g.restore(); }
  function loop(now) {
    const g = E.g, W = innerWidth, H = innerHeight, ez = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; g.clearRect(0, 0, W, H);
    g.globalCompositeOperation = "lighter";
    E.flashes = E.flashes.filter(f => { const p = (now - f.t0) / f.dur; if (p >= 1) return false; const rg = g.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r); rg.addColorStop(0, `rgba(255,255,255,${.55 * (1 - p)})`); rg.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = rg; g.fillRect(f.x - f.r, f.y - f.r, f.r * 2, f.r * 2); return true; });
    E.rings = E.rings.filter(r => { const p = (now - r.t0) / r.dur; if (p < 0) return true; if (p >= 1) return false; const e = 1 - Math.pow(1 - p, 3); g.strokeStyle = `rgba(255,255,255,${(1 - p) * .9})`; g.lineWidth = r.w * (1 - p) + .5; g.beginPath(); g.arc(r.x, r.y, 10 + e * r.max, 0, 7); g.stroke(); return true; });
    E.parts = E.parts.filter(q => { const p = (now - q.t0) / q.life; if (p >= 1) return false; q.vx *= q.dr; q.vy = q.vy * q.dr + q.g; q.x += q.vx; q.y += q.vy; const a = (1 - p) * (1 - p); g.fillStyle = `rgba(${q.c},${q.c},${q.c},${a})`; g.beginPath(); g.arc(q.x, q.y, q.r * (1 - p * .5), 0, 7); g.fill(); return true; });
    g.globalCompositeOperation = "source-over";
    E.comets = E.comets.filter(c => { if (c.onD && !c.hit && DV.on) { const p = dvPos(); c.tx = p.x; c.ty = p.y; }
      const t = now - c.t0; if (t < c.pre) { arc(c, t / c.pre, .28 * t / c.pre); return true; }
      const fp = c.dur ? Math.min(1, (t - c.pre) / c.dur) : 1;
      if (fp < 1) { const e = ez(fp), [x, y] = bez(c, e), [x2, y2] = bez(c, Math.min(1, e + .01)), ang = Math.atan2(y2 - y, x2 - x); c.hist.push([x, y]); if (c.hist.length > 18) c.hist.shift();
        arc(c, 1, .28 * (1 - fp)); g.globalCompositeOperation = "lighter";
        for (let i = 1; i < c.hist.length; i++) { const k = i / c.hist.length; g.strokeStyle = `rgba(255,255,255,${k * .5})`; g.lineWidth = c.size * .42 * k; g.lineCap = "round"; g.beginPath(); g.moveTo(c.hist[i - 1][0], c.hist[i - 1][1]); g.lineTo(c.hist[i][0], c.hist[i][1]); g.stroke(); }
        for (let i = 0; i < (c.big ? 7 : 5); i++) E.parts.push({ x: x + (Math.random() - .5) * c.size * .5, y: y + (Math.random() - .5) * c.size * .5, vx: -Math.cos(ang) * (1 + Math.random() * 2) + (Math.random() - .5) * 1.5, vy: -Math.sin(ang) * (1 + Math.random() * 2) + (Math.random() - .5) * 1.5, g: .02, dr: .95, t0: now, life: 420 + Math.random() * 520, r: 1 + Math.random() * 3, c: 255 });
        g.globalCompositeOperation = "source-over"; head(x, y, c.size * (.55 + .5 * e), (1 - e) * (c.big ? -5.5 : -4.2) * Math.PI, 1, 1, 1, 1); return true; }
      if (!c.hit) impact(c, now);
      const tau = (now - c.ti) / 1000, hold = c.onD ? .12 : c.big ? 2.5 : 1.9, out = c.onD ? .25 : .6; if (tau > hold + out) return false;
      const k = Math.exp(-6 * tau) * Math.cos(19 * tau), sx = c.still ? 1 : 1 + .3 * k, sy = c.still ? 1 : 1 - .26 * k, bob = c.still ? 0 : Math.sin(tau * 4) * 4 * Math.min(1, tau * 2);
      let a = 1, sc = 1, up = 0; if (tau > hold) { const p = (tau - hold) / out; a = 1 - p; sc = 1 - .35 * p; up = -40 * p;
        if (!c.still) for (let i = 0; i < 4; i++) E.parts.push({ x: c.tx + (Math.random() - .5) * c.size * .8, y: c.ty + up + (Math.random() - .3) * c.size * .9, vx: (Math.random() - .5) * .8, vy: -1 - Math.random() * 1.6, g: -.01, dr: .98, t0: now, life: 600 + Math.random() * 500, r: 1 + Math.random() * 2, c: 230 }); }
      head(c.tx, c.ty + bob + up, c.size * 1.05 * sc, Math.sin(tau * 3) * .05, sx, sy, a, Math.max(0, 1 - tau * .8) + .25);
      const lp = Math.max(0, Math.min(1, (tau - .12) / .5)), ls = c.still ? 1 : (lp < 1 ? 1 + .18 * Math.sin(lp * Math.PI) - .18 * (1 - lp) : 1), cnt = c.still ? 1 : 1 - Math.pow(1 - Math.min(1, Math.max(0, (tau - .12) / .7)), 3);
      if (tau > .12 && !c.onD) pill(c.tx, Math.max(76, c.ty + up - c.size * .62), "+ " + eur(c.amt * cnt), `${c.model} · ${c.fan}`, Math.max(.01, ls), a * Math.min(1, lp * 2.2));
      return true; });
    if (E.comets.length || E.parts.length || E.rings.length || E.flashes.length) requestAnimationFrame(loop); else { E.run = false; g.clearRect(0, 0, W, H); }
  }
  function mount(el, per, mods) {
    if (!document.getElementById("vtCss")) { const st = document.createElement("style"); st.id = "vtCss"; st.textContent = STYLE; document.head.appendChild(st); }
    PER = per || PER; models = (mods || []).filter(m => m.id != null);
    host = document.createElement("section"); host.className = "vt pl-rise"; host.style.animationDelay = ".3s"; el.appendChild(host);
    host.innerHTML = `<div class="vt-hd"><div><h2>Détail des ventes</h2><div class="vt-tot"><b>–</b><span>Chargement…</span></div></div>
      <div class="vt-tools"><label class="vt-q"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input placeholder="Chercher un fan" aria-label="Chercher un fan"></label></div></div>
      <div class="vt-ms" role="group" aria-label="Modèle" style="margin-top:14px"></div>
      <div class="pl-cd vt-fil"><div class="tp"><span class="pl-lb" style="display:inline"><span>Le fil de la journée</span></span><span class="vt-info"></span></div><div class="vt-box"></div>
        <div class="vt-ax" aria-hidden="true"><span>1 h</span><span>5 h</span><span>9 h</span><span>13 h</span><span>17 h</span><span>21 h</span><span>1 h</span></div></div>
      <div class="vt-cards" role="group" aria-label="D'où vient l'argent"></div>
      <div class="vt-list"></div>`;
    q(".vt-q input").oninput = e => { clearTimeout(qT); qT = setTimeout(() => { Q = e.target.value.trim(); LIMIT = 60; SEEN = null; load(); }, 300); };
    load(); setInterval(() => { if (!document.hidden) load(); }, 30000);
  }
  return { mount, load, anim, setModels: m => { models = (m || []).filter(x => x.id != null && !x.archived); if (V) paint(); }, _comet: comet, _dv: DV, _horse: horse };
})();
