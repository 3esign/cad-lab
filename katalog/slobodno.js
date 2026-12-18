'use strict';
/**
 * cadlab / katalog / slobodno.js — F65: slobodan crtež u studiju (bez zadatka i bez ocene).
 *
 * Za studente koji jos nemaju AutoCAD licencu: crtaju istim komandama kao u vezbama, pa list
 * stampaju (Štampa A4) ili ga nose u AutoCAD kao DXF (Preuzmi DXF). Slobodan crtez se ne predaje
 * profesoru i ne ocenjuje: server predaje prima samo vezbe V + dve cifre.
 * Dva crteza, po jedinici: u mm (masinski delovi) i u cm (zgrade, kao V20); svaki ima svoj sacuvan crtez.
 */

const KOMANDE = ['LINE', 'RECTANG', 'CIRCLE', 'ARC', 'OFFSET', 'TRIM', 'FILLET', 'CHAMFER', 'MIRROR', 'ARRAY', 'COPY', 'MOVE', 'ERASE', 'DIMLINEAR', 'TEXT', 'HATCH', 'UNDO', 'ZOOM'];

const SLOBODNI = Object.freeze([
  Object.freeze({
    id: 'SLOBODNO', naziv: 'Slobodan crtež u mm (bez ocene)', slobodan: true, ravna: true, jedinica: 'mm', razmeraZaglavlja: 1, nivo: 0,
    cilj: 'Crtaš šta hoćeš, bez zadatka i bez ocene. 1 jedinica = 1 mm: deo od 100 mm kucaš kao 100. Kad završiš: Štampa (list A4 ili A3 u razmeri, za štampač ili PDF) ili Predaja → Preuzmi DXF (za AutoCAD).',
    komande: KOMANDE, prikaz: [-20, -60, 230, 170],
    poruka: 'Slobodan crtež u mm: bez zadatka i bez ocene. Gotov list: dugme Štampa (A4 ili A3).',
  }),
  Object.freeze({
    id: 'SLOBODNO-CM', naziv: 'Slobodan crtež u cm (bez ocene)', slobodan: true, ravna: true, jedinica: 'cm', razmeraZaglavlja: 10, nivo: 0,
    cilj: 'Crtaš šta hoćeš, bez zadatka i bez ocene. 1 jedinica = 1 cm: zid od 8 m kucaš kao 800. Kad završiš: Štampa, list A4 ili A3 (najčešće 1:50 ili 1:100) ili Predaja → Preuzmi DXF (za AutoCAD).',
    komande: KOMANDE, prikaz: [-100, -400, 1100, 800],
    poruka: 'Slobodan crtež u cm: bez zadatka i bez ocene. Gotov list: dugme Štampa (A4 ili A3).',
  }),
]);

/**
 * F70: zadaci koji se predaju profesoru, a ne ocenjuju se automatski (idejno resenje nema jedno tacno resenje).
 * Predaja ide istim putem kao vezbe (.cadpack, server Urbanog zurnala): crtez iz Studija ili fajl iz svog CAD-a
 * (PDF, DWG, DXF) kao prilog. Tekst zadatka je Semirov (mejl studentima i nalog 11.12.2026), bez dodatih pravila.
 */
