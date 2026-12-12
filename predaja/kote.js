'use strict';
/**
 * cad-lab / predaja / kote.js
 * Ocena kota (DIMENSION) u .dxf predaji iz AutoCAD-a, odvojeno od ocene geometrije.
 *
 *  - Mera kote se racuna iz tacaka definicije, ne iz bloka *D ni iz koda 42 (R12 ga nema):
 *    rotirana (DIMLINEAR) = projekcija 13->14 na pravac ugla 50; poravnata (DIMALIGNED) = |13->14|;
 *    precnik (DIMDIAMETER) = |10->15|; poluprecnik (DIMRADIUS) = |10->15|, 10 je centar.
 *  - Vezana kota: tacke definicije leze na konturi crteza (duz, luk, krug ili centar kruga/luka),
 *    kao kad se hvataju sa OSNAP END/INT/CEN/QUA. Kota "u vazduhu" ne meri crtez.
 *  - Lazna kota: tekst je zamenjen brojem koji nije izmerena vrednost (tekst sa <> prikazuje meru).
 *  - Potrebne kote za telo: gabariti (sirina, dubina, visina), Ø za svaku razlicitu rupu ili valjak,
 *    R za svako razlicito zaobljenje, krak za svako razlicito zakosenje. Jedna kota ispunjava jednu potrebu.
 *  - Rasturena kota (EXPLODE, predaja/rasturene.js) nije kota: ne ispunjava potrebu i broji se kao losa.
 *  - Poeni = ispunjene / (potrebne + nevezane + lazne + rasturene) * 100: visak losih kota obara ocenu kao visak linija.
 *  - Lanac unutrasnjih mera (preporuka, ne menja poene): kota se preslikava iz crteza u koordinate tela
 *    (pogled iz rasporeda, horizontalna = osa u pogleda, vertikalna = osa v). Po svakoj osi cvorovi su
 *    ivice tela, granice stepenika (celije se tu menjaju) i centri rupa/valjaka (z: dno i vrh valjka).
 *    Cvor je odredjen kad ga lanac kota vezuje za ivicu 0 ili E; centar koncentrican sa zaobljenjem
 *    odredjuje R, centar u simetrali simetricnog tela odredjuje simetrija. Neodredjen cvor, zatvoren
 *    lanac (kota koja sledi iz ostalih) i dvostruka kota su preporuke. Kota u zagradi "(<>)" je pomocna.
 *  Granica: lanac vidi samo horizontalne i vertikalne linearne kote cije su obe tacke na cvoru tela;
 *  kota do kraja zakosenja ili kosa poravnata kota se ne povezuje.
 */
const P = require('../katalog/projekcije');

const TOL = 0.01;   // mm
const VRSTE = ['rotirana', 'poravnata', 'ugaona', 'precnik', 'poluprecnik', 'ugaona 3 tacke', 'ordinata'];
const zaok = (x) => +x.toFixed(3);
const rast = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);

/** Izmerena vrednost kote iz tacaka definicije; null za vrste koje se ne mere (ugaona, ordinata) ili nepotpune. */
function meraKote(e) {
  const k = e.kota || {};
  if ((k.vrsta === 0 || k.vrsta === 1) && k.d13 && k.d14) {
    if (k.vrsta === 1) return rast(k.d13, k.d14);
    return Math.abs((k.d14.x - k.d13.x) * Math.cos(k.ugao || 0) + (k.d14.y - k.d13.y) * Math.sin(k.ugao || 0));
  }
  if ((k.vrsta === 3 || k.vrsta === 4) && k.d15 && e.p1) return rast(e.p1, k.d15);
  return null;
}

/**
 * Tekst kote: null kad prikazuje samo izmerenu meru ("" ili <> bez znaka precnika);
 * { broj: null, precnik: true } za "%%c<>": izmerena mera sa znakom precnika, kako se u AutoCAD-u rupa kotira
 * linearnom kotom (pre 03.12.2026 vracano null, pa takva kota nije ispunjavala Ø, a prepisan "%%c15" jeste);
 * inace { broj, precnik } iz zamenjenog teksta.
 */
