'use strict';
/**
 * cadlab / core / commands.js
 * Geometrijske operacije koje odgovaraju AutoCAD komandama:
 * OFFSET, TRIM, EXTEND, FILLET, CHAMFER, MIRROR, ARRAY, ROTATE, MOVE, COPY, ERASE.
 *
 * Svaka operacija je cista: prima entitete, vraca nove izmenjene entitete.
 * Operacije NE mutiraju ulaz.
 *
 * Dogovor o oznakama (id): izmenjen postojeci objekat zadrzava svoj id
 * (MOVE, ROTATE, MIRROR, EXTEND, krajevi FILLET/CHAMFER linija); nov objekat
 * nema id (OFFSET, delovi posle TRIM-a, ARRAY, luk FILLET-a, rez CHAMFER-a),
 * pa ga dodeljuje doc.addEntity ili studio.
 */

const { V, EPS, Afino, lineLineIntersect, normAngle, parametarNaDuzi, tackaNaDuzi } = require('./geom');
const { arcSweep, angleOnArc, closestPointOn, segmenti, intersectPair, preslikaj, OPSEG_PRAVE } = require('./doc');

const clone = (e) => JSON.parse(JSON.stringify(e));
/** Klon bez id — caller (doc.addEntity) dodeljuje novi id. */
const cloneNew = (e) => { const c = clone(e); delete c.id; return c; };

/* ------------------------------------------------------------------ OFFSET */

/**
 * OFFSET entiteta za 'dist' (u levo od smera p1->p2, u AutoCAD-u zavisi od
 * strane klika — UI prosledjuje potpisani dist).
 * Vraca niz novih entiteta.
 */
function offsetEntity(e, dist) {
  switch (e.type) {
    case 'LINE':
    case 'RAY':
    case 'XLINE': {
      const d = V.norm(V.sub(e.p2, e.p1));
      const n = { x: -d.y * dist, y: d.x * dist };
      return [{ ...cloneNew(e), p1: V.add(e.p1, n), p2: V.add(e.p2, n) }];
    }
    case 'CIRCLE': {
      const r = e.r + dist;
      if (r <= EPS) return [];
      return [{ ...cloneNew(e), r }];
    }
    case 'ARC': {
      const r = e.r + dist;
      if (r <= EPS) return [];
      return [{ ...cloneNew(e), r }];
    }
    case 'LWPOLYLINE': {
      // Ogranicenje: pravougaone ivice se pomeraju, uglovi se ne zaobljavaju
      // (AutoCAD bi tu dao ARC). Namerno pojednostavljeno za nastavni nivo.
      return segmenti(e).map(([a, b]) => {
        const d = V.norm(V.sub(b, a));
        const nn = { x: -d.y * dist, y: d.x * dist };
        return { ...cloneNew(e), closed: false, vertices: [V.add(a, nn), V.add(b, nn)] };
      });
    }
    default: return [];
  }
}

/* -------------------------------------------------------------------- TRIM */

/**
 * TRIM: klik na entitet u tacki `pick`. Kao u AutoCAD-u, brise se deo izmedju
 * dva najbliza preseka oko klika; ako sa jedne strane nema preseka, brise se
 * do kraja linije. Linija koja se sece na sredini daje dva dela.
 * Kao u AutoCAD-u, XLINE odsecen sa jedne strane postaje RAY, a RAY odsecen
 * na kraju postaje LINE (beskonacan kraj prave ostaje beskonacan).
 * Krug se odseca izmedju dva preseka oko klika i postaje luk; luk se odseca kao duz
 * (izmedju preseka ili do svog kraja) i daje jedan ili dva luka.
 *
 * Kontrakt: { remove: [id...], replace: [entitet bez id...], error }
 *  - remove: entiteti koji se brisu iz crteza
 *  - replace: delovi koji ostaju (bez id — doc ili studio dodeljuje novi)
 */
function trimAt(entities, pick) {
  let target = null, bestD = Infinity;
  for (const e of entities) {
    if (e.type === 'TEXT' || e.type === 'HATCH') continue;   // F67 / HATCH: tekst se ne odseca (kao u AutoCAD-u), pa ga TRIM ne bira
    const cp = closestPointOn(e, pick);
    if (!cp) continue;
    const d = V.dist(cp, pick);
    if (d < bestD) { bestD = d; target = e; }
  }
  if (!target) return trimGreska('TRIM: nema entiteta');
  return trimObjekat(entities, target, pick);
}

