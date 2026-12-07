'use strict';
/**
 * cad-lab / katalog / projekcije.js
 * Ortogonalne projekcije (ISO 5456-2, metoda E — prvi ugao) za tela sastavljena od
 * pravougaonih celija (voxel mreza sa nejednakim korakom po osama).
 *
 * Telo: { dx:[..], dy:[..], dz:[..], slojevi:[ [red_y0, red_y1, ...] po z odozdo ] }
 *   - x udesno, y u dubinu (y=0 je PREDNJA strana), z nagore
 *   - slojevi[k][j][i] === '#' znaci da je celija (i,j,k) puna
 * Pogledi (metoda E): nacrt (spreda), tlocrt (odozgo, ide ISPOD nacrta),
 *   bokocrt (pogled s leva, ide DESNO od nacrta).
 * Izlaz po pogledu: { vidljive:[seg], nevidljive:[seg], sirina, visina } u lokalnim
 *   koordinatama pogleda (donji levi ugao okvira pogleda je 0,0). seg = {x1,y1,x2,y2}.
 * Uspravni valjci i prolazne rupe (telo.valjci, osa z): vidi dodajValjke() ispod. Kose povrsi i
 * vodoravne rupe nisu u ovom motoru. Bez zavisnosti.
 */

/** Nazivi pogleda koje student vidi (F41). Kljucevi nacrt/tlocrt/bokocrt ostaju u crtezima i predajama. */
const NAZIVI_POGLEDA = Object.freeze({ nacrt: 'Prednji izgled', tlocrt: 'Osnova', bokocrt: 'Bočni izgled' });
const POGLEDI = {
  // u, v: ose crteza; w: dubina (indeks 0 = najblize posmatracu)
  nacrt: { u: { osa: 'x', obrni: false }, v: { osa: 'z', obrni: false }, w: { osa: 'y', obrni: false } },
  tlocrt: { u: { osa: 'x', obrni: false }, v: { osa: 'y', obrni: false }, w: { osa: 'z', obrni: true } },
  bokocrt: { u: { osa: 'y', obrni: true }, v: { osa: 'z', obrni: false }, w: { osa: 'x', obrni: false } },
};

function proveriTelo(t) {
  const nx = t.dx.length, ny = t.dy.length, nz = t.dz.length;
  if (t.slojevi.length !== nz) throw new Error(`slojeva ${t.slojevi.length}, ocekivano nz=${nz}`);
  t.slojevi.forEach((s, k) => {
    if (s.length !== ny) throw new Error(`sloj ${k}: redova ${s.length}, ocekivano ny=${ny}`);
    s.forEach((r, j) => { if (r.length !== nx) throw new Error(`sloj ${k} red ${j}: duzina ${r.length}, ocekivano nx=${nx}`); });
  });
  for (const a of ['dx', 'dy', 'dz']) t[a].forEach((d) => { if (!(d > 0)) throw new Error(`${a}: korak mora biti > 0`); });
}

function pun(t, i, j, k) {
  if (i < 0 || j < 0 || k < 0 || k >= t.slojevi.length) return false;
  const s = t.slojevi[k];
  if (j >= s.length || i >= s[j].length) return false;
  return s[j][i] === '#';
}

function kum(arr) { const o = [0]; for (const d of arr) o.push(o[o.length - 1] + d); return o; }

/** Projekcija tela na jedan pogled. */
function projektuj(t, imePogleda) {
  proveriTelo(t);
  const kocke = projektujKocke(t, imePogleda);
  return (t.valjci && t.valjci.length) || (t.uglovi && t.uglovi.length) ? dodajValjke(t, imePogleda, kocke) : kocke;
}