function zamenaTeksta(tekst) {
  const t = String(tekst || '');
  if (!t.trim()) return null;
  const cist = t.replace(/\\[A-Za-z][^;\\]*;/g, '').replace(/[{}]/g, '');
  const precnik = /%%c|Ø|∅|\\U\+2205/i.test(cist);   // ∅ = \U+2205 posle citanja DXF-a (core/dxf.js izUnicodeKoda)
  if (t.includes('<>')) return precnik ? { broj: null, precnik: true, tekst: t } : null;
  const m = meraIzOznake(cist);
  return { broj: m === null ? null : parseFloat(m.replace(',', '.')), precnik, tekst: t };
}

const BR = '\\d+(?:[.,]\\d+)?', PUTA = '\\s*[x×*]\\s*';
/** [n×]a×ugao°: grupa 1 je krak a (broj komada n i ugao se ne porede). */
const ZAKOS = new RegExp(`^(?:\\d+${PUTA})?(${BR})${PUTA}${BR}\\s*°$`, 'i');
/** Znakovi AutoCAD-a u citljiv oblik: \U+XXXX, %%c -> Ø, %%d -> °, %%p -> ±. */
const znakovi = (t) => String(t).replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
  .replace(/%%c/gi, 'Ø').replace(/%%d/gi, '°').replace(/%%p/gi, '±').trim();
/** Tekst kote je oznaka zakosenja ("2x15x45°", "2x<>x45%%d", "15X45°"): takva kota prvo ispunjava krak zakosenja (F77). */
function oznakaZakosenja(tekst) {
  const cist = String(tekst || '').replace(/\\[A-Za-z][^;\\]*;/g, '').replace(/[{}]/g, '').replace(/<>/g, '1');
  return ZAKOS.test(znakovi(cist));
}

/**
 * Broj iz prepisanog teksta koji treba da bude jednak izmerenoj meri (F77, 12.12.2026).
 * Oznake sa crteza zadatka (katalog/svg.js) pocinju brojem komada, a zakosenje ima i ugao:
 *   "2×15×45°", "2X15X45%%d", "15x45°" -> 15 (krak zakosenja; ugao i broj komada se ne porede),
 *   "4×R8" -> 8, "2×Ø10" / "2x%%c10" -> 10 (broj komada ispred R ili Ø se preskace).
 * Pre F77 uzet je prvi broj ("2×15×45°" -> 2), pa je tacna oznaka proglasavana laznom kotom.
 * Ostalo kao ranije: prvi broj u tekstu ("40x20" -> 40).
 */
function meraIzOznake(cist) {
  const s = znakovi(cist);
  const zakos = s.match(ZAKOS);
  if (zakos) return zakos[1];
  const m = s.replace(new RegExp(`^\\d+${PUTA}(?=[RØ∅])`, 'i'), '').match(/-?\d+(?:[.,]\d+)?/);
  return m ? m[0] : null;
}

const naDuzi = (p, a, b) => {
  const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
  const u = L2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2)) : 0;
  return Math.hypot(a.x + u * dx - p.x, a.y + u * dy - p.y) <= TOL;
};
const uLuku = (e, p) => {
  if (e.type === 'CIRCLE') return true;
  const D = 2 * Math.PI, n = (x) => ((x % D) + D) % D;
  const u = n(Math.atan2(p.y - e.center.y, p.x - e.center.x) - e.startAngle), s = n(e.endAngle - e.startAngle) || D;
  return u <= s + TOL / e.r || u >= D - TOL / e.r;
};
/** Tacka lezi na konturi: na duzi, na luku/krugu ili u centru kruga/luka. */
function naGeometriji(p, ent) {
  return ent.some((e) => (e.type === 'LINE' ? naDuzi(p, e.p1, e.p2)
    : (Math.abs(rast(e.center, p) - e.r) <= TOL && uLuku(e, p)) || rast(e.center, p) <= TOL));
}
const naKrugu = (p, ent, centar) => ent.some((e) => e.type !== 'LINE' && Math.abs(rast(e.center, p) - e.r) <= TOL && uLuku(e, p)
  && (!centar || rast(e.center, centar) <= TOL));

