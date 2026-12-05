'use strict';
/* cad-lab / predaja / slicnost.js — F31: sumnjivi parovi predaja (sličnost crteža).
 *
 * Profesorski izveštaj (tools/cadpack-proveri.js) za folder predaja racuna medjusobnu slicnost
 * crteza i izdvaja parove iznad praga kao "sumnjive parove" — dokaz moguceg prepisivanja.
 * Slicnost je Jaccard nad kanonskim skupom entiteta (kontura: LINE/CIRCLE/ARC), koordinate se
 * zaokruzuju na mrezu tolerancije (podrazumevano 0.1 mm), pa mala odstupanja ne menjaju kljuc.
 *
 * Slicnost je dokaz za profesora, ne ocena: dva ispravna crteza iste vezbe su takodje slicna,
 * zato se par samo izdvaja u izvestaj, a ocena paketa ostaje netaknuta.
 */

const N = (v) => (Number.isFinite(+v) ? +v : NaN);

/** Zaokruzi na mrezu tolerancije (0.1 mm -> 3.14159 -> 3.1). */
const z = (v, tol) => Math.round(N(v) / tol) * tol;

/**
 * Kanonski kljuc entiteta (string), nezavisan od redosleda krajnjih tacaka linije.
 * LINE: 'L|x1|y1|x2|y2' sa leksikografski manjom tackom prvom; CIRCLE: 'C|cx|cy|r';
 * ARC: 'A|cx|cy|r|od|do' (uglovi na 0.5 stepeni). Drugi tipovi se preskacu.
 * Nevalidni brojevi -> null (entitet se ignorise).
 */
function kanonEnt(e, tol = 0.1) {
  if (!e || !e.type) return null;
  const t = tol > 0 ? tol : 0.1;
  if (e.type === 'LINE' && e.p1 && e.p2) {
    const a = [z(e.p1.x, t), z(e.p1.y, t)], b = [z(e.p2.x, t), z(e.p2.y, t)];
    if ([...a, ...b].some((v) => !Number.isFinite(v))) return null;
    const [p, q] = a[0] < b[0] || (a[0] === b[0] && a[1] <= b[1]) ? [a, b] : [b, a];
    return 'L|' + p[0] + '|' + p[1] + '|' + q[0] + '|' + q[1];
  }
  if ((e.type === 'CIRCLE' || e.type === 'ARC') && e.center) {
    const cx = z(e.center.x, t), cy = z(e.center.y, t), r = z(e.r, t);
    if (![cx, cy, r].every((v) => Number.isFinite(v)) || r <= 0) return null;
    if (e.type === 'CIRCLE') return 'C|' + cx + '|' + cy + '|' + r;
    const a1 = Math.round((N(e.startAngle) || 0) * 2) / 2, a2 = Math.round((N(e.endAngle) || 0) * 2) / 2;
    return 'A|' + cx + '|' + cy + '|' + r + '|' + a1 + '|' + a2;
  }
  return null;
}

/** Skup kanonskih kljuceva za listu entiteta (duplikati se broje — ponovljena linija je jaci signal). */
function kanonSkup(ent, tol = 0.1) {
  const s = new Map();
  for (const e of ent || []) {
    const k = kanonEnt(e, tol);
    if (k) s.set(k, (s.get(k) || 0) + 1);
  }
  return s;
}

/**
 * Slicnost dva crteza (0..1): Jaccard sa ponavljanjima — zajednicki kljucevi se sabiraju po
 * najmanjem broju ponavljanja, unija po najvecem. { slicnost, zajednicko, a, b }
 * Prazan skup -> slicnost 0 (nema dokaza, a ne "sve isto").
 */
function slicnostPara(entA, entB, tol = 0.1) {
  const A = kanonSkup(entA, tol), B = kanonSkup(entB, tol);
  let zaj = 0;
  for (const [k, n] of A) zaj += Math.min(n, B.get(k) || 0);
  const unija = [...new Set([...A.keys(), ...B.keys()])].reduce((s, k) => s + Math.max(A.get(k) || 0, B.get(k) || 0), 0);
  return { slicnost: unija ? zaj / unija : 0, zajednicko: zaj, a: A.size, b: B.size };
}

/**
 * Sumnjivi parovi iz liste stavki [{ fajl, ent }]: sve parovi sa slicnoscu >= prag (podrazumevano
 * 0.95), sortirano opadajuce. Stavke sa manje od 3 entiteta se preskacu (npr. samo zaglavlje
 * bez konture — nema sta da se poredi).
 * skupA/skupB su velicine kanonskih skupova (F32: modus para — jednak skup uz sličnost ~1 je kopija).
 * @returns {{a:string, b:string, slicnost:number, zajednicko:number, skupA:number, skupB:number}[]}
 */
function sumnjiviParovi(stavke, prag = 0.95, tol = 0.1) {
  const stav = (stavke || []).filter((s) => s && (s.ent || []).length >= 3);
  const parovi = [];
  for (let i = 0; i < stav.length; i++) {
    for (let j = i + 1; j < stav.length; j++) {
      const p = slicnostPara(stav[i].ent, stav[j].ent, tol);
      if (p.slicnost >= prag) parovi.push({ a: stav[i].fajl, b: stav[j].fajl, slicnost: +p.slicnost.toFixed(4), zajednicko: p.zajednicko, skupA: p.a, skupB: p.b });
    }
  }
  return parovi.sort((x, y) => y.slicnost - x.slicnost);
}

module.exports = { kanonEnt, kanonSkup, slicnostPara, sumnjiviParovi };
