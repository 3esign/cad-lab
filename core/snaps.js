'use strict';
/**
 * cadlab / core / snaps.js
 * OSNAP ekvivalent: pronalazenje karakterističnih tačaka entiteta.
 * Podržano: END, MID, CEN, QUAD, INT, NEA, GRID.
 *
 * Pravilo: NEA = najbliža tačka NA ENTITETU (duž ograničena krajevima),
 * nikad produžetak; samo XLINE i RAY su sami beskonačni. INT = samo stvarni presek objekata (doc.intersectPair).
 */

const { V, najblizaNaDuzi } = require('./geom');
const { segmenti, arcPoint, arcMidPoint, angleOnArc, closestPointOn, intersectPair } = require('./doc');

/** Najbliža tacka na duzi a-b (ograničena krajevima). Zadrzano zbog starih poziva; isto sto i geom.najblizaNaDuzi. */
const nearestOnSegment = (p, a, b) => { const q = najblizaNaDuzi(p, a, b); return { x: q.x, y: q.y }; };

const SREDINA = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * Kandidati za snap oko tacke p.
 * opts: { p, enabled?: ['END', ...], tol?, grid = true, gridStep = 10 }
 *  - enabled: racunaju se samo te vrste (bez enabled: sve)
 *  - tol: INT se trazi samo medju objektima koji prolaze na tol od p
 *    (presek dalji od tol ionako ne moze biti izabran)
 */
function snapCandidates(entities, opts = {}) {
  const { p, gridStep = 10, grid = true, tol } = opts;
  const hoce = Array.isArray(opts.enabled) ? (k) => opts.enabled.includes(k) : () => true;
  const out = [];
  const dodaj = (kind, e, q) => { if (hoce(kind)) out.push({ kind, e, p: q }); };

  for (const e of entities) {
    switch (e.type) {
      case 'LINE':
      case 'LWPOLYLINE': {
        if (hoce('END')) for (const q of e.type === 'LINE' ? [e.p1, e.p2] : e.vertices) dodaj('END', e, q);
        for (const [a, b] of segmenti(e)) {
          dodaj('MID', e, SREDINA(a, b));
          if (hoce('NEA')) dodaj('NEA', e, nearestOnSegment(p, a, b));
        }
        break;
      }
      case 'RAY':
      case 'XLINE': {   // beskonacne: nemaju sredinu; RAY ima jedan kraj
        if (e.type === 'RAY') dodaj('END', e, e.p1);
        if (hoce('NEA')) dodaj('NEA', e, closestPointOn(e, p));
        break;
      }
      case 'CIRCLE':
      case 'ARC': {
        const c = e.center, r = e.r, luk = e.type === 'ARC';
        dodaj('CEN', e, c);
        if (luk) {
          dodaj('END', e, arcPoint(e, e.startAngle));
          dodaj('END', e, arcPoint(e, e.endAngle));
          dodaj('MID', e, arcMidPoint(e));
        }
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2;
          if (!luk || angleOnArc(e, a)) dodaj('QUAD', e, { x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) });
        }
        if (hoce('NEA')) dodaj('NEA', e, closestPointOn(e, p));
        break;
      }
      default:
        break;
    }
  }

  if (hoce('INT')) {
    const blizu = tol == null ? entities : entities.filter((e) => { const q = closestPointOn(e, p); return q && V.dist(q, p) <= tol; });
    for (let i = 0; i < blizu.length; i++) {
      for (let j = i + 1; j < blizu.length; j++) {
        for (const h of intersectPair(blizu[i], blizu[j])) out.push({ kind: 'INT', e: [blizu[i], blizu[j]], p: h });
      }
    }
  }

  if (grid && gridStep > 0) {
    dodaj('GRID', null, { x: Math.round(p.x / gridStep) * gridStep, y: Math.round(p.y / gridStep) * gridStep });
  }
  return out;
}

/** Da li ugao lezi na luku. Zadrzano zbog starih poziva; isto sto i doc.angleOnArc. */
const angleWithinArc = angleOnArc;

const PRIORITET = ['END', 'CEN', 'MID', 'QUAD', 'INT'];

/**
 * Vraca najbolji snap: {kind, point, entity, dist} ili null.
 * Prioritet: tacan snap (u tol) > tacka entiteta (NEA) > grid.
 */
function findSnap(entities, opts) {
  const { p, tol = 8 } = opts;
  const enabled = resolveModes(opts);
  if (!enabled.length) return null;
  const scored = [];
  for (const c of snapCandidates(entities, { ...opts, tol, enabled })) {
    const d = V.dist(c.p, p);
    if (d <= tol) scored.push({ ...c, d, rank: PRIORITET.includes(c.kind) ? 0 : c.kind === 'NEA' ? 1 : 2 });
  }
  if (!scored.length) return null;
  scored.sort((a, b) => a.rank - b.rank || a.d - b.d);
  const best = scored[0];
  return { kind: best.kind, point: best.p, entity: best.e, dist: best.d };
}


/**
 * AutoCAD OSNAP prekidaci: objektne tacke (END, MID, CEN, NEA, QUAD, INT, PER, TAN),
 * Ubacivanje (INS), tacke na objektu (NOD) i mreza (GRID).
 *
 * Poziv moze biti:
 *   - { end: true, mid: true, nea: true, tol: 12 }        (bool zastavice)
 *   - { enabled: ['END', 'NEA'] }                          (eksplicitna lista)
 *   - {} / bez zastavica                                 -> nema snap-a
 */
const MODE_FLAGS = {
  END: 'end', MID: 'mid', CEN: 'cen', QUAD: 'quad',
  INT: 'int', NEA: 'nea', PER: 'per', TAN: 'tan',
  NOD: 'nod', INS: 'ins', GRID: 'grid',
};

function resolveModes(opts = {}) {
  if (Array.isArray(opts.enabled)) return opts.enabled.slice();
  return Object.entries(MODE_FLAGS).filter(([, flag]) => opts[flag] === true).map(([kind]) => kind);
}

module.exports = { snapCandidates, findSnap, resolveModes, arcMidPoint, nearestOnSegment, angleWithinArc };