function vezana(e, ent) {
  const k = e.kota;
  if (k.vrsta === 0 || k.vrsta === 1) return naGeometriji(k.d13, ent) && naGeometriji(k.d14, ent);
  if (k.vrsta === 3) return naKrugu(k.d15, ent) && naKrugu(e.p1, ent);
  if (k.vrsta === 4) return naKrugu(k.d15, ent, e.p1);
  return false;
}

// ---- lanac unutrasnjih mera ---------------------------------------------------------------
const OSE = ['x', 'y', 'z'];
const kum = (a) => { const o = [0]; for (const d of a) o.push(o[o.length - 1] + d); return o; };
const blizu = (a, b) => Math.abs(a - b) <= TOL;
const MIR = { x: { PL: 'PD', PD: 'PL', ZL: 'ZD', ZD: 'ZL' }, y: { PL: 'ZL', ZL: 'PL', PD: 'ZD', ZD: 'PD' } };

/** Granica celija na indeksu g ose je stepenik kad se neka celija sa dve strane razlikuje. */
function stepenik(t, osa, g) {
  const n = [t.dx.length, t.dy.length, t.dz.length], a = OSE.indexOf(osa);
  const [o1, o2] = [0, 1, 2].filter((q) => q !== a);
  for (let p = 0; p < n[o1]; p++) for (let q = 0; q < n[o2]; q++) {
    const c = [0, 0, 0], d = [0, 0, 0];
    c[a] = g - 1; d[a] = g; c[o1] = d[o1] = p; c[o2] = d[o2] = q;
    if (P.pun(t, ...c) !== P.pun(t, ...d)) return true;
  }
  return false;
}

/** Telo je ogledalno simetricno po osi x ili y (celije, valjci i uglovi). */
function simetricno(t, osa) {
  const d = t['d' + osa], n = d.length, E = P.opseg(t)[osa];
  if (d.some((v, i) => !blizu(v, d[n - 1 - i]))) return false;
  for (let k = 0; k < t.dz.length; k++) for (let j = 0; j < t.dy.length; j++) for (let i = 0; i < t.dx.length; i++) {
    const m = osa === 'x' ? [t.dx.length - 1 - i, j, k] : [i, t.dy.length - 1 - j, k];
    if (P.pun(t, i, j, k) !== P.pun(t, ...m)) return false;
  }
  const druga = osa === 'x' ? 'y' : 'x', V = t.valjci || [];
  if (!V.every((c) => V.some((q) => q.tip === c.tip && blizu(q.r, c.r) && blizu(q.z0, c.z0) && blizu(q.z1, c.z1)
    && blizu(q[osa], E - c[osa]) && blizu(q[druga], c[druga])))) return false;
  const U = t.uglovi || [];
  return U.every((u) => U.some((q) => q.ugao === MIR[osa][u.ugao] && q.tip === u.tip && blizu(q.r, u.r)));
}

/** Cvorovi ose: [{ v, sta }] sortirano, bez duplikata (prvi opis ostaje). */
function cvoroviOse(t, osa) {
  const E = P.opseg(t)[osa], d = t['d' + osa] || [], B = kum(d), out = [];
  const dodaj = (v, sta) => { if (!out.some((c) => blizu(c.v, v))) out.push({ v: zaok(v), sta }); };
  dodaj(0, 'ivica'); dodaj(E, 'ivica');
  for (let g = 1; g < d.length; g++) if (stepenik(t, osa, g)) dodaj(B[g], 'stepenik');
  if (d.length) dodaj(B[d.length], 'stepenik');
  for (const c of t.valjci || []) {
    const ime = c.tip === 'rupa' ? 'rupe' : 'valjka';
    if (osa === 'z') { dodaj(c.z0, 'dno ' + ime); dodaj(c.z1, 'vrh ' + ime); } else dodaj(c[osa], 'centar ' + ime);
  }
  return out.sort((a, b) => a.v - b.v);
}

