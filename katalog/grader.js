'use strict';
/**
 * cad-lab / katalog / grader.js
 * Auto-provera precrtanih pogleda. Student moze da crta pogled bilo gde na listu:
 * pogled se poravnava po donjem levom uglu svog okvira (min x, min y svih linija pogleda).
 * Kolinearne i preklopljene duzi se spajaju, pa redosled i deljenje linija nisu bitni.
 * Ocena po pogledu i tipu linije: pokrivena duzina ocekivanih linija i visak.
 * Krugovi i lukovi (pogled.lukovi.vidljive|nevidljive) ocenjuju se isto, po duzini luka:
 * grupisu se po krugu (centar i poluprecnik), uglovni intervali se spajaju, pa krug moze biti
 * nacrtan i iz vise lukova. Okvir pogleda odredjuju linije (lukovi samo u pogledu bez linija).
 * Ose (pogled.ose, sloj OSE, crta-tacka) su treci tip linije: ocekivana osa je najmanji trazeni
 * prepust van konture; osa duza do OSA_SLOBODNO mm na svakom kraju nije visak. Ose ne ulaze u okvir
 * pogleda (prepust je slobodan, pa ne sme da pomera pogled). Krug ili luk na sloju OSE je visak.
 */

const TOL = 0.05; // mm
const OSA_SLOBODNO = 3; // mm: osa sme da bude duza od ocekivane za ovoliko na svakom kraju
const TIPOVI = ['vidljive', 'nevidljive', 'ose'];

/** Grupe sa intervalima produzenim za d na oba kraja (dozvoljen prepust ose). */
const produzi = (grupe, d) => grupe.map((g) => ({ ...g, iv: g.iv.map(([a, b]) => [a - d, b + d]) }));

function kljucPrave(s) {
  let dx = s.x2 - s.x1, dy = s.y2 - s.y1;
  const L = Math.hypot(dx, dy);
  if (L < TOL) return null;
  dx /= L; dy /= L;
  if (dx < -1e-9 || (Math.abs(dx) < 1e-9 && dy < 0)) { dx = -dx; dy = -dy; }
  const off = -dy * s.x1 + dx * s.y1; // rastojanje prave od koordinatnog pocetka
  const t1 = dx * s.x1 + dy * s.y1, t2 = dx * s.x2 + dy * s.y2;
  return { dx, dy, off, a: Math.min(t1, t2), b: Math.max(t1, t2) };
}

/** Grupise duzi po pravoj i spaja intervale. */
function normalizuj(segs) {
  const grupe = [];
  for (const s of segs) {
    const k = kljucPrave(s);
    if (!k) continue;
    let g = grupe.find((q) => Math.abs(q.dx - k.dx) < 1e-6 && Math.abs(q.dy - k.dy) < 1e-6 && Math.abs(q.off - k.off) < TOL);
    if (!g) { g = { dx: k.dx, dy: k.dy, off: k.off, iv: [] }; grupe.push(g); }
    g.iv.push([k.a, k.b]);
  }
  for (const g of grupe) {
    g.iv.sort((p, q) => p[0] - q[0]);
    const m = [];
    for (const iv of g.iv) {
      if (m.length && iv[0] <= m[m.length - 1][1] + TOL) m[m.length - 1][1] = Math.max(m[m.length - 1][1], iv[1]);
      else m.push(iv.slice());
    }
    g.iv = m;
  }
  return grupe;
}

function duzina(grupe) { return grupe.reduce((s, g) => s + g.iv.reduce((t, [a, b]) => t + b - a, 0), 0); }

/** Duzina dela grupa A koja NIJE pokrivena grupama B (+ lista nepokrivenih komada). */
function nepokriveno(A, B) {
  let L = 0; const komadi = [];
  for (const g of A) {
    const h = B.find((q) => Math.abs(q.dx - g.dx) < 1e-6 && Math.abs(q.dy - g.dy) < 1e-6 && Math.abs(q.off - g.off) < TOL);
    for (const [a, b] of g.iv) {
      let ostatak = [[a, b]];
      if (h) for (const [c, d] of h.iv) {
        const n = [];
        for (const [p, q] of ostatak) {
          if (d < p - TOL || c > q + TOL) { n.push([p, q]); continue; }
          if (c > p + TOL) n.push([p, c]);
          if (d < q - TOL) n.push([d, q]);
        }
        ostatak = n;
      }
      for (const [p, q] of ostatak) {
        if (q - p <= TOL) continue;
        L += q - p;
        const x = (t) => ({ x: g.dx * t - g.dy * g.off, y: g.dy * t + g.dx * g.off });
        const P1 = x(p), P2 = x(q);
        komadi.push({ x1: +P1.x.toFixed(3), y1: +P1.y.toFixed(3), x2: +P2.x.toFixed(3), y2: +P2.y.toFixed(3) });
      }
    }
  }
  return { L, komadi };
}