const ZADACI = Object.freeze([
  Object.freeze({
    id: 'V21', naziv: 'Zadatak 1 · Vikendica: tri varijante osnove (predaja do 14.12.)', slobodan: true, predaja: true, ravna: true,
    jedinica: 'cm', razmeraZaglavlja: 10, nivo: 1, rok: '2026-12-14', list: 'A3', razmeraLista: 100,
    cilj: 'Zadatak 1, predaja do ponedeljka 14.12.2026. u ponoć: na listu A3 tri varijante osnove vikendice, tri idejna rešenja pre razrade, u razmeri 1:100. '
      + 'Vikendica ima 40 m² unutrašnjeg prostora; trem, terasa i slično mogu se dodati po slobodnom izboru. Lokaciju biraš sam. Vikendica može biti višespratna. '
      + 'Poenta je da savladaš rad u AutoCAD-u: koristi što više alata i komandi, neka se na crtežima vidi da si koristio veći broj alata. '
      + 'Crtaš u cm (zid od 8 m kucaš kao 800). Površinu možeš da proveriš šrafurom (HATCH): klik u zid ispiše i površinu spoljne konture. '
      + 'Predaja: Pošalji profesoru (crtež iz Studija) ili Predaj fajl iz svog CAD-a (PDF, DWG ili DXF). U Studiju: Štampa → A3 (bira se sama za ovaj zadatak).',
    komande: KOMANDE, prikaz: [-100, -700, 2800, 1300],
    poruka: 'Zadatak 1 · Vikendica, tri varijante: crtaš u cm, list A3 u 1:100, predaja do 14.12. u ponoć. Rad pregleda profesor; automatske ocene nema.',
  }),
  /**
   * F91: Zadatak 2. F92 (nalog 18.12.2026, Semirov odgovor studentkinji): "Radi se kao novi zadatak, tj. koristite gotovu
   * osnovu iz prvog zadatka i nastavljate - na jednom A3 listu treba da se nadju osnove, preseci, izgledi"; pitanje je bilo
   * "dva izgleda i dva preseka". List A3 je zadat; razmera 1:100 je preuzeta iz Zadatka 1 (pretpostavka, nije izgovorena).
   * Rok nije zadat. Student gleda i kopira iz svog rada iz Zadatka 1 (V21), koji se pri tome nikad ne menja: Z1 (podloga)
   * ili Zadatak 1 u drugom prozoru pa Ctrl+C / Ctrl+V. Jedinica je cm kao u Zadatku 1, da kopije staju bez preracunavanja.
   */
  Object.freeze({
    id: 'V22', naziv: 'Zadatak 2 · Osnova iz Zadatka 1: osnova, 2 preseka i 2 izgleda na A3', slobodan: true, predaja: true, ravna: true,
    jedinica: 'cm', razmeraZaglavlja: 10, nivo: 1, podloga: 'V21', list: 'A3', razmeraLista: 100,
    cilj: 'Zadatak 2 radi se kao novi zadatak: uzmi gotovu osnovu iz Zadatka 1 (jednu od tri) i nastavi. Na jednom listu A3 u razmeri 1:100 treba da budu osnova, dva preseka i dva izgleda. '
      + 'Osnovu ne crtaš ponovo, nego je kopiraš iz svog rada iz Zadatka 1, na jedan od dva načina: '
      + '(1) dugme „Iz Zadatka 1“ (komanda Z1) pokaže tvoj crtež iz V21 kao podlogu, okvirom izabereš osnovu i ona se kopira u ovaj crtež; '
      + '(2) dugme „Zadatak 1 u novom prozoru“ otvori V21 u drugom prozoru, pored ovog: tamo izabereš osnovu okvirom i pritisneš Ctrl+C, pa ovde Ctrl+V. '
      + 'Kopija ide na iste koordinate, a crtež iz Zadatka 1 se pri tome ne menja. Crtaš u cm (zid od 8 m kucaš kao 800). '
      + 'Predaja: Pošalji profesoru (crtež iz Studija) ili Predaj fajl iz svog CAD-a (PDF, DWG ili DXF). U Studiju: Štampa → A3 (bira se sama za ovaj zadatak).',
    komande: KOMANDE, prikaz: [-100, -700, 2800, 1300],
    poruka: 'Zadatak 2: osnova iz Zadatka 1, dva preseka i dva izgleda na jednom A3 u 1:100. Osnovu kopiraš dugmetom „Iz Zadatka 1“ ili iz Zadatka 1 u drugom prozoru (Ctrl+C, pa ovde Ctrl+V). Rok nije određen. Rad pregleda profesor; automatske ocene nema.',
  }),
]);

const nadjiSlobodan = (id) => [...SLOBODNI, ...ZADACI].find((v) => v.id === String(id || '').toUpperCase()) || null;
/** Zadatak koji se predaje bez automatske ocene (V21). */
const jeZadatakBezOcene = (id) => { const v = nadjiSlobodan(id); return !!(v && v.predaja); };

module.exports = { SLOBODNI, ZADACI, nadjiSlobodan, jeZadatakBezOcene };