/** TRIM zadatog objekta (po id), bez trazenja najblizeg — za UI sa selekcijom. */
function trimEntity(entities, targetId, pick) {
  const target = entities.find((e) => e.id === targetId);
  if (!target) return trimGreska('TRIM: nema objekta ' + targetId);
  return trimObjekat(entities, target, pick);
}

const trimGreska = (error) => ({ remove: [], replace: [], error });

function trimObjekat(entities, target, pick) {
  if (target.type === 'CIRCLE' || target.type === 'ARC') return trimKruzni(entities, target, pick);
  if (target.type === 'LWPOLYLINE') return trimPolilinija(entities, target, pick);
  const opseg = OPSEG_PRAVE[target.type];
  if (!opseg) return trimGreska('TRIM: u ovoj verziji podrzani su LINE, XLINE, RAY, CIRCLE i ARC');
  const { p1, p2 } = target;
  const preseci = [];
  for (const o of entities) {
    if (o === target) continue;
    for (const p of intersectPair(target, o)) preseci.push({ t: parametarNaDuzi(p, p1, p2), p });
  }
  if (!preseci.length) return trimGreska('TRIM: nema preseka');
  const tKlik = parametarNaDuzi(closestPointOn(target, pick), p1, p2);
  if (preseci.some((h) => Math.abs(h.t - tKlik) < EPS)) return trimGreska('TRIM: klik je bas na preseku');
  // krajevi prave kao "preseci" na t0 i t1 (beskonacan kraj nema tacku)
  const kraj = (t) => ({ t, p: Number.isFinite(t) ? tackaNaDuzi(p1, p2, t) : null });
  let levo = kraj(opseg[0]), desno = kraj(opseg[1]);
  for (const h of preseci) {
    if (h.t < tKlik && h.t > levo.t) levo = h;
    if (h.t > tKlik && h.t < desno.t) desno = h;
  }
  const d = V.sub(p2, p1);
  const xy = (p) => ({ x: p.x, y: p.y });
  /** Deo prave od a do b (a.t < b.t): oba kraja konacna -> LINE, jedan beskonacan -> RAY od konacnog kraja. */
  const deo = (a, b) => {
    if (a.p && b.p) return { ...cloneNew(target), type: 'LINE', p1: xy(a.p), p2: xy(b.p) };
    const [od, smer] = a.p ? [a.p, d] : [b.p, V.mul(d, -1)];
    return { ...cloneNew(target), type: 'RAY', p1: xy(od), p2: xy(V.add(od, smer)) };
  };
  const ostaje = [[kraj(opseg[0]), levo], [desno, kraj(opseg[1])]]
    .filter(([a, b]) => (a.p && b.p ? V.dist(a.p, b.p) > 1e-7 : a.p || b.p))
    .map(([a, b]) => deo(a, b));
  return { remove: [target.id], replace: ostaje, error: null };
}

/**
 * TRIM kruga i luka. Polozaj na objektu je ugao u, meren CCW od pocetka:
 * luk od startAngle (pa je luk isto sto i duz na [0, raspon]), krug od ugla klika (klik je u = 0).
 * Brise se deo izmedju dva najbliza preseka oko klika; luk bez preseka sa jedne strane brise se do kraja.
 * Krug nema krajeve, pa mu trebaju bar dva razlicita preseka; od njega ostaje luk.
 */