/** Kota u koordinatama tela: { osa, pogled, a, b } ili null kad nije horizontalna/vertikalna ili nije ni u jednom pogledu. */
function kotaUTelu(e, raspored, E) {
  const k = e.kota;
  const ug = k.vrsta === 1 ? Math.atan2(k.d14.y - k.d13.y, k.d14.x - k.d13.x) : (k.ugao || 0);
  const hor = Math.abs(Math.sin(ug)) < 1e-6, ver = Math.abs(Math.cos(ug)) < 1e-6;
  if (!hor && !ver) return null;
  for (const [ime, o] of Object.entries(raspored || {})) {
    const PG = P.POGLEDI[ime];
    if (!PG) continue;
    const W = E[PG.u.osa], H = E[PG.v.osa];
    const unutra = (p) => p.x >= o.x - TOL && p.x <= o.x + W + TOL && p.y >= o.y - TOL && p.y <= o.y + H + TOL;
    if (!unutra(k.d13) || !unutra(k.d14)) continue;
    const S = hor ? PG.u : PG.v, L = hor ? W : H;
    const u = (p) => { const r = hor ? p.x - o.x : p.y - o.y; return S.obrni ? L - r : r; };
    return { osa: S.osa, pogled: ime, a: u(k.d13), b: u(k.d14) };
  }
  return null;
}

/**
 * Lanac unutrasnjih mera po osama.
 * @param {object} telo
 * @param {{osa,a,b,mera,pomocna}[]} ivice kote preslikane u telo
 * @returns {{neodredjeni:{osa,mesto,sta}[], zatvoreni:{osa,mera}[], dvostruke:{osa,mera}[]}}
 */
function lanacMera(telo, ivice) {
  const E = P.opseg(telo), out = { neodredjeni: [], zatvoreni: [], dvostruke: [] };
  const UG = P.ugloviSvet(telo).filter((u) => u.tip === 'zaobli');
  for (const osa of OSE) {
    const C = cvoroviOse(telo, osa), roditelj = C.map((_, i) => i);
    const nadji = (i) => (roditelj[i] === i ? i : (roditelj[i] = nadji(roditelj[i])));
    const spoji = (i, j) => { if (i < 0 || j < 0) return true; const a = nadji(i), b = nadji(j); if (a === b) return false; roditelj[a] = b; return true; };
    const ind = (v) => C.findIndex((c) => blizu(c.v, v));
    const vidjene = [];
    for (const iv of ivice.filter((x) => x.osa === osa && !x.pomocna)) {
      const i = ind(iv.a), j = ind(iv.b);
      if (i < 0 || j < 0 || i === j) continue;
      const par = [Math.min(i, j), Math.max(i, j)].join();
      if (vidjene.includes(par)) out.dvostruke.push({ osa, mera: zaok(iv.mera) });
      else if (!spoji(i, j)) out.zatvoreni.push({ osa, mera: zaok(iv.mera) });
      vidjene.push(par);
    }
    // podrazumevano odredjeni (posle kota, da ne prave zatvoren lanac):
    // centar koncentrican sa zaobljenjem (R tangentno na ivice odredjuje centar), centar u simetrali simetricnog tela
    if (osa !== 'z') {
      for (const c of telo.valjci || []) for (const u of UG) {
        if (blizu(c.x, u.X0 + u.sx * u.r) && blizu(c.y, u.Y0 + u.sy * u.r)) spoji(ind(osa === 'x' ? u.X0 : u.Y0), ind(c[osa]));
      }
      const s = ind(E[osa] / 2);
      if (s > 0 && simetricno(telo, osa)) spoji(0, s);
    }
    const kraj = ind(E[osa]);
    C.forEach((c, i) => {
      if (i === 0 || i === kraj) return;
      if (nadji(i) !== nadji(0) && nadji(i) !== nadji(kraj)) out.neodredjeni.push({ osa, mesto: c.v, sta: c.sta });
    });
  }
  return out;
}