// ------------------------------------------------------------ krugovi i lukovi
// Luk: { cx, cy, r, a, b } u radijanima, CCW od a do b; bez a i b (ili a === b) je pun krug.
const PUN = Math.PI * 2;
const normUgao = (u) => ((u % PUN) + PUN) % PUN;
function raspon(l) {
  if (typeof l.a !== 'number' || typeof l.b !== 'number') return PUN;
  let s = l.b - l.a;
  while (s <= 1e-9) s += PUN;
  return Math.min(s, PUN);
}
/** Uglovni intervali luka unutar [0, 2pi] (luk preko 0 se deli na dva). */
function intervaliLuka(l) {
  const s = raspon(l);
  if (s >= PUN - 1e-9) return [[0, PUN]];
  const a = normUgao(l.a || 0), b = a + s;
  return b <= PUN ? [[a, b]] : [[a, PUN], [0, b - PUN]];
}
/** Grupise lukove po krugu i spaja uglovne intervale (tolerancija TOL po obimu). */
function normalizujLukove(lukovi) {
  const grupe = [];
  for (const l of lukovi || []) {
    if (!l || !(l.r > TOL)) continue;
    let g = grupe.find((q) => Math.hypot(q.cx - l.cx, q.cy - l.cy) < TOL && Math.abs(q.r - l.r) < TOL);
    if (!g) { g = { cx: l.cx, cy: l.cy, r: l.r, iv: [] }; grupe.push(g); }
    g.iv.push(...intervaliLuka(l));
  }
  for (const g of grupe) {
    const tu = TOL / g.r;
    g.iv.sort((p, q) => p[0] - q[0]);
    const m = [];
    for (const iv of g.iv) {
      if (m.length && iv[0] <= m[m.length - 1][1] + tu) m[m.length - 1][1] = Math.max(m[m.length - 1][1], iv[1]);
      else m.push(iv.slice());
    }
    g.iv = m;
  }
  return grupe;
}
const duzinaLukova = (grupe) => grupe.reduce((s, g) => s + g.iv.reduce((t, [a, b]) => t + (b - a) * g.r, 0), 0);
const stepeni = (u) => +(u * 180 / Math.PI).toFixed(2);

/** Duzina lukova A koja NIJE pokrivena lukovima B (+ nepokriveni komadi, uglovi u stepenima). */
function nepokrivenoLukovi(A, B) {
  let L = 0; const komadi = [];
  for (const g of A) {
    const h = B.find((q) => Math.hypot(q.cx - g.cx, q.cy - g.cy) < TOL && Math.abs(q.r - g.r) < TOL);
    const tu = TOL / g.r;
    let ostatak = g.iv.map((iv) => iv.slice());
    if (h) for (const [c, d] of h.iv) {
      const n = [];
      for (const [p, q] of ostatak) {
        if (d < p - tu || c > q + tu) { n.push([p, q]); continue; }
        if (c > p + tu) n.push([p, c]);
        if (d < q - tu) n.push([d, q]);
      }
      ostatak = n;
    }
    ostatak = ostatak.filter(([p, q]) => (q - p) * g.r > TOL);
    // komad koji prelazi ugao 0 prijavljuje se kao jedan luk
    if (ostatak.length > 1 && ostatak[0][0] < tu && ostatak[ostatak.length - 1][1] > PUN - tu) {
      const prvi = ostatak.shift(); ostatak[ostatak.length - 1] = [ostatak[ostatak.length - 1][0], prvi[1] + PUN];
    }
    for (const [p, q] of ostatak) {
      L += (q - p) * g.r;
      komadi.push({ cx: +g.cx.toFixed(3), cy: +g.cy.toFixed(3), r: +g.r.toFixed(3), od: stepeni(normUgao(p)), do: stepeni(q - p >= PUN - tu ? PUN : normUgao(q) || PUN) });
    }
  }
  return { L, komadi };
}

/** Tacke koje odredjuju okvir luka: krajevi i kvadranti koji leze na luku. */
function tackeLuka(l) {
  const out = [];
  for (const [a, b] of intervaliLuka(l)) {
    for (const u of [a, b, Math.PI / 2, Math.PI, 1.5 * Math.PI]) if (u >= a - 1e-12 && u <= b + 1e-12) out.push({ x: l.cx + l.r * Math.cos(u), y: l.cy + l.r * Math.sin(u) });
  }
  return out;
}

