'use strict';
/**
 * cad-lab / studio / panel.js — F58: sirina panela Zadatak i uvecan prikaz crteza (bez DOM-a, testira se u Node-u).
 *
 * Povod (Semir, 09.12.2026, snimak ekrana 1920x1080): brojevi kota u crtezu zadatka bili su visoki 5–6,5 px, a
 * student mora da ih prepise. Zato: (1) panel se siri i suzava rucicom na levoj ivici, sirina se pamti;
 * (2) crtez se otvara preko celog ekrana, sa zumom tockicem, dva prsta ili dugmadima i pomeranjem povlacenjem.
 * Mera: data/sessions/c1796496986655rajw/f58-predlog/MERA.md (u Svemiru).
 */

/** Kljuc u localStorage za sirinu panela (px). Bez kljuca panel ima podrazumevanu sirinu iz studio.css. */
const KLJUC = 'cadlab.panelSirina';
/** Najuzi panel (px): ispod toga se ne vide ni koraci ni crtez. */
const MIN = 280;
/** Najsiri panel je ovaj deo radnog prostora... */
const MAX_UDEO = 0.7;
/** ...i platnu uvek ostaje bar ovoliko piksela za crtanje. */
const PLATNO_MIN = 320;
/** Korak strelicama na rucici (tastatura), px. */
const KORAK = 20;

/** Najsiri dozvoljen panel za radni prostor sirok W px. */
function maks(W) { return Math.max(MIN, Math.min(Math.floor(W * MAX_UDEO), Math.floor(W - PLATNO_MIN))); }

/** Zeljena sirina svedena u granice [MIN, maks(W)], cele piksele. Neispravan broj daje null (podrazumevana sirina). */
function sirina(zeljena, W) {
  const z = Number(zeljena);
  if (!Number.isFinite(z) || !(W > 0)) return null;
  return Math.min(maks(W), Math.max(MIN, Math.round(z)));
}

/** Zapamcena vrednost iz localStorage (tekst ili null) za radni prostor W. Prazno ili neispravno: null. */
function procitaj(tekst, W) {
  if (tekst == null || String(tekst).trim() === '') return null;
  return sirina(Number(tekst), W);
}

/** Povlacenje rucice: panel je desno, pa pomeranje ulevo (manji x) siri panel. */
function prevuci(pocetnaSirina, pocetniX, x, W) { return sirina(pocetnaSirina + (pocetniX - x), W); }

// ------------------------------------------------------------------ uvecan prikaz crteza
// Prozor je W x H px. Crtez (SVG sa viewBox-om) se postavlja kao slika velicine cw x ch: najveca koja ceo staje u prozor.
// Stanje { s, x, y } je CSS transformacija te slike: translate(x, y) scale(s), poreklo u gornjem levom uglu slike.
// Okvir o = { W, H, cw, ch } (vidi okvir()).

/** Zum uvecanja: 1 = ceo crtez staje u prozor, najvise 8 puta. */
const ZUM_MIN = 1, ZUM_MAX = 8;
/** Korak dugmadi + i − (i tastera + i −). */
const ZUM_KORAK = 1.5;
/** Ako je prozor bar ovoliko puta visi od celog crteza (uspravan telefon, polozen crtez), uvecanje pocinje od pune visine. */
const PRAG_VISINE = 1.6;

/** Okvir prozora i slike: crtez viewBox-a vbw x vbh smesten ceo u prozor W x H (kao preserveAspectRatio meet). */
function okvir(W, H, vbw, vbh) {
  if (!(vbw > 0 && vbh > 0)) return { W, H, cw: W, ch: H };
  const k = Math.min(W / vbw, H / vbh);
  return { W, H, cw: vbw * k, ch: vbh * k };
}

/** Po svakoj osi: slika manja od prozora stoji na sredini, veca pokriva prozor (nema praznine uz ivicu prozora). */
function ogranici(st, o) {
  const s = Math.min(ZUM_MAX, Math.max(ZUM_MIN, st.s));
  const osa = (v, prozor, slika) => (slika * s <= prozor ? (prozor - slika * s) / 2 : Math.min(0, Math.max(prozor - slika * s, v)));
  return { s, x: osa(st.x, o.W, o.cw) || 0, y: osa(st.y, o.H, o.ch) || 0 };
}

/** Ceo crtez na sredini prozora. */
const ceo = (o) => ogranici({ s: 1, x: 0, y: 0 }, o);

/**
 * Pocetak uvecanja. Na uspravnom telefonu polozen crtez staje u sirinu, pa bi ostao sitan kao u panelu:
 * tada crtez ispunjava visinu prozora, od leve ivice (prednji izgled i osnova), a bocni izgled je udesno.
 */
function pocetak(o) {
  if (!(o.ch > 0) || o.H / o.ch < PRAG_VISINE) return ceo(o);
  return ogranici({ s: o.H / o.ch, x: 0, y: 0 }, o);
}

/** Zum za faktor oko tacke (px, py) u prozoru: tacka ispod prsta ili kursora ostaje na mestu (osim uz ivicu). */
function zum(st, faktor, px, py, o) {
  const s = Math.min(ZUM_MAX, Math.max(ZUM_MIN, st.s * faktor)), k = s / st.s;
  return ogranici({ s, x: px - (px - st.x) * k, y: py - (py - st.y) * k }, o);
}

/** Pomeranje povlacenjem za (dx, dy) px. */
function pomeri(st, dx, dy, o) { return ogranici({ s: st.s, x: st.x + dx, y: st.y + dy }, o); }

/** Dva prsta: odnos rastojanja prstiju daje zum, pomak sredine daje pomeranje. */
function stipanje(st, pre, posle, o) {
  const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) || 1;
  const sr = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const m0 = sr(pre[0], pre[1]), m1 = sr(posle[0], posle[1]);
  const z = zum(st, d(posle[0], posle[1]) / d(pre[0], pre[1]), m0.x, m0.y, o);
  return pomeri(z, m1.x - m0.x, m1.y - m0.y, o);
}

/** CSS transformacija za stanje. */
const transformacija = (st) => `translate(${+st.x.toFixed(2)}px, ${+st.y.toFixed(2)}px) scale(${+st.s.toFixed(4)})`;

module.exports = {
  KLJUC, MIN, MAX_UDEO, PLATNO_MIN, KORAK, maks, sirina, procitaj, prevuci,
  ZUM_MIN, ZUM_MAX, ZUM_KORAK, PRAG_VISINE, okvir, ceo, pocetak, ogranici, zum, pomeri, stipanje, transformacija,
};