/** Kota u zagradi, "(<>)" ili "(35)", je pomocna: ne ulazi u lanac. */
const pomocnaKota = (tekst) => /^\s*\(.*\)\s*$/.test(String(tekst || '').replace(/\\[A-Za-z][^;\\]*;/g, '').replace(/[{}]/g, ''));

/** Potrebne kote za telo vezbe. */
function potrebneKote(telo) {
  const E = P.opseg(telo);
  const out = [
    { oznaka: 'sirina', vrednost: E.x, vrste: [0, 1] },
    { oznaka: 'dubina', vrednost: E.y, vrste: [0, 1] },
    { oznaka: 'visina', vrednost: E.z, vrste: [0, 1] },
  ];
  const jednom = (lista, kljuc, napravi) => {
    const vidjeno = new Map();
    for (const x of lista) { const v = zaok(kljuc(x)); vidjeno.set(v, (vidjeno.get(v) || 0) + 1); }
    for (const [v, n] of vidjeno) out.push(napravi(v, n));
  };
  jednom(telo.valjci || [], (c) => 2 * c.r, (v, n) => ({ oznaka: `${n > 1 ? n + 'x' : ''}Ø${v}`, vrednost: v, vrste: [3], precnik: true }));
  jednom((telo.uglovi || []).filter((u) => u.tip === 'zaobli'), (u) => u.r, (v, n) => ({ oznaka: `${n > 1 ? n + 'x' : ''}R${v}`, vrednost: v, vrste: [4] }));
  jednom((telo.uglovi || []).filter((u) => u.tip === 'zakosi'), (u) => u.r, (v, n) => ({ oznaka: `${n > 1 ? n + 'x' : ''}${v}x45°`, vrednost: v, vrste: [0, 1] }));
  return out;
}

/**
 * Ocena kota.
 * @param {object[]} entiteti svi entiteti DXF-a (uzimaju se DIMENSION u modelu)
 * @param {object[]} kontura LINE/ARC/CIRCLE koji se ocenjuju (bez okvira lista), u koordinatama crteza
 * @param {object} telo telo vezbe (projekcije.teloZa)
 * @param {{obavezne?:boolean, rasturene?:{mera:number|null}[], raspored?:object}} [o] obavezne: vezba je iz nedelje anotacije ili kasnije,
 *   pa crtez bez kota dobija 0; rasturene: kote razbijene sa EXPLODE (predaja/rasturene.js);
 *   raspored: { nacrt:{x,y}, tlocrt, bokocrt } donji levi ugao pogleda, za lanac unutrasnjih mera (preporuke)
 * @returns {null|{poeni, kota, potrebne[], nevezane[], lazne[], rasturene[], neocenjene, greske[], preporuke[], lanac}}
 */