/**
 * Donji levi ugao pogleda. Okvir odredjuju linije; lukovi samo kad pogled nema nijednu liniju
 * (npr. pogled valjka odozgo je sam krug). Tako suvisan krug van pogleda kosta svoju duzinu,
 * a ne pomera ceo pogled. Isto pravilo vazi za ocekivani i predati pogled.
 */
function okvirMin(segs, lukovi) {
  let mx = Infinity, my = Infinity;
  for (const s of segs) { mx = Math.min(mx, s.x1, s.x2); my = Math.min(my, s.y1, s.y2); }
  if (!segs.length) for (const l of lukovi || []) for (const p of tackeLuka(l)) { mx = Math.min(mx, p.x); my = Math.min(my, p.y); }
  return { x: isFinite(mx) ? mx : 0, y: isFinite(my) ? my : 0 };
}
/** Spoljne mere pogleda (sirina i visina u mm): vidljive i nevidljive linije i lukovi; ose ne ulaze (slobodan prepust). */
function merePogleda(pogled) {
  if (!pogled) return null;
  let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
  const dodaj = (x, y) => { if (x < minx) minx = x; if (y < miny) miny = y; if (x > maxx) maxx = x; if (y > maxy) maxy = y; };
  for (const s of [...(pogled.vidljive || []), ...(pogled.nevidljive || [])]) { dodaj(s.x1, s.y1); dodaj(s.x2, s.y2); }
  for (const l of sviLukovi(pogled)) for (const p of tackeLuka(l)) dodaj(p.x, p.y);
  if (!isFinite(minx)) return null;
  return { sirina: +(maxx - minx).toFixed(1), visina: +(maxy - miny).toFixed(1) };
}
const pomeri = (segs, o) => segs.map((s) => ({ x1: s.x1 - o.x, y1: s.y1 - o.y, x2: s.x2 - o.x, y2: s.y2 - o.y }));
const pomeriLukove = (lukovi, o) => (lukovi || []).map((l) => ({ ...l, cx: l.cx - o.x, cy: l.cy - o.y }));
const lukoviTipa = (pogled, tip) => (pogled && pogled.lukovi && pogled.lukovi[tip]) || [];
const sviLukovi = (pogled) => [...lukoviTipa(pogled, 'vidljive'), ...lukoviTipa(pogled, 'nevidljive')];

/**
 * ocekivano: { nacrt:{vidljive,nevidljive,ose?,lukovi?:{vidljive,nevidljive,ose?}}, tlocrt:{...}, bokocrt:{...} }
 * predato:   isti oblik, koordinate bilo gde. I ocekivani i predati pogled se poravnavaju po svom okviru
 *            (za pogled iz samih linija sa okvirom u 0,0 to je isto kao ranije).
 * Komadi lukova u nedostaje/suvisno imaju oblik { cx, cy, r, od, do } (stepeni, CCW).
 */
function oceni(ocekivano, predato) {
  const pogledi = {};
  let ukupno = 0, pogodjeno = 0, visak = 0;
  for (const ime of ['nacrt', 'tlocrt', 'bokocrt']) {
    const e = ocekivano[ime], p = predato[ime] || { vidljive: [], nevidljive: [] };
    const o = okvirMin([...(p.vidljive || []), ...(p.nevidljive || [])], sviLukovi(p));
    const oe = okvirMin([...(e.vidljive || []), ...(e.nevidljive || [])], sviLukovi(e));
    const r = {};
    for (const tip of TIPOVI) {
      const E = normalizuj(pomeri(e[tip] || [], oe)), S = normalizuj(pomeri(p[tip] || [], o));
      const EL = normalizujLukove(pomeriLukove(lukoviTipa(e, tip), oe)), SL = normalizujLukove(pomeriLukove(lukoviTipa(p, tip), o));
      const nedostaje = nepokriveno(E, S), suvisno = nepokriveno(S, tip === 'ose' ? produzi(E, OSA_SLOBODNO) : E);
      const nedostajeL = nepokrivenoLukovi(EL, SL), suvisnoL = nepokrivenoLukovi(SL, EL);
      const LE = duzina(E) + duzinaLukova(EL);
      r[tip] = { ocekivano: +LE.toFixed(2), nedostaje: [...nedostaje.komadi, ...nedostajeL.komadi], suvisno: [...suvisno.komadi, ...suvisnoL.komadi] };
      ukupno += LE; pogodjeno += LE - nedostaje.L - nedostajeL.L; visak += suvisno.L + suvisnoL.L;
    }
    r.tacno = TIPOVI.every((tip) => !r[tip].nedostaje.length && !r[tip].suvisno.length);
    // pomak: donji levi ugao PREDATOG pogleda; komad + pomak = mesto na crtezu studenta (pregled razlike)
    r.pomak = { x: o.x, y: o.y };
    r.prazan = !TIPOVI.some((tip) => (p[tip] || []).length || lukoviTipa(p, tip).length);
    r.mere = { ocekivano: merePogleda(e), predato: merePogleda(p) };
    pogledi[ime] = r;
  }
  const pokrivenost = ukupno ? pogodjeno / ukupno : 1;
  const kazna = ukupno ? Math.min(1, visak / ukupno) : 0;
  const poeni = Math.max(0, Math.round(100 * (pokrivenost - kazna)));
  return { tacno: Object.values(pogledi).every((v) => v.tacno), poeni, pokrivenost: +pokrivenost.toFixed(4), visak: +visak.toFixed(2), pogledi };
}