function trimKruzni(entities, target, pick) {
  const c = target.center, luk = target.type === 'ARC', PUN = Math.PI * 2;
  const ug = (p) => Math.atan2(p.y - c.y, p.x - c.x);
  const naObjektu = closestPointOn(target, pick);
  const pocetak = luk ? target.startAngle : ug(naObjektu), raspon = luk ? arcSweep(target) : PUN;
  const u = (p) => normAngle(ug(p) - pocetak);
  let k = luk ? u(naObjektu) : 0;
  if (k > raspon + EPS) k = 0;   // klik na pocetku luka, ugao zaokruzen na 2pi
  const preseci = [];
  for (const o of entities) {
    if (o === target) continue;
    for (const p of intersectPair(target, o)) {
      let t = u(p);
      if (!luk && t > PUN - EPS) t = 0;   // krug: presek bas na kliku
      if (!preseci.some((q) => Math.abs(q - t) < EPS)) preseci.push(t);
    }
  }
  const unutra = preseci.filter((t) => t > EPS && t < raspon - EPS);   // presek na kraju luka ne sece luk
  if (preseci.some((t) => Math.abs(t - k) < EPS)) return trimGreska('TRIM: klik je bas na preseku');
  if (!unutra.length) return trimGreska('TRIM: nema preseka');
  const deo = (a, b) => ({ ...cloneNew(target), type: 'ARC', startAngle: normAngle(pocetak + a), endAngle: normAngle(pocetak + b) });
  if (!luk) {
    if (unutra.length < 2) return trimGreska('TRIM: krug mora da sece bar dva objekta (ili jedan u dve tacke)');
    // brise se od poslednjeg preseka pre klika do prvog posle klika; ostaje luk izmedju njih
    return { remove: [target.id], replace: [deo(Math.min(...unutra), Math.max(...unutra))], error: null };
  }
  let levo = 0, desno = raspon;
  for (const t of unutra) {
    if (t < k && t > levo) levo = t;
    if (t > k && t < desno) desno = t;
  }
  const ostaje = [[0, levo], [desno, raspon]].filter(([a, b]) => b - a > EPS).map(([a, b]) => deo(a, b));
  return { remove: [target.id], replace: ostaje, error: null };
}

/* ------------------------------------------------------------------ EXTEND */

/**
 * EXTEND: linija se produzi do najblizeg granicnog entiteta, na oba kraja.
 * Vraca {p1, p2} nove tacke krajeva (ili null ako nema presoka).
 */
function extendTo(entities, lineId) {
  const line = entities.find((e) => e.id === lineId);
  if (!line || line.type !== 'LINE') return null;
  const others = entities.filter((e) => e.id !== lineId);

  const extendEnd = (from, to) => {
    const d = V.norm(V.sub(to, from));
    if (V.len(d) < EPS) return null;
    const far = { x: to.x + d.x * 1e6, y: to.y + d.y * 1e6 };
    const probe = { ...clone(line), p1: from, p2: far };
    let best = null, bd = Infinity;
    for (const o of others) {
      for (const p of intersectPair(probe, o)) {
        const dist = V.dist(to, p);
        if (dist > 1e-9 && dist < bd) { bd = dist; best = p; }
      }
    }
    return best;
  };

  const p2 = extendEnd(line.p1, line.p2);
  const p1 = extendEnd(line.p2, line.p1);
  if (!p1 && !p2) return null;
  return {
    ...clone(line),
    p1: p1 || { ...line.p1 },
    p2: p2 || { ...line.p2 },
    extended: { start: !!p1, end: !!p2 },
  };
}

/* ------------------------------------------------------- FILLET i CHAMFER */
// Obe komande rade nad uglom koji dve linije cine: presek B njihovih pravih i, za svaku
// liniju, strana preseka koja ostaje. Kao u AutoCAD-u: ostaje deo linije na koji je
// kliknuto; linija koja ne dopire do ugla se produzava, a ukrstena se odseca.

/**
 * Ugao dve linije -> { B, a, b } ili { greska }. Za svaku liniju: u (jedinicni smer od B
 * ka delu koji ostaje), menja (kraj koji se zamenjuje), duz (koliko linije ostaje od B).
 * Klik (pa, pb) bira stranu; bez klika ostaje strana daljeg kraja.
 */
function ugaoLinija(lineA, pa, lineB, pb) {
  const hit = lineLineIntersect(lineA.p1, lineA.p2, lineB.p1, lineB.p2);
  if (!hit) return { greska: 'Linije su paralelne; nemaju ugao.' };
  const B = hit.point;
  const strana = (ln, p) => {
    const d = V.norm(V.sub(ln.p2, ln.p1));
    const t1 = V.dot(V.sub(ln.p1, B), d), t2 = V.dot(V.sub(ln.p2, B), d);
    let s = p ? Math.sign(V.dot(V.sub(p, B), d)) : 0;
    if (!s) s = Math.abs(t1) >= Math.abs(t2) ? Math.sign(t1) : Math.sign(t2);
    const zadrzi = s * t1 >= s * t2 ? 'p1' : 'p2';
    return { u: V.mul(d, s), menja: zadrzi === 'p1' ? 'p2' : 'p1', duz: s * (zadrzi === 'p1' ? t1 : t2) };
  };
  const a = strana(lineA, pa), b = strana(lineB, pb);
  if (a.duz <= EPS || b.duz <= EPS) return { greska: 'Klikni deo linije koji ostaje (ne sam ugao).' };
  return { B, a, b };
}