function oceniKote(entiteti, kontura, telo, o = {}) {
  const kote = entiteti.filter((e) => e.type === 'DIMENSION' && e.kota && !e.papir);
  const rasturene = o.rasturene || [];
  if (!kote.length && !rasturene.length && !o.obavezne) return null;
  const potrebne = potrebneKote(telo).map((p) => ({ ...p, ispunjeno: false }));
  const nevezane = [], lazne = [], dobre = [];
  let neocenjene = 0;
  for (const e of kote) {
    const m = meraKote(e);
    if (m === null) { neocenjene++; continue; }
    const z = zamenaTeksta(e.text);
    const opis = { vrsta: VRSTE[e.kota.vrsta], mera: zaok(m), sloj: e.layer, ...(z ? { tekst: z.tekst } : {}) };
    if (!vezana(e, kontura)) { nevezane.push(opis); continue; }
    if (z && z.broj !== null && Math.abs(z.broj - m) > TOL) { lazne.push(opis); continue; }
    dobre.push({ vrsta: e.kota.vrsta, mera: m, precnik: !!(z && z.precnik), zakos: oznakaZakosenja(e.text), e });
  }
  const linijske = dobre.filter((d) => d.vrsta <= 1 && !d.precnik);
  // svaka dobra kota ispunjava najvise jednu potrebu; Ø se prihvata i kao linearna kota sa znakom precnika.
  // F77: prvi prolaz vezuje kotu sa oznakom zakosenja (…x45°) za krak zakosenja, a ostale kote za ostale potrebe;
  // drugi prolaz je slobodan. Bez toga kota "2x15x45°" popuni visinu 15 kad su krak i visina iste mere.
  const zakosP = (p) => /x45°$/.test(p.oznaka);
  for (const strogo of [true, false]) for (const p of potrebne) {
    if (p.ispunjeno) continue;
    const i = dobre.findIndex((d) => Math.abs(d.mera - p.vrednost) <= TOL && (p.vrste.includes(d.vrsta) || (p.precnik && d.precnik && d.vrsta <= 1))
      && (!strogo || d.zakos === zakosP(p)));
    if (i >= 0) { p.ispunjeno = true; dobre.splice(i, 1); }
  }
  const ispunjeno = potrebne.filter((p) => p.ispunjeno).length;
  const greske = [];
  const nema = potrebne.filter((p) => !p.ispunjeno).map((p) => (p.vrste.includes(0) && !/x45°$/.test(p.oznaka) ? `${p.oznaka} ${p.vrednost}` : p.oznaka));
  if (nema.length) greske.push('nedostaje kota: ' + nema.join(', '));
  for (const n of nevezane) greske.push(`kota ${n.mera} (${n.vrsta}) nije vezana za crtez: pocetak pomocne linije nije na ivici, temenu ni centru (OSNAP)`);
  for (const l of lazne) greske.push(`kota ${l.mera} ima prepisan tekst "${l.tekst}" koji nije izmerena vrednost`);
  if (rasturene.length) greske.push(`${rasturene.length} kota je rasturena (EXPLODE): to su linije i tekst, ne kota; vrati UNDO ili kotiraj ponovo`);
  // lanac unutrasnjih mera: preporuke, poeni ostaju isti
  const preporuke = [];
  let lanac = null;
  if (o.raspored && kote.length) {
    const E = P.opseg(telo);
    const ivice = linijske.map((d) => { const k = kotaUTelu(d.e, o.raspored, E); return k && { ...k, mera: d.mera, pomocna: pomocnaKota(d.e.text) }; }).filter(Boolean);
    lanac = lanacMera(telo, ivice);
    const poOsi = (lista, f) => OSE.map((osa) => lista.filter((x) => x.osa === osa)).filter((l) => l.length).forEach(f);
    if (lanac.neodredjeni.length) preporuke.push('odredi polozaj: ' + lanac.neodredjeni.map((n) => `${n.osa} ${n.mesto} (${n.sta})`).join(', ')
      + ': nijedna kota ga ne vezuje za ivicu ni za drugu kotiranu meru (kotiraj u lancu ili od baze)');
    poOsi(lanac.zatvoreni, (l) => preporuke.push(`zatvoren lanac po ${l[0].osa}: kota ${l.map((x) => x.mera).join(', ')} sledi iz ostalih; izostavi je ili je stavi u zagradu kao pomocnu`));
    poOsi(lanac.dvostruke, (l) => preporuke.push(`dvostruka kota po ${l[0].osa}: ${l.map((x) => x.mera).join(', ')} je vec kotirana; svaka mera se kotira jednom`));
  }
  if (neocenjene) greske.push(`${neocenjene} kota (ugaona ili ordinata) se ne ocenjuje`);
  return {
    poeni: Math.round((100 * ispunjeno) / (potrebne.length + nevezane.length + lazne.length + rasturene.length)),
    kota: kote.length,
    potrebne: potrebne.map(({ oznaka, vrednost, ispunjeno: i }) => ({ oznaka, vrednost: zaok(vrednost), ispunjeno: i })),
    nevezane, lazne, rasturene: rasturene.map((k) => ({ mera: k.mera })), neocenjene, greske, preporuke, lanac,
  };
}

module.exports = { oceniKote, potrebneKote, meraKote, zamenaTeksta, oznakaZakosenja, naGeometriji, cvoroviOse, kotaUTelu, lanacMera, simetricno, pomocnaKota, TOL };