/**
 * Razlika ocene na crtezu studenta: komadi nedostaje/suvisno vraceni iz poravnatog okvira u koordinate crteza.
 * Duz: { pogled, tip, vrsta, x1, y1, x2, y2 }; luk: { pogled, tip, vrsta, cx, cy, r, od, do } (stepeni, CCW).
 * vrsta: 'nedostaje' | 'visak'. Pogled koji student nije ni poceo (prazan) nema mesto na crtezu:
 * njegovi komadi se ne vracaju, a ime ide u `prazni` (pregled pise "ceo pogled nedostaje").
 */
function razlikaNaCrtezu(rez) {
  const komadi = [], prazni = [];
  const r3 = (v) => +v.toFixed(3);
  for (const ime of ['nacrt', 'tlocrt', 'bokocrt']) {
    const q = rez && rez.pogledi && rez.pogledi[ime];
    if (!q) continue;
    if (q.prazan) { if (!q.tacno) prazni.push(ime); continue; }
    const o = q.pomak || { x: 0, y: 0 };
    for (const tip of TIPOVI) {
      for (const [vrsta, niz] of [['nedostaje', q[tip].nedostaje], ['visak', q[tip].suvisno]]) for (const k of niz) {
        komadi.push('cx' in k ? { pogled: ime, tip, vrsta, cx: r3(k.cx + o.x), cy: r3(k.cy + o.y), r: k.r, od: k.od, do: k.do }
          : { pogled: ime, tip, vrsta, x1: r3(k.x1 + o.x), y1: r3(k.y1 + o.y), x2: r3(k.x2 + o.x), y2: r3(k.y2 + o.y) });
      }
    }
  }
  return { komadi, prazni };
}

// ------------------------------------------------------------ F50: tacan oblik na pogresnom sloju, koraci vezbe
/** Komad luka iz ocene ({ cx, cy, r, od, do } u stepenima) nazad u luk za normalizujLukove (radijani). */
const lukIzKomada = (k) => ({ cx: k.cx, cy: k.cy, r: k.r, a: k.od * Math.PI / 180, b: k.do * Math.PI / 180 });
/** Deo grupa A koji JESTE pokriven grupama B: { L, komadi }. */
function pokriveno(A, B) {
  const van = nepokriveno(A, B);
  const unutra = nepokriveno(A, normalizuj(van.komadi));
  return { L: duzina(A) - van.L, komadi: unutra.komadi };
}
function pokrivenoLukovi(A, B) {
  const van = nepokrivenoLukovi(A, B);
  const unutra = nepokrivenoLukovi(A, normalizujLukove(van.komadi.map(lukIzKomada)));
  return { L: duzinaLukova(A) - van.L, komadi: unutra.komadi };
}
const PRAG_SLOJA = 0.5; // jedinica crteza: kraci komad se ne prijavljuje kao pogresan sloj

/**
 * Ono sto je nacrtano na pravom mestu, a na pogresnom sloju (vidljive / nevidljive / ose).
 * Ocena (oceni) se ne menja: ovo je samo objasnjenje za studenta i oznaka na platnu.
 * Kad pogled nema nijednu konturnu liniju ni luk (sve je, recimo, na sloju OSE), oceni ga poravnava u 0,0;
 * ovde se tada poravnava po okviru svih linija pogleda, pa se oblik ipak prepozna (redovnoPoravnanje = false).
 * Vraca { ima, pogledi: { ime: { pomak, redovnoPoravnanje, samoSloj, stavke: [{ treba, jeste, duzina, komadi }] } } }.
 * Komadi su u poravnatom okviru (komad + pomak = mesto na crtezu studenta), lukovi kao { cx, cy, r, od, do }.
 * samoSloj: posle prebacivanja na pravi sloj u tom pogledu vise nista ne nedostaje.
 */