/** Linija skracena ili produzena tako da kraj prema uglu postane tacka t. */
const doTacke = (ln, s, t) => ({ ...clone(ln), [s.menja]: t });

/**
 * FILLET dve linije poluprecnikom r (r = 0: linije se spajaju u ostar ugao, bez luka).
 * -> { lineA, lineB, arc|null } ili { greska }. Luk je na sloju linija ako dele sloj.
 */
function filletLinije(lineA, pa, lineB, pb, r) {
  const g = ugaoLinija(lineA, pa, lineB, pb);
  if (g.greska) return g;
  const { B, a, b } = g;
  if (r <= 0) return { lineA: doTacke(lineA, a, B), lineB: doTacke(lineB, b, B), arc: null };
  const pola = Math.acos(Math.max(-1, Math.min(1, V.dot(a.u, b.u)))) / 2;   // pola ugla izmedu delova koji ostaju
  const t = r / Math.tan(pola);                                             // od ugla do tacke dodira
  if (t >= a.duz - EPS || t >= b.duz - EPS) return { greska: 'Poluprečnik je prevelik za ove linije.' };
  const ta = V.add(B, V.mul(a.u, t)), tb = V.add(B, V.mul(b.u, t));
  const center = V.add(B, V.mul(V.norm(V.add(a.u, b.u)), r / Math.sin(pola)));
  let a0 = Math.atan2(ta.y - center.y, ta.x - center.x);
  let a1 = Math.atan2(tb.y - center.y, tb.x - center.x);
  if (normAngle(a1 - a0) > Math.PI) [a0, a1] = [a1, a0];   // luk ispune je kraci od pola kruga, CCW
  return {
    lineA: doTacke(lineA, a, ta),
    lineB: doTacke(lineB, b, tb),
    arc: { type: 'ARC', center, r, startAngle: normAngle(a0), endAngle: normAngle(a1), layer: lineA.layer },
  };
}

/**
 * CHAMFER dve linije: d1 se odseca od prve, d2 od druge (meri se od ugla).
 * -> { lineA, lineB, extra|null } ili { greska }; extra je linija reza (nema je kad je rez u tacki).
 */
function chamferLinije(lineA, pa, lineB, pb, d1, d2) {
  const g = ugaoLinija(lineA, pa, lineB, pb);
  if (g.greska) return g;
  const { B, a, b } = g;
  if ((d1 > 0 && d1 >= a.duz - EPS) || (d2 > 0 && d2 >= b.duz - EPS)) return { greska: 'Dužina reza je veća od linije.' };
  const ca = V.add(B, V.mul(a.u, d1)), cb = V.add(B, V.mul(b.u, d2));
  return {
    lineA: doTacke(lineA, a, ca),
    lineB: doTacke(lineB, b, cb),
    extra: V.dist(ca, cb) > EPS ? { type: 'LINE', p1: ca, p2: cb, layer: lineA.layer } : null,
  };
}

/** FILLET bez klika (ostaje strana daljeg kraja) -> { lineA, lineB, arc } ili null. */
function filletTwoLines(lineA, lineB, r) {
  const f = filletLinije(lineA, null, lineB, null, r);
  return f.greska ? null : f;
}

/** CHAMFER bez klika: d1 i d2 su rezane duzine od preseka -> { lineA, lineB, extra } ili null. */
function chamferTwoLines(lineA, lineB, d1, d2) {
  const f = chamferLinije(lineA, null, lineB, null, d1, d2);
  return f.greska ? null : f;
}

/* ---------------------------------------- MIRROR, ARRAY, ROTATE, MOVE */
// Sve cetiri su isto: objekat preslikan matricom iz geom.Afino (doc.preslikaj).

/** MIRROR: preslikavanje entiteta preko prave (tacka + smer). */
function mirrorEntities(entities, axisPoint, axisDir) {
  const T = Afino.ogledalo(axisPoint, axisDir);
  return T ? entities.map((e) => preslikaj(e, T)) : entities.map(clone);
}

/** Pravougaoni ARRAY: cols x rows, razmak (dx, dy); kopije su novi objekti (bez id). */
function arrayRect(entities, cols, rows, dx, dy) {
  const out = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) out.push(...entities.map((e) => preslikaj(cloneNew(e), Afino.pomeraj(c * dx, r * dy))));
  }
  return out;
}

