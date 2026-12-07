'use strict';
/* cad-lab · slanje predaje profesoru preko servera Urbanog zurnala (Computing Studio, FGM).
 *
 * Tok: stranica ulaza (studio/ulaz.html) procita QR kod tima (isti QR kao za Urbani zurnal) i indeks,
 * server izda token Studija; Studio tim tokenom salje .cadpack i dobija potvrdu prijema (broj, vreme, SHA-256).
 * Adresa servera se menja (quick tunel), pa se cita iz endpoint.json koji Urbani zurnal objavljuje na Pages.
 *
 * Granica (tacno izgovorena): prijava dokazuje „ima vazeci QR svog tima i upisao je indeks“, ne licni nalog.
 * Ocena se i dalje racuna kod profesora (tools/cadpack-proveri.js), ne veruje se poenima iz pregledaca.
 *
 * Bez zavisnosti; fetch se prosledjuje (pregledac: window.fetch, testovi: lazni fetch).
 */

const ENDPOINT_URL = 'https://3esign.github.io/computing-studio-cartography/endpoint.json';
const KLJUC_PRIJAVE = 'cadlab.prijava';
const KLJUC_POTVRDA = 'cadlab.potvrde';
const KLJUC_REDA = 'cadlab.zaSlanje';

/** QR tima: "T05-KOD", ".../#T05-KOD" ili "#t=T05&k=KOD" (isti oblici kao u Urbanom zurnalu). */
function izvuciQr(sirovo) {
  const s = String(sirovo || '').trim();
  if (!s) return null;
  const m = /(?:^|#|\s)(T\d{2})-([A-Za-z0-9]{4,28})\b/i.exec(s);
  if (m) return { tim: m[1].toUpperCase(), kod: m[2].toUpperCase() };
  const hp = s.indexOf('#');
  if (hp >= 0) {
    const p = new URLSearchParams(s.slice(hp + 1));
    const pt = p.get('t') || p.get('tim');
    const pk = p.get('k') || p.get('kod');
    if (pt && pk && /^T\d{2}$/i.test(pt.trim()) && /^[A-Za-z0-9]{4,28}$/.test(pk.trim())) return { tim: pt.trim().toUpperCase(), kod: pk.trim().toUpperCase() };
  }
  return null;
}

/** Prihvata samo https adresu (ili http na localhost-u za lokalnu probu); bez kose crte na kraju. */
function cistaAdresa(a) {
  const s = String(a || '').trim().replace(/\/+$/, '');
  if (/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(s)) return s;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(s)) return s;
  return '';
}

/** Zapis indeksa (bez razmaka, mala slova): server pri slanju trazi isti zapis kao pri prijavi. */
function kljucIndeksa(indeks) { return String(indeks || '').trim().toLowerCase().replace(/\s+/g, ''); }
/** Isti student bez obzira na zapis ("91/2026" = "91/26"); isto pravilo kao kljucIndeksa u katalog/projekcije.js. */
function istiStudent(a, b) {
  const kan = (x) => { const k = kljucIndeksa(x), m = /^0*(\d{1,6})[/._-](?:20)?(\d{2})\p{L}{0,4}$/u.exec(k); return m ? m[1] + '/' + m[2] : k; };
  return kan(a) === kan(b);
}

/** Adresa servera. `api` iz linka (?api=) vazi samo kad je Studio otvoren lokalno (proba). */
async function adresaServera(fetchFn, { api = '', lokalno = false } = {}) {
  if (lokalno && cistaAdresa(api)) return cistaAdresa(api);
  const r = await fetchFn(ENDPOINT_URL + '?t=' + Date.now(), { cache: 'no-store' });
  if (!r.ok) throw greska('BEZ_ADRESE', 'Adresa servera nije dostupna. Proveri internet i pokušaj ponovo.');
  const j = await r.json();
  const a = cistaAdresa(j && j.api);
  if (!a) throw greska('BEZ_ADRESE', 'Server za predaju trenutno nije objavljen. Javi se profesoru.');
  return a;
}

function greska(kod, poruka, status = 0) { return Object.assign(new Error(poruka), { kod, status }); }

async function citajJson(r) {
  try { return await r.json(); } catch { return null; }
}

/** Pretvara odgovor servera u rezultat ili baca gresku sa porukom za studenta. */
async function odgovor(r) {
  const j = await citajJson(r);
  if (r.ok && j && j.ok) return j;
  const kod = (j && j.kod_greske) || ('HTTP_' + r.status);
  const poruka = (j && j.poruka) || (r.status === 413 ? 'Crtež je prevelik za slanje.' : `Server je odbio zahtev (HTTP ${r.status}).`);
  throw greska(kod, poruka, r.status);
}

async function mreza(fetchFn, url, opcije) {
  try {
    return await fetchFn(url, opcije);
  } catch {
    throw greska('MREZA', 'Server nije dostupan (nema interneta ili je računar profesora ugašen).');
  }
}

/** POST /api/cad/ulaz -> {tim, indeks, u_timu, token} */
async function ulaz(fetchFn, api, { tim, kod, indeks }) {
  const r = await mreza(fetchFn, api + '/api/cad/ulaz', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tim, kod, indeks }),
  });
  return odgovor(r);
}

/** POST /api/cad/predaja (telo = tekst .cadpack) -> potvrda {broj, vreme, sha256, vezba, ...} */
async function posalji(fetchFn, api, token, tekst) {
  const r = await mreza(fetchFn, api + '/api/cad/predaja', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: tekst,
  });
  return odgovor(r);
}

/** GET /api/cad/ja -> {tim, indeks, u_timu, predaje[]} */
async function ja(fetchFn, api, token) {
  const r = await mreza(fetchFn, api + '/api/cad/ja', { headers: { Authorization: 'Bearer ' + token } });
  return odgovor(r);
}

/** Kratak tekst potvrde za studenta. */
function tekstPotvrde(p) {
  const d = new Date(p.vreme);
  const dva = (n) => String(n).padStart(2, '0');
  const kad = isNaN(d) ? String(p.vreme || '') : `${dva(d.getDate())}.${dva(d.getMonth() + 1)}. u ${dva(d.getHours())}:${dva(d.getMinutes())}`;
  return `Primljeno: predaja br. ${p.broj} · ${p.vezba} · ${kad} · otisak ${String(p.sha256 || '').slice(0, 10)}` +
    (p.ponovljeno ? ' (isti crtež je već bio primljen)' : '') +
    (p.u_timu === false ? ' · indeks nije na spisku tima, profesor će proveriti' : '');
}

module.exports = { ENDPOINT_URL, KLJUC_PRIJAVE, KLJUC_POTVRDA, KLJUC_REDA, izvuciQr, cistaAdresa, kljucIndeksa, istiStudent, adresaServera, ulaz, posalji, ja, tekstPotvrde };
