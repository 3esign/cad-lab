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
/** F90: paketi iz reda koje je server odbio sa razlogom (npr. VEZBA_ZATVORENA). Ne brisu se bez traga: student ih vidi
 *  u Predaji i moze da preuzme .cadpack za mejl. Najvise MAKS_ODBIJENIH, najnoviji ostaju. */
const KLJUC_ODBIJENO = 'cadlab.odbijeno';
const MAKS_ODBIJENIH = 5;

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

/** Zapis indeksa (bez razmaka, mala slova). */
function kljucIndeksa(indeks) { return String(indeks || '').trim().toLowerCase().replace(/\s+/g, ''); }
/** Kljuc studenta: broj/godina bez obzira na zapis ("91/2026", "091/26", "91/26g" -> "91/26"); indeks bez tog oblika
 *  ostaje doslovan. Isto pravilo kao kljucIndeksa u katalog/projekcije.js i kljucStudenta na serveru predaja. */
function kljucStudenta(indeks) {
  const k = kljucIndeksa(indeks), m = /^0*(\d{1,6})[/._-](?:20)?(\d{2})\p{L}{0,4}$/u.exec(k);
  return m ? m[1] + '/' + m[2] : k;
}
/** Isti student bez obzira na zapis ("91/2026" = "91/26"). Server od F44 po istom pravilu poredi indeks paketa sa prijavom. */
function istiStudent(a, b) { return kljucStudenta(a) === kljucStudenta(b); }

/** Red za slanje je objekat { "<zapis indeksa>|<vezba>": {tekst, vezba, vreme, potpis} }. Paket ostaje pod zapisom pod
 *  kojim je sacuvan, a pripada studentu bez obzira na zapis: posle ponovne prijave kao "91/2026" salje se i paket
 *  sacuvan pod "91/26". */
function indeksIzKljucaReda(kljuc) { const s = String(kljuc || ''), i = s.lastIndexOf('|'); return i < 0 ? s : s.slice(0, i); }
/** Paketi jednog studenta u redu: [{kljuc, tekst, vezba, vreme, potpis}], najstariji prvi. */
function stavkeStudenta(red, indeks) {
  return Object.keys(red || {}).filter((k) => red[k] && red[k].tekst && istiStudent(indeksIzKljucaReda(k), indeks))
    .map((k) => ({ kljuc: k, ...red[k] })).sort((a, b) => String(a.vreme || '').localeCompare(String(b.vreme || '')));
}
/** Kljucevi reda jednog studenta za jednu vezbu (pod svim zapisima indeksa). */
function kljuceviStudenta(red, indeks, vezba) {
  return Object.keys(red || {}).filter((k) => k.endsWith('|' + vezba) && istiStudent(indeksIzKljucaReda(k), indeks));
}