/** Projekcija samih celija (bez valjaka). */
function projektujKocke(t, imePogleda) {
  const P = POGLEDI[imePogleda];
  if (!P) throw new Error('nepoznat pogled: ' + imePogleda);
  const korak = { x: t.dx, y: t.dy, z: t.dz };
  const n = { x: t.dx.length, y: t.dy.length, z: t.dz.length };
  const nu = n[P.u.osa], nv = n[P.v.osa], nw = n[P.w.osa];
  const idx = (o, k) => (o.obrni ? n[o.osa] - 1 - k : k);
  const red = (o) => (o.obrni ? korak[o.osa].slice().reverse() : korak[o.osa]);
  const U = kum(red(P.u)), Vv = kum(red(P.v));
  // occ(u,v,w) u prostoru pogleda
  const occ = (u, v, w) => {
    if (u < 0 || v < 0 || w < 0 || u >= nu || v >= nv || w >= nw) return false;
    const c = {}; c[P.u.osa] = idx(P.u, u); c[P.v.osa] = idx(P.v, v); c[P.w.osa] = idx(P.w, w);
    return pun(t, c.x, c.y, c.z);
  };
  const jeIvica = (a, b, c, d) => { // a=(-,w-1) b=(+,w-1) c=(-,w) d=(+,w)
    const s = a + b + c + d;
    if (s === 1 || s === 3) return true;
    if (s === 2) return (a && d) || (b && c); // dijagonalno
    return false;
  };
  // status linije na granici B izmedju kolona B-1 i B, u celiji poprecne ose P: 2 vidljiva, 1 nevidljiva, 0 nema
  const status = (B, Pc, uzU) => {
    const o = uzU ? (q, w) => occ(q, Pc, w) : (q, w) => occ(Pc, q, w);
    let st = 0, zaklonjeno = false;
    for (let w = 0; w <= nw; w++) {
      if (w > 0 && (o(B - 1, w - 1) || o(B, w - 1))) zaklonjeno = true;
      if (jeIvica(+o(B - 1, w - 1), +o(B, w - 1), +o(B - 1, w), +o(B, w))) {
        if (!zaklonjeno) return 2;
        st = 1;
      }
    }
    return st;
  };
  const vidljive = [], nevidljive = [];
  const spoji = (lista, fn) => { // fn(start,end) dodaje segment
    let s = null, tip = 0;
    lista.forEach((st, p) => {
      if (st !== tip) { if (tip) fn(tip, s, p); s = p; tip = st; }
    });
    if (tip) fn(tip, s, lista.length);
  };
  // vertikalne linije (granice po u)
  for (let B = 0; B <= nu; B++) {
    const l = []; for (let p = 0; p < nv; p++) l.push(status(B, p, true));
    spoji(l, (tip, a, b) => (tip === 2 ? vidljive : nevidljive).push({ x1: U[B], y1: Vv[a], x2: U[B], y2: Vv[b] }));
  }
  // horizontalne linije (granice po v)
  for (let B = 0; B <= nv; B++) {
    const l = []; for (let p = 0; p < nu; p++) l.push(status(B, p, false));
    spoji(l, (tip, a, b) => (tip === 2 ? vidljive : nevidljive).push({ x1: U[a], y1: Vv[B], x2: U[b], y2: Vv[B] }));
  }
  return { vidljive, nevidljive, sirina: U[nu], visina: Vv[nv] };
}

// ---- uspravni valjci i prolazne rupe ---------------------------------------
/*
 * telo.valjci: [{ tip: 'valjak' | 'rupa', x, y, r, z0, z1 }] (osa je uspravna, z; mere u mm).
 *  - valjak: puno telo; stoji na vrhu celija (z0 = visina celija) ili samostalno (telo bez celija).
 *  - rupa: prolazna; oduzima materijal celijama i valjcima; ceo zid rupe je u materijalu.
 * Tlocrt dobija krugove (pogled.lukovi.{vidljive,nevidljive} = [{ cx, cy, r }]), a nacrt i bokocrt
 * konturne izvodnice i ivice osnova kao duzi. Vidljivost svake nove ivice racuna se zrakom kroz
 * telo: ivica je nevidljiva kad je ispred nje materijal sa obe njene strane. Telo za koje ovaj
 * postupak ne bi bio tacan (valjak ispod vrha celija, rupa koja izbija u stranu ili nije prolazna,
 * ivica celija ispod kruga) se odbija greskom, umesto da da pogresan crtez.
 * Ose (pogled.ose = [seg], sloj OSE, crta-tacka): svaki valjak i rupa imaju osu. Valjci sa istom
 * osom (npr. caura: valjak i rupa) dele jednu osu preko celog svog raspona visine. Tlocrt dobija
 * krst kroz centar (vodoravna i uspravna osa preko najveceg kruga), nacrt i bokocrt uspravnu osu.
 * Osa prelazi konturu za OSA_PREPUST mm; to je najmanji trazeni prepust, a ocenjivac bez kazne
 * prima jos do grader.OSA_SLOBODNO mm (ukupno 2-5 mm, kao u crtackoj praksi).
 */