/** Polarni ARRAY: count kopija oko centra, ukljucujuci original; kopije su novi objekti (bez id). */
function arrayPolar(entities, center, count, totalAngle = Math.PI * 2) {
  const step = count > 1 ? totalAngle / count : 0;
  const out = [];
  for (let i = 0; i < count; i++) out.push(...entities.map((e) => preslikaj(cloneNew(e), Afino.rotacija(i * step, center))));
  return out;
}

/** ROTATE oko centra (ugao u radijanima, pozitivan = CCW). */
const rotateEntities = (entities, center, angle) => entities.map((e) => preslikaj(e, Afino.rotacija(angle, center)));

/** MOVE (dx, dy). */
const moveEntities = (entities, dx, dy) => entities.map((e) => preslikaj(e, Afino.pomeraj(dx, dy)));

/* ------------------------------------------------------ F87: POLILINIJA */

/** Temena polilinije kao putanja: { tacke, duzine (pocetak svake stranice), ukupno }. Zatvorena dobija i zatvarajucu stranicu. */
function putanja(e) {
  const st = segmenti(e), poc = [];
  let s = 0;
  for (const [a, b] of st) { poc.push(s); s += V.dist(a, b); }
  return { st, poc, ukupno: s };
}
/** Tacka na putanji za rastojanje s od pocetka (0..ukupno). */
function naPutanji(P, s) {
  for (let i = P.st.length - 1; i >= 0; i--) {
    if (s >= P.poc[i] - 1e-12) {
      const [a, b] = P.st[i], L = V.dist(a, b);
      return L < 1e-12 ? { x: a.x, y: a.y } : tackaNaDuzi(a, b, Math.min(1, (s - P.poc[i]) / L));
    }
  }
  return { x: P.st[0][0].x, y: P.st[0][0].y };
}
/** Temena izmedju rastojanja od i do (od < do, u granicama putanje), sa tackama reza na krajevima. */
function deoPutanje(P, od, d) {
  const out = [naPutanji(P, od)];
  for (let i = 1; i < P.st.length; i++) if (P.poc[i] > od + 1e-9 && P.poc[i] < d - 1e-9) out.push({ ...P.st[i][0] });
  out.push(naPutanji(P, d));
  return out.map((p) => ({ x: p.x, y: p.y }));
}

/**
 * TRIM polilinije kao u AutoCAD-u: polilinija je jedan objekat, pa se brise deo izmedju dva najbliza preseka oko klika
 * duz cele polilinije (i preko temena). Otvorena bez preseka sa jedne strane brise se do svog kraja i daje jednu ili
 * dve polilinije; zatvorena trazi bar dva preseka i postaje otvorena polilinija. Ivice su ostali objekti crteza
 * (sama sebe polilinija ne sece). Granica: polilinija sa lukovima (bulge) se ne odseca.
 */