function pogresanSloj(ocekivano, predato) {
  const pogledi = {};
  for (const ime of ['nacrt', 'tlocrt', 'bokocrt']) {
    const e = ocekivano && ocekivano[ime], p = predato && predato[ime];
    if (!e || !p) continue;
    const sveLinije = TIPOVI.flatMap((t) => p[t] || []), sviL = TIPOVI.flatMap((t) => lukoviTipa(p, t));
    if (!sveLinije.length && !sviL.length) continue;
    const kontura = [...(p.vidljive || []), ...(p.nevidljive || [])];
    const redovno = kontura.length > 0 || sviLukovi(p).length > 0;
    const o = redovno ? okvirMin(kontura, sviLukovi(p)) : okvirMin(sveLinije, sviL);
    const oe = okvirMin([...(e.vidljive || []), ...(e.nevidljive || [])], sviLukovi(e));
    const stavke = [];
    let fali = 0, objasnjeno = 0;
    for (const treba of TIPOVI) {
      const E = normalizuj(pomeri(e[treba] || [], oe)), EL = normalizujLukove(pomeriLukove(lukoviTipa(e, treba), oe));
      // ocekivano na sloju "treba" koje student na tom sloju nema
      const F = normalizuj(nepokriveno(E, normalizuj(pomeri(p[treba] || [], o))).komadi);
      const FL = normalizujLukove(nepokrivenoLukovi(EL, normalizujLukove(pomeriLukove(lukoviTipa(p, treba), o))).komadi.map(lukIzKomada));
      fali += duzina(F) + duzinaLukova(FL);
      for (const jeste of TIPOVI) {
        if (jeste === treba) continue;
        const a = pokriveno(F, normalizuj(pomeri(p[jeste] || [], o)));
        const b = pokrivenoLukovi(FL, normalizujLukove(pomeriLukove(lukoviTipa(p, jeste), o)));
        const L = a.L + b.L;
        if (L < PRAG_SLOJA) continue;
        objasnjeno += L;
        stavke.push({ treba, jeste, duzina: +L.toFixed(2), komadi: [...a.komadi, ...b.komadi] });
      }
    }
    if (stavke.length) pogledi[ime] = { pomak: { x: o.x, y: o.y }, redovnoPoravnanje: redovno, samoSloj: fali - objasnjeno < PRAG_SLOJA, stavke };
  }
  return { ima: Object.keys(pogledi).length > 0, pogledi };
}

/**
 * Da li je deo ocekivanog pogleda nacrtan (kvacica uz korak vezbe u panelu Zadatak).
 * e: ocekivani pogled; q: rez.pogledi[ime] iz oceni(); deo: { tip?: 'vidljive', linije: [indeksi u e[tip]], lukovi: [indeksi u e.lukovi[tip]] }.
 */
function deoNacrtan(e, q, deo) {
  if (!e || !q || q.prazan || !deo) return false;
  const tip = deo.tip || 'vidljive';
  const oe = okvirMin([...(e.vidljive || []), ...(e.nevidljive || [])], sviLukovi(e));
  const fali = (q[tip] && q[tip].nedostaje) || [];
  const D = normalizuj(pomeri((deo.linije || []).map((i) => (e[tip] || [])[i]).filter(Boolean), oe));
  if (pokriveno(D, normalizuj(fali.filter((k) => !('cx' in k)))).L > TOL) return false;
  const DL = normalizujLukove(pomeriLukove((deo.lukovi || []).map((i) => lukoviTipa(e, tip)[i]).filter(Boolean), oe));
  return pokrivenoLukovi(DL, normalizujLukove(fali.filter((k) => 'cx' in k).map(lukIzKomada))).L <= TOL;
}

/** Broj ocekivanih komada tipa u pogledu posle spajanja kolinearnih duzi (za opis koraka): { linija, krugova, lukova }. */
function brojKomada(e, tip) {
  const linija = normalizuj((e && e[tip]) || []).reduce((n, g) => n + g.iv.length, 0);
  const L = lukoviTipa(e, tip), krugova = L.filter((l) => raspon(l) >= PUN - 1e-9).length;
  return { linija, krugova, lukova: L.length - krugova };
}

module.exports = { oceni, razlikaNaCrtezu, merePogleda, normalizuj, nepokriveno, normalizujLukove, nepokrivenoLukovi, pogresanSloj, deoNacrtan, brojKomada, TOL, OSA_SLOBODNO, TIPOVI };