const EPS_U = 1e-6, EPS_W = 1e-4;
const OSA_PREPUST = 2;
const zbir = (a) => a.reduce((s, d) => s + d, 0);
const normUg = (u) => ((u % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);

/** Spoljne mere tela (celije + valjci). */
function opseg(t) {
  const E = { x: zbir(t.dx), y: zbir(t.dy), z: zbir(t.dz) };
  for (const c of t.valjci || []) if (c.tip === 'valjak') { E.x = Math.max(E.x, c.x + c.r); E.y = Math.max(E.y, c.y + c.r); E.z = Math.max(E.z, c.z1); }
  return E;
}

/** Indeks celije koja strogo sadrzi vrednost (K je rastuci niz granica), inace -1. */
function celija(K, val) {
  for (let i = 0; i + 1 < K.length; i++) if (val > K[i] && val < K[i + 1]) return i;
  return -1;
}
const uValjku = (c, x, y, z) => z > c.z0 && z < c.z1 && (x - c.x) ** 2 + (y - c.y) ** 2 < c.r * c.r;

/** Da li je tacka (svet) u materijalu. bezRupa: rupe se ne oduzimaju. */
function materijal(t, K, x, y, z, bezRupa) {
  const i = celija(K.x, x), j = celija(K.y, y), k = celija(K.z, z);
  let m = i >= 0 && j >= 0 && k >= 0 && pun(t, i, j, k) && !(K.U && odsecen(K.U, x, y));
  if (!m) m = t.valjci.some((c) => c.tip === 'valjak' && uValjku(c, x, y, z));
  if (m && !bezRupa) m = !t.valjci.some((c) => c.tip === 'rupa' && uValjku(c, x, y, z));
  return m;
}

// ---- zaobljene i zakosene uspravne ivice (FILLET / CHAMFER u tlocrtu) -------
/*
 * telo.uglovi: [{ ugao: 'PL' | 'PD' | 'ZL' | 'ZD', tip: 'zaobli' | 'zakosi', r }]
 *  P/Z = prednji (y = 0) / zadnji (y = Y), L/D = levi (x = 0) / desni (x = X) spoljni ugao tela.
 *  zaobli: cetvrtina kruga poluprecnika r (FILLET R), zakosi: rez pod 45 stepeni, r x r (CHAMFER r,r).
 * Ivica ide kroz celu visinu tela, pa stub celija u uglu mora biti pun u svim slojevima.
 * Tlocrt: kontura ugla je luk ili kosa duz. Nacrt i bokocrt: zakosenje daje dve uspravne ivice
 * (prava ivica izmedju ravni), vidljivost zrakom kroz telo kao za valjke. Zaobljenje u nacrtu i
 * bokocrtu nema svoju liniju: prelaz luka u ravan je tangentan i po crtackoj praksi se ne crta
 * punom linijom; obris ostaje na spoljnoj ivici tela.
 */
const UGLOVI = { PL: [0, 0], PD: [1, 0], ZL: [0, 1], ZD: [1, 1] };   // [na kraju x?, na kraju y?]

/** Uglovi u svetu: teme (X0, Y0), smer u telo (sx, sy), celija stuba (i, j). */
function ugloviSvet(t) {
  const X = zbir(t.dx), Y = zbir(t.dy);
  return (t.uglovi || []).map((u) => {
    const [ex, ey] = UGLOVI[u.ugao] || [];
    return { ...u, X0: ex ? X : 0, Y0: ey ? Y : 0, sx: ex ? -1 : 1, sy: ey ? -1 : 1, i: ex ? t.dx.length - 1 : 0, j: ey ? t.dy.length - 1 : 0 };
  });
}

/** Da li je tacka (x, y) u odsecenom delu nekog ugla. */
function odsecen(U, x, y) {
  for (const u of U) {
    const a = (x - u.X0) * u.sx, b = (y - u.Y0) * u.sy;
    if (a < -1e-12 || b < -1e-12 || a >= u.r || b >= u.r) continue;
    if (u.tip === 'zakosi' ? a + b < u.r : (u.r - a) ** 2 + (u.r - b) ** 2 > u.r * u.r) return true;
  }
  return false;
}

function proveriUglove(t, U) {
  const vidjen = new Set();
  for (const u of U) {
    const ime = `ugao ${u.ugao}`;
    if (!UGLOVI[u.ugao]) throw new Error('nepoznat ugao: ' + u.ugao + ' (PL, PD, ZL, ZD)');
    if (vidjen.has(u.ugao)) throw new Error(`${ime}: zadat dvaput`);
    vidjen.add(u.ugao);
    if (!['zaobli', 'zakosi'].includes(u.tip)) throw new Error(`${ime}: nepoznat tip ${u.tip} (zaobli, zakosi)`);
    if (typeof u.r !== 'number' || !(u.r > 0) || !isFinite(u.r)) throw new Error(`${ime}: r mora biti broj > 0`);
    if (!t.dx.length || !t.dy.length || !t.dz.length) throw new Error(`${ime}: telo bez celija nema uglove`);
    for (let k = 0; k < t.dz.length; k++) if (!pun(t, u.i, u.j, k)) throw new Error(`${ime}: stub celija u uglu nije pun kroz celu visinu`);
    // r ostaje u celiji ugla; dva ugla iste celije na istoj strani zajedno ne prelaze tu stranu
    for (const [d, c, ista, druga, n] of [[t.dx, t.dx[u.i], 'Y0', 'X0', 'sirinu'], [t.dy, t.dy[u.j], 'X0', 'Y0', 'dubinu']]) {
      if (d.length > 1 ? !(u.r < c) : u.r > c + 1e-9) throw new Error(`${ime}: r = ${u.r} premasuje ${n} celije ugla (${c})`);
      const drugi = U.find((q) => q !== u && q[ista] === u[ista] && q[druga] !== u[druga]);
      if (d.length === 1 && drugi && u.r + drugi.r > c + 1e-9) throw new Error(`${ime} i ugao ${drugi.ugao}: zajedno ${u.r + drugi.r} > ${c}`);
    }
  }
}

/** Granice zraka duz ose osa (x ili y) kroz tacku p: gde zrak ulazi u odseceni deo ugla ili izlazi iz njega. */
function graniceUglova(U, osa, p) {
  const h = osa === 'x' ? 'y' : 'x', out = [];
  for (const u of U) {
    const C0 = osa === 'x' ? u.X0 : u.Y0, s = osa === 'x' ? u.sx : u.sy;
    const H0 = h === 'x' ? u.X0 : u.Y0, sh = h === 'x' ? u.sx : u.sy;
    const b = (p[h] - H0) * sh;
    out.push(C0 + s * u.r);
    if (b < 0 || b >= u.r) continue;
    const a = u.tip === 'zakosi' ? u.r - b : u.r - Math.sqrt(Math.max(0, u.r * u.r - (u.r - b) ** 2));
    out.push(C0 + s * a);
  }
  return out;
}

function proveriValjke(t, K) {
  const Zc = zbir(t.dz), ima = Zc > 0, D = 0.01;
  const uglovi = Array.from({ length: 64 }, (_, i) => (i + 0.5) * Math.PI / 32);
  for (const c of t.valjci) {
    const ime = `${c.tip} (${c.x},${c.y}) r=${c.r}`;
    if (!['valjak', 'rupa'].includes(c.tip)) throw new Error('nepoznat tip valjka: ' + c.tip);
    for (const k of ['x', 'y', 'r', 'z0', 'z1']) if (typeof c[k] !== 'number' || !isFinite(c[k])) throw new Error(`${ime}: ${k} nije broj`);
    if (!(c.r > 0) || !(c.z1 > c.z0) || c.z0 < 0) throw new Error(`${ime}: mora biti r > 0 i 0 <= z0 < z1`);
    if (ima && (c.x - c.r < -1e-9 || c.y - c.r < -1e-9 || c.x + c.r > zbir(t.dx) + 1e-9 || c.y + c.r > zbir(t.dy) + 1e-9)) throw new Error(`${ime}: izlazi iz osnove tela`);
    if (c.tip === 'valjak') {
      if (ima ? Math.abs(c.z0 - Zc) > 1e-9 : c.z0 !== 0) throw new Error(`${ime}: valjak mora stajati na vrhu tela (z0 = ${Zc})`);
      if (ima) for (const u of [...uglovi, null]) {   // oslonac: ispod cele osnove valjka je materijal
        const x = u === null ? c.x : c.x + 0.98 * c.r * Math.cos(u), y = u === null ? c.y : c.y + 0.98 * c.r * Math.sin(u);
        if (!materijal(t, K, x, y, c.z0 - D, true)) throw new Error(`${ime}: valjak visi u vazduhu`);
      }
    } else {
      const zs = [...new Set([c.z0, c.z1, ...K.z, ...t.valjci.flatMap((q) => [q.z0, q.z1])])].filter((z) => z >= c.z0 && z <= c.z1).sort((a, b) => a - b);
      for (let q = 0; q + 1 < zs.length; q++) for (const u of uglovi) {   // zid rupe je ceo u materijalu
        if (!materijal(t, K, c.x + (c.r + D) * Math.cos(u), c.y + (c.r + D) * Math.sin(u), (zs[q] + zs[q + 1]) / 2, true)) throw new Error(`${ime}: rupa izbija u stranu tela`);
      }
      const presek = [[c.x, c.y], ...[0.5, 0.9].flatMap((f) => Array.from({ length: 8 }, (_, i) => [c.x + f * c.r * Math.cos((i + 0.5) * Math.PI / 4), c.y + f * c.r * Math.sin((i + 0.5) * Math.PI / 4)]))];
      for (const [x, y] of presek) {   // prolazna: iznad i ispod celog preseka nema materijala
        if (materijal(t, K, x, y, c.z1 + D, true) || materijal(t, K, x, y, c.z0 - D, true)) throw new Error(`${ime}: rupa nije prolazna`);
      }
    }
  }
}

/** Najkrace rastojanje tacke od duzi. */
function odDuzi(s, px, py) {
  const dx = s.x2 - s.x1, dy = s.y2 - s.y1, L2 = dx * dx + dy * dy;
  const q = L2 ? Math.max(0, Math.min(1, ((px - s.x1) * dx + (py - s.y1) * dy) / L2)) : 0;
  return Math.hypot(s.x1 + q * dx - px, s.y1 + q * dy - py);
}

/** Spaja kolinearne duzi istim postupkom kao ocenjivac i oduzima deo pokriven listom minus. */
function spojeno(segs, minus) {
  const G = require('./grader');
  return G.nepokriveno(G.normalizuj(segs), G.normalizuj(minus || [])).komadi;
}

function dodajValjke(t, imePogleda, kocke) {
  if (!t.valjci) t = { ...t, valjci: [] };
  const P = POGLEDI[imePogleda];
  const K = { x: kum(t.dx), y: kum(t.dy), z: kum(t.dz) };
  const U = ugloviSvet(t);
  if (U.length) { proveriUglove(t, U); K.U = U; }
  proveriValjke(t, K);
  const E = opseg(t);
  const uV = (o, val) => (o.obrni ? E[o.osa] - val : val);   // svet <-> pogled (refleksija je sama sebi inverzna)
  const svet = (u, v, w) => { const p = {}; p[P.u.osa] = uV(P.u, u); p[P.v.osa] = uV(P.v, v); p[P.w.osa] = uV(P.w, w); return p; };
  const osa = P.w.osa;
  /** Ima li materijala izmedju posmatraca i dubine wf (u pogledu) duz zraka kroz (u, v). */
  const ispred = (u, v, wf) => {
    const p = svet(u, v, 0);
    const granice = [...K[osa]];
    for (const c of t.valjci) {
      if (osa === 'z') granice.push(c.z0, c.z1);
      else {
        const h = osa === 'x' ? 'y' : 'x', d2 = c.r * c.r - (p[h] - c[h]) ** 2;
        granice.push(c[osa] - c.r, c[osa] + c.r);
        if (d2 > 0) granice.push(c[osa] - Math.sqrt(d2), c[osa] + Math.sqrt(d2));
      }
    }
    if (osa !== 'z' && U.length) granice.push(...graniceUglova(U, osa, p));
    const kraj = wf - EPS_W;
    const ws = [...new Set(granice.map((g) => uV(P.w, g)))].filter((w) => w < kraj).sort((a, b) => a - b);
    ws.push(kraj);
    for (let i = 0; i + 1 < ws.length; i++) {
      const q = svet(u, v, (ws[i] + ws[i + 1]) / 2);
      if (materijal(t, K, q.x, q.y, q.z, false)) return true;
    }
    return false;
  };
  const vid = [], nev = [], krugovi = [], lukoviUglova = [];
  if (osa === 'z' && U.length) {
    // tlocrt: spoljna kontura gubi r na obe strane ugla; umesto nje luk (zaobli) ili kosa duz (zakosi)
    const T = (x, y) => ({ u: uV(P.u, x), v: uV(P.v, y) });
    const minus = [];
    for (const u of U) {
      const A = T(u.X0, u.Y0), B = T(u.X0 + u.sx * u.r, u.Y0), C = T(u.X0, u.Y0 + u.sy * u.r);
      minus.push({ x1: A.u, y1: A.v, x2: B.u, y2: B.v }, { x1: A.u, y1: A.v, x2: C.u, y2: C.v });
      if (u.tip === 'zakosi') { vid.push({ x1: B.u, y1: B.v, x2: C.u, y2: C.v }); continue; }
      const c = T(u.X0 + u.sx * u.r, u.Y0 + u.sy * u.r);
      const ug = (q) => normUg(Math.atan2(q.v - c.v, q.u - c.u));
      let a = ug(C), b = ug(B);
      if (Math.abs(normUg(b - a) - Math.PI / 2) > 1e-9) [a, b] = [b, a];   // CCW cetvrtina okrenuta ka uglu
      lukoviUglova.push({ cx: c.u, cy: c.v, r: u.r, a, b });
    }
    kocke = { ...kocke, vidljive: spojeno(kocke.vidljive, minus), nevidljive: spojeno(kocke.nevidljive, minus) };
  }
  if (osa === 'z') {
    // tlocrt: kruznice gornje i donje osnove (u projekciji iste); vidljivost u 48 tacaka po obimu
    for (const c of t.valjci) for (const z of [c.z1, c.z0]) {
      const cx = uV(P.u, c.x), cy = uV(P.v, c.y), wf = uV(P.w, z);
      const st = new Set();
      for (let i = 0; i < 48; i++) {
        const a = (i + 0.5) * Math.PI / 24, sk = (f) => ispred(cx + f * c.r * Math.cos(a), cy + f * c.r * Math.sin(a), wf);
        st.add(sk(1 - EPS_U) && sk(1 + EPS_U));
      }
      if (st.size > 1) throw new Error(`krug (${c.x},${c.y}) r=${c.r}: delimicno zaklonjen, nije podrzano`);
      for (const s of [...kocke.vidljive, ...kocke.nevidljive]) if (odDuzi(s, cx, cy) < c.r - 1e-6) throw new Error(`krug (${c.x},${c.y}) r=${c.r}: ivica tela prolazi ispod kruga, nije podrzano`);
      const vidljiv = !st.has(true);
      const g = krugovi.find((q) => Math.hypot(q.cx - cx, q.cy - cy) < 1e-9 && Math.abs(q.r - c.r) < 1e-9);
      if (g) g.vidljiv = g.vidljiv || vidljiv; else krugovi.push({ cx, cy, r: c.r, vidljiv });
    }
  } else {
    // nacrt i bokocrt: konturne izvodnice (uspravne duzi) i ivice osnova (vodoravne duzi)
    const h = P.u.osa;
    const tackeDuzi = (a, b, gran) => [...new Set([a, b, ...gran.filter((x) => x > a && x < b)])].sort((p, q) => p - q);
    const granU = [...K[h].map((x) => uV(P.u, x)), ...t.valjci.flatMap((c) => [uV(P.u, c[h] - c.r), uV(P.u, c[h] + c.r)]),
      ...U.map((u) => uV(P.u, (h === 'x' ? u.X0 : u.Y0) + (h === 'x' ? u.sx : u.sy) * u.r))];
    const granV = [...K.z, ...t.valjci.flatMap((c) => [c.z0, c.z1])];
    const podeli = (a, b, gran, uspravna, fix, dubina) => {   // deli duz na komade iste vidljivosti
      const tacke = tackeDuzi(a, b, gran);
      for (let i = 0; i + 1 < tacke.length; i++) {
        const st = new Set([0.25, 0.5, 0.75].map((f) => {
          const m = tacke[i] + f * (tacke[i + 1] - tacke[i]), wf = dubina(m);
          return uspravna ? ispred(fix - EPS_U, m, wf) && ispred(fix + EPS_U, m, wf) : ispred(m, fix - EPS_U, wf) && ispred(m, fix + EPS_U, wf);
        }));
        if (st.size > 1) throw new Error(`ivica valjka u pogledu ${imePogleda} je delimicno zaklonjena unutar komada, nije podrzano`);
        (st.has(true) ? nev : vid).push(uspravna ? { x1: fix, y1: tacke[i], x2: fix, y2: tacke[i + 1] } : { x1: tacke[i], y1: fix, x2: tacke[i + 1], y2: fix });
      }
    };
    // zakosenje: prave ivice izmedju kose ravni i dve susedne strane, kroz celu visinu tela
    for (const u of U) if (u.tip === 'zakosi') {
      for (const q of [{ x: u.X0 + u.sx * u.r, y: u.Y0 }, { x: u.X0, y: u.Y0 + u.sy * u.r }]) podeli(0, zbir(t.dz), granV, true, uV(P.u, q[h]), () => uV(P.w, q[osa]));
    }
    for (const c of t.valjci) {
      const u1 = uV(P.u, c[h] - c.r), u2 = uV(P.u, c[h] + c.r), wc = uV(P.w, c[osa]);
      for (const u of [u1, u2]) podeli(c.z0, c.z1, granV, true, u, () => wc);
      // ivica osnove: tacka kruga najbliza posmatracu za dati u
      const prednja = (u) => { const s = Math.sqrt(Math.max(0, c.r * c.r - (uV(P.u, u) - c[h]) ** 2)); return Math.min(uV(P.w, c[osa] - s), uV(P.w, c[osa] + s)); };
      for (const z of [c.z0, c.z1]) podeli(Math.min(u1, u2), Math.max(u1, u2), granU, false, z, prednja);
    }
  }
  const vidljive = spojeno([...kocke.vidljive, ...vid]);
  const samo = (v) => krugovi.filter((q) => q.vidljiv === v).map(({ cx, cy, r }) => ({ cx, cy, r }));
  const out = { vidljive, nevidljive: spojeno([...kocke.nevidljive, ...nev], vidljive), sirina: E[P.u.osa], visina: E[P.v.osa] };
  // telo samo sa zakosenim uglovima je od samih duzi: isti oblik pogleda kao telo od celija
  if (t.valjci.length || U.some((u) => u.tip === 'zaobli')) out.lukovi = { vidljive: [...samo(true), ...lukoviUglova], nevidljive: samo(false) };
  if (t.valjci.length) out.ose = oseValjaka(t, imePogleda, uV);
  return out;
}

/** Ose valjaka u pogledu (lokalne koordinate pogleda): grupe po osi (x, y), raspon visine i najveci poluprecnik. */
function oseValjaka(t, imePogleda, uV) {
  const P = POGLEDI[imePogleda], d = OSA_PREPUST, ose = [];
  for (const c of t.valjci) {
    const g = ose.find((q) => Math.hypot(q.x - c.x, q.y - c.y) < 1e-9);
    if (g) { g.r = Math.max(g.r, c.r); g.z0 = Math.min(g.z0, c.z0); g.z1 = Math.max(g.z1, c.z1); } else ose.push({ x: c.x, y: c.y, r: c.r, z0: c.z0, z1: c.z1 });
  }
  const segs = [];
  for (const o of ose) {
    if (P.w.osa === 'z') {
      const cx = uV(P.u, o.x), cy = uV(P.v, o.y), R = o.r + d;
      segs.push({ x1: cx - R, y1: cy, x2: cx + R, y2: cy }, { x1: cx, y1: cy - R, x2: cx, y2: cy + R });
    } else {
      const u = uV(P.u, o[P.u.osa]);
      segs.push({ x1: u, y1: o.z0 - d, x2: u, y2: o.z1 + d });
    }
  }
  return spojeno(segs);
}

/** Sva tri pogleda + raspored po metodi E (razmak u mm). */
function triProjekcije(t, razmak = 20) {
  const nacrt = projektuj(t, 'nacrt'), tlocrt = projektuj(t, 'tlocrt'), bokocrt = projektuj(t, 'bokocrt');
  return {
    metoda: 'E',
    pogledi: { nacrt, tlocrt, bokocrt },
    raspored: { // donji levi ugao okvira svakog pogleda u koordinatama lista
      nacrt: { x: 0, y: 0 },
      tlocrt: { x: 0, y: -razmak - tlocrt.visina },
      bokocrt: { x: nacrt.sirina + razmak, y: 0 },
    },
  };
}

// ---- parametri po indeksu -------------------------------------------------
function fnv1a(str) {
  let h = 0x811c9dc5;
  for (const ch of String(str)) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Zapis indeksa bez razmaka i malim slovima (pravilo do 07.12.2026; ostaje za proveru starih predaja). */
function kljucIndeksaDoslovno(indeks) { return String(indeks == null ? '' : indeks).trim().toLowerCase().replace(/\s+/g, ''); }
/**
 * Kljuc studenta za seme zadatka i za crtez u pregledacu: broj i godina upisa, ne zapis (F41, isto pravilo kao
 * kanonIndeksa na serveru predaja). "91/2026", "091/26", "91-26" i "91/26g" daju "91/26"; godina se ne pogadja,
 * pa "91/25" ostaje drugi student. Oblik bez godine ("91") ili sa godinom napred ("2024/0123") ostaje doslovan.
 */
function kljucIndeksa(indeks) {
  const k = kljucIndeksaDoslovno(indeks);
  const m = /^0*(\d{1,6})[/._-](?:20)?(\d{2})\p{L}{0,4}$/u.exec(k);
  return m ? m[1] + '/' + m[2] : k;
}

/** Bira vrednosti parametara za vezbu i indeks (deterministicki). opcije.doslovno: staro seme (zapis indeksa), samo za proveru predaja pre F41. */
function parametriZa(vezba, indeks, opcije) {
  const rnd = mulberry32(fnv1a(vezba.id + '|' + (opcije && opcije.doslovno ? kljucIndeksaDoslovno(indeks) : kljucIndeksa(indeks))));
  const out = {};
  for (const [ime, opseg] of Object.entries(vezba.parametri)) {
    const [min, max, korak] = opseg;
    const broj = Math.floor((max - min) / korak) + 1;
    out[ime] = min + korak * Math.floor(rnd() * broj);
  }
  return out;
}

/** Instancira telo vezbe sa konkretnim parametrima. Vrednost je broj, ime parametra ili funkcija (p) => broj. */
function teloZa(vezba, p) {
  const vr = (s) => (typeof s === 'number' ? s : typeof s === 'function' ? s(p) : p[s]);
  const r = (lista) => lista.map(vr);
  const t = { dx: r(vezba.telo.dx), dy: r(vezba.telo.dy), dz: r(vezba.telo.dz), slojevi: vezba.telo.slojevi };
  if (vezba.telo.uglovi) t.uglovi = vezba.telo.uglovi.map((u) => ({ ugao: u.ugao, tip: u.tip, r: vr(u.r) }));
  if (vezba.telo.valjci) t.valjci = vezba.telo.valjci.map((c) => ({ tip: c.tip, x: vr(c.x), y: vr(c.y), r: vr(c.d) / 2, z0: vr(c.z0), z1: vr(c.z1) }));
  return t;
}

module.exports = { UGLOVI, ugloviSvet, POGLEDI, NAZIVI_POGLEDA, OSA_PREPUST, projektuj, opseg, triProjekcije, parametriZa, teloZa, kljucIndeksa, kljucIndeksaDoslovno, fnv1a, mulberry32, proveriTelo, pun };