/** Adresa servera. `api` iz linka (?api=) vazi samo kad je Studio otvoren lokalno (proba). */
async function adresaServera(fetchFn, { api = '', lokalno = false } = {}) {
  if (lokalno && cistaAdresa(api)) return cistaAdresa(api);
  // F42: bez mreze fetch baca sirovu gresku pregledaca ("Failed to fetch"); ide kroz mreza() kao i ostali pozivi
  const r = await mreza(fetchFn, ENDPOINT_URL + '?t=' + Date.now(), { cache: 'no-store' }, ROK_ADRESE_MS);
  if (!r.ok) throw greska('BEZ_ADRESE', 'Adresa servera nije dostupna. Proveri internet i pokušaj ponovo.');
  const j = await citajJson(r);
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

/** Rok za odgovor: na slaboj vezi zahtev ne sme da visi bez kraja (dugme „Pošalji profesoru“ je za to vreme zakljucano). */
const ROK_MS = 45000, ROK_ADRESE_MS = 15000;

/** Mrezni poziv sa rokom. Svaki neuspeh veze (nema interneta, server ugasen, istek roka) je greska MREZA sa porukom za studenta. */
async function mreza(fetchFn, url, opcije, rokMs = ROK_MS) {
  const prekid = typeof AbortController === 'function' && rokMs > 0 ? new AbortController() : null;
  const sat = prekid ? setTimeout(() => prekid.abort(), rokMs) : null;
  try {
    return await fetchFn(url, prekid ? { ...opcije, signal: prekid.signal } : opcije);
  } catch {
    throw greska('MREZA', 'Server nije dostupan (nema interneta ili je računar profesora ugašen).');
  } finally { if (sat) clearTimeout(sat); }
}

/** Privremena smetnja: paket ostaje u redu i salje se kasnije. To su greske veze (MREZA), adresa servera koja se ne
 *  moze procitati (BEZ_ADRESE), odgovor prolaza umesto servera (HTTP 502/503/504/52x: racunar profesora ne radi) i
 *  greska bez koda (neocekivana: crtez se ne baca). Odbijanje servera sa kodom (drugi indeks, istekla prijava...) nije. */
function privremena(e) {
  if (!e || !e.kod) return true;
  if (e.kod === 'MREZA' || e.kod === 'BEZ_ADRESE') return true;
  const st = Number(e.status) || 0;
  return e.kod === 'HTTP_' + st && (st === 502 || st === 503 || st === 504 || (st >= 520 && st <= 530));
}

/** Poruka studentu kad paket ostane u redu. naMrezi === false: pregledac zna da nema veze; inace je verovatno do servera. */
function porukaCekanja(naMrezi, sacuvano = true) {
  const uzrok = naMrezi === false ? 'Nema interneta.' : 'Server profesora trenutno nije dostupan.';
  return sacuvano
    ? uzrok + ' Crtež je sačuvan na ovom uređaju i čeka slanje: Studio ga šalje sam čim veza proradi, a potvrda stiže ovde. Rezerva: Preuzmi .cadpack i pošalji ga mejlom.'
    : uzrok + ' Crtež nije mogao da se sačuva za kasnije slanje. Preuzmi .cadpack i pošalji ga mejlom.';
}

/** Poruka studentu kad server pri rucnom slanju javi da je prijava istekla. sacuvano: paket je u redu i salje se sam posle prijave. */
function porukaIsteklePrijave(sacuvano = true) {
  return sacuvano
    ? 'Prijava je istekla. Crtež je sačuvan na ovom uređaju i čeka slanje: prijavi se ponovo i predaja se šalje sama, ne moraš je slati ponovo.'
    : 'Prijava je istekla, a crtež nije mogao da se sačuva za kasnije slanje. Prijavi se ponovo, pa dodirni „Pošalji profesoru“.';
}

/** Salje pakete iz reda jedan po jedan: stavke = [{kljuc, tekst}]. Posle svake stavke zove naIshod:
 *  {kljuc, potvrda} (primljeno, stavka izlazi iz reda) ili {kljuc, greska} (server je odbio paket, stavka izlazi iz reda).
 *  Privremena smetnja i istekla prijava prekidaju slanje: ta i preostale stavke OSTAJU u redu. Vraca {prekid: greska|null}. */
async function posaljiRed(fetchFn, api, token, stavke, naIshod) {
  for (const st of stavke) {
    try {
      const potvrda = await posalji(fetchFn, api, token, st.tekst);
      naIshod({ kljuc: st.kljuc, potvrda });
    } catch (e) {
      if (privremena(e) || e.kod === 'NEVAZECA_PRIJAVA') return { prekid: e };
      naIshod({ kljuc: st.kljuc, greska: e });
    }
  }
  return { prekid: null };
}

/** F90: zapamti paket koji je server odbio: odb = { kljuc: {tekst, vezba, vreme, odbijeno, kod, poruka} }. Vraca nov objekat. */
function zadrziOdbijeno(odb, st, greska, sad = new Date().toISOString()) {
  const novo = { ...(odb || {}) };
  if (!st || !st.tekst) return novo;
  novo[st.kljuc] = { tekst: st.tekst, vezba: st.vezba, vreme: st.vreme || '', odbijeno: sad, kod: (greska && greska.kod) || '', poruka: (greska && greska.message) || '' };
  const kljucevi = Object.keys(novo).sort((a, b) => String(novo[b].odbijeno).localeCompare(String(novo[a].odbijeno)));
  for (const k of kljucevi.slice(MAKS_ODBIJENIH)) delete novo[k];
  return novo;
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

/** F94: GET /api/cad/paket/<broj> -> tekst SOPSTVENOG .cadpack paketa (vracanje crteza u Studio sa servera).
 *  Tudji ili nepostojeci broj: greska NEMA_PAKETA; istekla prijava: NEVAZECA_PRIJAVA. */
async function paket(fetchFn, api, token, broj) {
  const r = await mreza(fetchFn, api + '/api/cad/paket/' + encodeURIComponent(String(broj)), { headers: { Authorization: 'Bearer ' + token } });
  if (r.ok) return r.text();
  return odgovor(r);
}

/** F94: predaje sa /api/cad/ja koje mogu da se vrate u Studio za vezbu (ili sve kad vezba nije data), najnovije prve. */
function paketiZaVracanje(predaje, vezba) {
  return (Array.isArray(predaje) ? predaje : [])
    .filter((p) => p && Number.isInteger(p.broj) && (!vezba || p.vezba === vezba))
    .sort((a, b) => String(b.vreme || '').localeCompare(String(a.vreme || '')) || b.broj - a.broj);
}

/** F94: kratak opis predaje u spisku „Moji radovi sa servera“: „V21 · br. 269 · 14.12. u 21:25“. */
function opisPredaje(p) {
  const d = new Date(p.vreme);
  const dva = (n) => String(n).padStart(2, '0');
  const kad = isNaN(d) ? String(p.vreme || '') : `${dva(d.getDate())}.${dva(d.getMonth() + 1)}. u ${dva(d.getHours())}:${dva(d.getMinutes())}`;
  return `${p.vezba} · br. ${p.broj} · ${kad}` + (p.kasno === true ? ' · posle roka' : '');
}

/** Kratak tekst potvrde za studenta. */
function tekstPotvrde(p) {
  const d = new Date(p.vreme);
  const dva = (n) => String(n).padStart(2, '0');
  const kad = isNaN(d) ? String(p.vreme || '') : `${dva(d.getDate())}.${dva(d.getMonth() + 1)}. u ${dva(d.getHours())}:${dva(d.getMinutes())}`;
  return `Primljeno: predaja br. ${p.broj} · ${p.vezba} · ${kad} · otisak ${String(p.sha256 || '').slice(0, 10)}` +
    (p.ponovljeno ? ' (isti crtež je već bio primljen)' : '') +
    (p.kasno === true ? ' · primljeno posle roka' : '') +
    (p.u_timu === false ? ' · indeks nije na spisku tima, profesor će proveriti' : '');
}

module.exports = { ENDPOINT_URL, KLJUC_PRIJAVE, KLJUC_POTVRDA, KLJUC_REDA, KLJUC_ODBIJENO, MAKS_ODBIJENIH, zadrziOdbijeno, ROK_MS, ROK_ADRESE_MS, izvuciQr, cistaAdresa, kljucIndeksa, kljucStudenta, istiStudent, indeksIzKljucaReda, stavkeStudenta, kljuceviStudenta, adresaServera, mreza, privremena, porukaCekanja, porukaIsteklePrijave, ulaz, posalji, posaljiRed, ja, paket, paketiZaVracanje, opisPredaje, tekstPotvrde };