function trimPolilinija(entities, target, pick) {
  if ((target.vertices || []).some((v) => v.bulge)) return trimGreska('TRIM: polilinija sa lukovima se ne odseca; razloži je (EXPLODE)');
  const P = putanja(target);
  if (!P.st.length || P.ukupno < 1e-9) return trimGreska('TRIM: polilinija nema dužinu');
  const s = [];
  for (const o of entities) {
    if (o === target || o.type === 'TEXT' || o.type === 'HATCH') continue;
    P.st.forEach(([a, b], i) => {
      for (const p of intersectPair({ type: 'LINE', p1: a, p2: b }, o)) {
        const t = parametarNaDuzi(p, a, b), v = P.poc[i] + t * V.dist(a, b);
        if (!s.some((x) => Math.abs(x - v) < 1e-7)) s.push(v);
      }
    });
  }
  if (!s.length) return trimGreska('TRIM: nema preseka');
  // rastojanje klika duz putanje: najbliza tacka na najblizoj stranici
  let sk = 0, bd = Infinity;
  P.st.forEach(([a, b], i) => {
    const t = Math.max(0, Math.min(1, parametarNaDuzi(pick, a, b))), q = tackaNaDuzi(a, b, t), d = V.dist(q, pick);
    if (d < bd) { bd = d; sk = P.poc[i] + t * V.dist(a, b); }
  });
  if (s.some((v) => Math.abs(v - sk) < EPS)) return trimGreska('TRIM: klik je bas na preseku');
  const nov = (vertices, closed) => ({ ...cloneNew(target), vertices, closed });
  const imaDuzinu = (od, d) => d - od > 1e-7;
  if (!target.closed) {
    const levo = Math.max(0, ...s.filter((v) => v < sk)), desno = Math.min(P.ukupno, ...s.filter((v) => v > sk));
    const ostaje = [];
    if (imaDuzinu(0, levo)) ostaje.push(nov(deoPutanje(P, 0, levo), false));
    if (imaDuzinu(desno, P.ukupno)) ostaje.push(nov(deoPutanje(P, desno, P.ukupno), false));
    return { remove: [target.id], replace: ostaje, error: null };
  }
  if (s.length < 2) return trimGreska('TRIM: zatvorena polilinija se odseca između dva preseka');
  const red = [...s].sort((a, b) => a - b);
  const pre = red.filter((v) => v < sk), posle = red.filter((v) => v > sk);
  const levo = pre.length ? pre[pre.length - 1] : red[red.length - 1] - P.ukupno;   // preko pocetka putanje
  const desno = posle.length ? posle[0] : red[0] + P.ukupno;
  // ostaje deo od desno do levo + ukupno (oko cele putanje), kao jedna otvorena polilinija
  const od = desno, d = levo + P.ukupno;
  const tacke = [];
  const dodaj = (a, b) => { for (const t of deoPutanje(P, a, b)) if (!tacke.length || V.dist(tacke[tacke.length - 1], t) > 1e-9) tacke.push(t); };
  if (d <= P.ukupno + 1e-9) dodaj(od, d);
  else if (od >= P.ukupno - 1e-9) dodaj(od - P.ukupno, d - P.ukupno);
  else { dodaj(od, P.ukupno); dodaj(0, d - P.ukupno); }
  return { remove: [target.id], replace: tacke.length > 1 ? [nov(tacke, false)] : [], error: null };
}

/**
 * OFFSET polilinije kao u AutoCAD-u: jedna nova polilinija, stranice pomerene za dist (levo od smera temena),
 * a uglovi spojeni produzetkom stranica (ostar ugao, bez luka). Zatvorena ostaje zatvorena. null kad offset ne postoji.
 */
function offsetPolilinija(e, dist) {
  const vs = e.vertices || [], n = vs.length;
  if (n < 2 || vs.some((v) => v.bulge)) return null;
  const st = segmenti(e);
  const pomerena = st.map(([a, b]) => {
    const d = V.norm(V.sub(b, a)), nn = { x: -d.y * dist, y: d.x * dist };
    return [V.add(a, nn), V.add(b, nn)];
  });
  const spoj = (A, B) => {
    const h = lineLineIntersect(A[0], A[1], B[0], B[1]);
    return h && h.point ? h.point : A[1];   // paralelne (nastavak iste prave): kraj prve
  };
  const out = [];
  if (e.closed && n > 2) {
    for (let i = 0; i < st.length; i++) out.push(spoj(pomerena[(i - 1 + st.length) % st.length], pomerena[i]));
  } else {
    out.push(pomerena[0][0]);
    for (let i = 1; i < st.length; i++) out.push(spoj(pomerena[i - 1], pomerena[i]));
    out.push(pomerena[st.length - 1][1]);
  }
  if (out.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) return null;
  return { ...cloneNew(e), vertices: out.map((p) => ({ x: p.x, y: p.y })), closed: !!(e.closed && n > 2) };
}

/** EXPLODE polilinije: svaka stranica postaje LINE sa slojem i pogledom polilinije (bez id). Ostali objekti: []. */
function razloziPoliliniju(e) {
  if (!e || e.type !== 'LWPOLYLINE') return [];
  return segmenti(e).filter(([a, b]) => V.dist(a, b) > 1e-9).map(([a, b]) => {
    const n = cloneNew(e);
    delete n.vertices; delete n.closed;
    return { ...n, type: 'LINE', p1: { x: a.x, y: a.y }, p2: { x: b.x, y: b.y } };
  });
}

module.exports = {
  offsetPolilinija, trimPolilinija, razloziPoliliniju,
  offsetEntity, trimAt, trimEntity, extendTo, filletTwoLines, chamferTwoLines, ugaoLinija, filletLinije, chamferLinije,
  mirrorEntities, arrayRect, arrayPolar, rotateEntities, moveEntities,
  intersectPair, arcSweep, angleOnArc,
};
