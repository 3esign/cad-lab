'use strict';
/**
 * cad-lab / core / ose.js
 * Osne linije iz komandi, kao u AutoCAD-u od 2017: CENTERMARK (oznaka centra kruga ili luka) i CENTERLINE (osa izmedju
 * dve ivice). Prepust preko kruga ili preko krajeva ivica je CENTEREXE; u acadiso.dwt je 3,5 mm, sto je u dozvoljenom
 * prepustu ocene (2 do 5 mm, katalog/projekcije.js OSA_PREPUST i katalog/grader.js OSA_SLOBODNO).
 *
 * Granica (namerna): rezultat su obicne duzi na sloju OSE, kao CENTERMARK/CENTERLINE posle EXPLODE, bez procepa krsta
 * (CENTERCROSSGAP) i bez asocijativnosti: pomeren krug ne vuce osu. CENTERLINE crta osu samo izmedju paralelnih ivica
 * (osa valjka ili rupe u nacrtu i bokocrtu); AutoCAD za neparalelne crta simetralu ugla, studio to odbija porukom.
 */

/** CENTEREXE u acadiso.dwt (mm). */
const CENTEREXE = 3.5;
const EPS = 1e-9;

/** Krst kroz centar kruga ili luka: dve duzi [a, b], vodoravna pa uspravna, svaka prelazi krug za ext. */
function oznakaCentra(krug, ext = CENTEREXE) {
  if (!krug || !krug.center || !(krug.r > 0)) return null;
  const { x, y } = krug.center, d = krug.r + ext;
  return [[{ x: x - d, y }, { x: x + d, y }], [{ x, y: y - d }, { x, y: y + d }]];
}

/**
 * Osa izmedju dve paralelne duzi: prava na sredini razmaka, od najnize do najvise projekcije krajeva obe duzi,
 * produzena za ext na oba kraja. null kad duzi nisu paralelne, kad se poklapaju (razmak 0) ili kad nemaju duzinu.
 */
function srednjaLinija(l1, l2, ext = CENTEREXE) {
  const dx = l1.p2.x - l1.p1.x, dy = l1.p2.y - l1.p1.y, L = Math.hypot(dx, dy);
  const ex = l2.p2.x - l2.p1.x, ey = l2.p2.y - l2.p1.y, M = Math.hypot(ex, ey);
  if (L < EPS || M < EPS) return null;
  const ux = dx / L, uy = dy / L;
  if (Math.abs(ux * ey - uy * ex) / M > 1e-9) return null;            // nisu paralelne
  const nx = -uy, ny = ux;
  const o1 = nx * l1.p1.x + ny * l1.p1.y, o2 = nx * l2.p1.x + ny * l2.p1.y;
  if (Math.abs(o1 - o2) < EPS) return null;                             // ista prava
  const o = (o1 + o2) / 2;
  const t = [l1.p1, l1.p2, l2.p1, l2.p2].map((p) => ux * p.x + uy * p.y);
  const a = Math.min(...t) - ext, b = Math.max(...t) + ext;
  const tacka = (s) => ({ x: ux * s + nx * o, y: uy * s + ny * o });
  return [tacka(a), tacka(b)];
}

module.exports = { CENTEREXE, oznakaCentra, srednjaLinija };
