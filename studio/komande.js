'use strict';
/**
 * cad-lab / studio / komande.js
 * Komande studija kao tabela stanja (bez DOM-a — testira se u Node-u).
 *
 * Svaka komanda je jedan unos u KOMANDE:
 *   alijasi   — sta student kuca (pored punog imena)
 *   upit(k)   — [tekst upita, [[natpis dugmeta, vrednost], ...]]
 *   tacka(k, p, c, izvor) — klik, dodir ili otkucana tacka
 *   tekst(k, T, c, sirovo) — otkucan tekst (T = velikim slovima, sirovo = kako je otkucan); undefined = nije obradjen, pa se cita kao tacka
 *   enter(k, c)    — Enter; vraca true ako ga je komanda obradila, inace se komanda zavrsava
 *   oslonac(k)     — tacka od koje se racunaju @dx,dy i direktna duzina
 *   ortho          — da li ORTHO vazi od oslonca
 *   pregled(k, kursor, ent) — duzi gumene linije [[a, b], ...]
 *   odmah(c)       — komanda bez koraka (UNDO)
 *   bira           — komanda pocinje izborom objekata (klik na objekat ili prozor, Enter zavrsava izbor);
 *                    taj korak vodi motor, pa upit/tacka/enter/pregled komande vaze tek posle izbora
 * tacka/tekst vracaju KRAJ (komanda zavrsena uz poruku) ili TIHO (zavrsena bez poruke).
 *
 * motor(S, spolja) vezuje tabelu za stanje studija S; spolja daje ono sto zavisi od stranice:
 *   { zapisi(ev, podaci), poruka(tekst), sacuvaj(), zum('E'|'V'), tolerancija() -> mm }
 */

const CMD = require('../core/commands');
const DOC = require('../core/doc');
const GEOM = require('../core/geom');
const U = require('./unos');
const KOTA = require('../core/kota');
const OSE = require('../core/ose');
const SR = require('../core/srafura');
const SLJ = require('./slojevi');
const PODL = require('./podloga');

/** Kote idu na svoj sloj, kao DIMLAYER u AutoCAD-u: ne mesaju se sa konturom i ne ocenjuju se kao crtez. */
const SLOJ_KOTA = 'KOTE';

/** Ose idu na sloj OSE (crta-tacka), kao CENTERLAYER u AutoCAD-u postavljen na sloj osa. */
const SLOJ_OSA = 'OSE';

const KRAJ = 'kraj', TIHO = 'tiho';
const nadji = (S, id) => S.ent.find((x) => x.id === id);

/**
 * DIMDIAMETER (vrsta 3) i DIMRADIUS (vrsta 4) kao u AutoCAD-u: izbor kruga ili luka, pa polozaj kote (pravac od centra
 * i mesto teksta); opcija Tekst (<> = izmerena mera sa Ø ili R). Kota ide na sloj KOTE; tacka 15 je uvek na krugu ili luku.
 */
function radijalnaKomanda(vrsta, alijasi) {
  const ime = vrsta === 3 ? 'DIMDIAMETER' : 'DIMRADIUS';
  const krugOd = (k, c) => nadji(c.S, k.krug);
  return {
    alijasi,
    pocetak: (k, S) => { k.razmera = razmeraNapomena(S); k.stil = S.dimstil; },
    upit(k) {
      if (!k.krug) return ['Izaberi krug ili luk', []];
      if (k.cekaTekst) return ['Tekst kote (<> = izmerena mera)', []];
      return ['Položaj kote ili [Tekst]', [['Tekst', 'T']]];
    },
    tacka(k, p, c, izvor) {
      if (!k.krug) {
        const e = c.najblizi(p);
        if (!e || (e.type !== 'CIRCLE' && e.type !== 'ARC')) return c.poruka('Izaberi krug ili luk.');
        k.krug = e.id; k.izbor = [e.id];
        c.zapisi('tacka', { k: ime, p, izvor, objekat: e.id });
        return undefined;
      }
      const kr = krugOd(k, c);
      if (!kr) { k.krug = null; k.izbor = []; return c.poruka('Krug više ne postoji; izaberi ponovo.'); }
      const n = KOTA.radijalna(kr, p, vrsta, k.razmera, k.stil);
      c.snimak();
      const e = { id: c.novId(), type: 'DIMENSION', p1: U.zaokruzi(n.p1), p2: U.zaokruzi(n.p2),
        kota: { ...n.kota, d15: U.zaokruzi(n.kota.d15) }, text: k.tekst || '', layer: SLOJ_KOTA, pogled: c.S.pogled };
      c.S.ent.push(e);
      const m = KOTA.mera(n);   // mera pre zaokruzivanja tacaka na 1e-6 mm
      c.posle('kota', { id: e.id, vrsta, mera: +m.toFixed(6), p1: e.p1, d15: e.kota.d15, od: kr.id, ...(e.text ? { tekst: e.text } : {}), izvor });
      c.poruka(`Kota = ${KOTA.tekstKote(e)}`);
      return TIHO;
    },
    tekst(k, T, c) {
      if (!k.krug) return undefined;
      if (k.cekaTekst) { k.tekst = T === '<>' ? '' : T; k.cekaTekst = false; return true; }
      if (/^(T|TEKST|TEXT)$/.test(T)) { k.cekaTekst = true; return true; }
      return undefined;
    },
    enter(k) { if (k.cekaTekst) { k.cekaTekst = false; return true; } return false; },
    ortho: false,
    pregled(k, kur, ent, okvir) {
      const kr = k.krug && ent.find((x) => x.id === k.krug);
      if (!kr) return [];
      return DOC.segmentiUOkviru({ ...KOTA.radijalna(kr, kur, vrsta, k.razmera, k.stil), text: k.tekst || '' }, okvir);
    },
  };
}

/** TEXT (F67): tekst ide na svoj sloj, kao kote; podrazumevana visina je TEXTSIZE iz acadiso.dwt (2.5),
 *  dugmad nude cesce visine (ISO 3098: 2.5, 3.5, 5, 7). Sledeci red ide RAZMAK_REDOVA visina ispod (kao DTEXT).
 *  RAZMAK_REDOVA je izmeren u AutoCAD-u 2025 (11.12, stil Standard = arial.ttf): red ispod je 4.0160 za visinu 2.5
 *  i 8.0321 za visinu 5, i vodoravno i uspravno (tests/acad2025/text_2025.txt). */
const SLOJ_TEKSTA = 'TEKST';
const VISINA_TEKSTA = 2.5;
const VISINE_TEKSTA = Object.freeze([2.5, 3.5, 5, 7]);
/**
 * F78: razmera napomena (teksta i kota) crteza, ista kao razmera zaglavlja vezbe: 10 u crtezu u cm (V20, V21, slobodan
 * u cm), 1 u crtezu u mm. Crtez u cm se stampa 1:100, gde je 1 jedinica 0,1 mm na listu: tekst visine 2,5 mm na listu
 * je 25 jedinica, pa su ponudjene visine 25, 35, 50 i 70, a kota dobija razmeru 10 (kao DIMSCALE).
 */
const razmeraNapomena = (S) => { const r = S && S.v && S.v.razmeraZaglavlja; return Number.isFinite(r) && r > 1 ? r : 1; };
const MM_PO_JEDINICI = Object.freeze({ mm: 1, cm: 10, m: 1000 });
/** Dodatak upitu visine u crtezu sa razmerom napomena: koliko je visina h (jedinice crteza) u mm na listu 1:100. */
const naListu = (k, h) => (k.r > 1 ? ` (${String(+((h * k.mm) / 100).toFixed(2)).replace('.', ',')} mm na listu 1:100)` : '');
/** Poslednja visina teksta se pamti uz razmeru napomena: visina iz crteza u mm ne prelazi u crtez u cm. */
const zapamtiVisinu = (k, S, v) => { k.visina = v; S.poslednjaVisina = v; S.poslednjaVisinaRazmera = k.r || 1; };
const RAZMAK_REDOVA = 1.60642;
/** HATCH: srafura ide na svoj sloj (kao HPLAYER), ne mesa se sa konturom i ne ocenjuje se. */
const SLOJ_SRAFURE = 'SRAFURA';
/** Povrsina za ispis: dve decimale, decimalni zarez. */
const povrsinaTekst = (m2) => m2.toFixed(2).replace('.', ',');
const MAX_TEKST = 200;
const fmtBroj = (v) => String(+(+v).toFixed(4));

/** OFFSET: rastojanja (mm) ponuđena dugmadima uz upit, da kucanje na telefonu ne bude obavezno. */
const OFFSET_RASTOJANJA = Object.freeze([5, 10, 15, 20, 25]);

const KOMANDE = {
  LINE: {
    alijasi: ['L'],
    upit: (k) => (k.poslednja
      ? ['Sledeća tačka', k.broj >= 2 ? [['Zatvori', 'C'], ['Poništi', 'U']] : [['Poništi', 'U']]]
      : ['Prva tačka', []]),
    tacka(k, p, c, izvor) {
      if (!k.poslednja) { k.prva = p; k.poslednja = p; c.zapisi('tacka', { k: 'LINE', p, izvor }); return; }
      c.snimak();
      const e = c.dodajLiniju(k.poslednja, p);
      if (!e) return;
      k.broj++; k.poslednja = p;
      c.posle('linija', { id: e.id, p1: e.p1, p2: e.p2, sloj: e.layer, pogled: e.pogled, izvor });
    },
    tekst(k, T, c) {
      if (!k.poslednja || (T !== 'C' && T !== 'U')) return undefined;
      if (T === 'C') {
        if (k.broj >= 2) { KOMANDE.LINE.tacka(k, k.prva, c, 'unos'); return KRAJ; }
        c.poruka('Zatvori traži bar dve linije.');
        return true;
      }
      if (k.broj === 0) { c.poruka('Nema linije za poništavanje.'); return true; }
      c.ponisti(); k.broj--;
      const e = c.S.ent[c.S.ent.length - 1];
      k.poslednja = k.broj && e ? e.p2 : k.prva;
      return true;
    },
    oslonac: (k) => k.poslednja,
    ortho: true,
    mere: (k) => (k.poslednja ? { vrsta: 'polarno', od: k.poslednja } : null),
    pregled: (k, kur) => (k.poslednja ? [[k.poslednja, kur]] : []),
  },

  /**
   * F87: PLINE (PL): polilinija kao u AutoCAD-u, jedan objekat od vise pravih stranica. Svaka tacka dodaje stranicu,
   * Zatvori (C) spaja kraj sa pocetkom, Poništi (U) skida poslednju stranicu, Enter ili Esc zavrsavaju (nacrtano ostaje).
   * Posle komande jedan U (Ctrl+Z) skida celu poliliniju.
   * Granica: bez lukova i sirine (Arc/Halfwidth/Width). Za ocenu i DXF polilinija se razlaze na linije.
   */
  PLINE: {
    alijasi: ['PL'],
    upit: (k) => (!k.tacke.length ? ['Početna tačka', []]
      : ['Sledeća tačka', k.tacke.length >= 3 ? [['Zatvori', 'C'], ['Poništi', 'U']] : k.tacke.length >= 2 ? [['Poništi', 'U']] : []]),
    tacka(k, p, c, izvor) {
      const t = k.tacke;
      if (!t.length) { t.push(p); c.zapisi('tacka', { k: 'PLINE', p, izvor }); return undefined; }
      const posl = t[t.length - 1];
      if (Math.hypot(p.x - posl.x, p.y - posl.y) < 1e-6) return c.poruka('Tačka je ista kao prethodna.');
      t.push(p);
      upisiPoliliniju(k, c, false, izvor);
      return undefined;
    },
    tekst(k, T, c) {
      if (!k.tacke.length) return undefined;
      const zatvori = /^(C|Z|CLOSE|ZATVORI)$/.test(T), ponisti = /^(U|UNDO|PONISTI|PONIŠTI)$/.test(T);
      if (!zatvori && !ponisti) return undefined;
      if (zatvori) {
        if (k.tacke.length >= 3) { upisiPoliliniju(k, c, true, 'unos'); return KRAJ; }
        c.poruka('Zatvori traži bar tri tačke.');
        return true;
      }
      if (k.tacke.length < 2) { c.poruka('Nema stranice za poništavanje.'); return true; }
      k.tacke.pop();
      if (k.tacke.length >= 2) upisiPoliliniju(k, c, false, 'unos');
      else {   // nijedna stranica: polilinije vise nema, a ni njenog snimka za U
        c.S.ent = c.S.ent.filter((x) => x.id !== k.id); k.id = null; c.S.undo.pop();
        c.zabelezi('polilinija', { id: null, temena: 1, izvor: 'unos' });
      }
      return true;
    },
    oslonac: (k) => k.tacke[k.tacke.length - 1] || null,
    ortho: true,
    mere: (k) => (k.tacke.length ? { vrsta: 'polarno', od: k.tacke[k.tacke.length - 1] } : null),
    pregled: (k, kur) => (k.tacke.length ? [[k.tacke[k.tacke.length - 1], kur]] : []),
  },

  RECTANG: {
    alijasi: ['REC'],
    upit: (k) => (k.p1 ? ['Drugi ugao (ili @širina,visina)', []] : ['Prvi ugao', []]),
    tacka(k, p, c, izvor) {
      if (!k.p1) { k.p1 = p; c.zapisi('tacka', { k: 'RECTANG', p, izvor }); return undefined; }
      c.snimak();
      const ids = uglovi(k.p1, p).map(([a, b]) => c.dodajLiniju(a, b)).filter(Boolean).map((e) => e.id);
      c.posle('pravougaonik', { p1: k.p1, p2: p, ids, sloj: c.S.sloj, pogled: c.S.pogled, izvor });
      return TIHO;
    },
    oslonac: (k) => k.p1,
    ortho: false,
    mere: (k) => (k.p1 ? { vrsta: 'pravougaono', od: k.p1 } : null),
    pregled: (k, kur) => (k.p1 ? uglovi(k.p1, kur) : []),
  },

  ERASE: {
    alijasi: ['E'],
    upit: (k) => (k.prozor ? UPIT_PROZORA : ['Izaberi objekat za brisanje ili ugao prozora (↵ kraj)', []]),
    /** Klik na objekat brise taj objekat; klik u prazno otvara prozor i brise sve sto prozor izabere. */
    tacka(k, p, c) {
      const ids = klikIzbora(k, p, c);
      if (!ids.length) return undefined;
      c.snimak();
      c.S.ent = c.S.ent.filter((x) => !ids.includes(x.id));
      c.posle('brisanje', ids.length === 1 ? { id: ids[0] } : { ids });
      return undefined;
    },
  },

  OFFSET: {
    alijasi: ['O'],
    pocetak: (k, S) => { k.posl = S.poslednjiOffset; },
    // rastojanje se bira dugmetom (telefon: bez tastature) ili se kuca; „↵ 10“ ponavlja poslednje
    upit: (k) => (k.dist == null
      ? [`Rastojanje${k.posl != null ? ' <' + k.posl + '>' : ''}`,
        [...(k.posl != null ? [['↵ ' + k.posl, '']] : []), ...OFFSET_RASTOJANJA.filter((d) => d !== k.posl).map((d) => [String(d), String(d)])]]
      : k.cilj ? ['Strana na koju se pomera', []] : ['Izaberi objekat (↵ kraj)', []]),
    tacka(k, p, c) {
      if (k.dist == null) return c.poruka('Prvo izaberi rastojanje dugmetom ili ga upiši.');
      if (!k.cilj) {
        const e = c.najblizi(p);
        if (!e) return c.poruka('Nema objekta ispod kursora.');
        if (e.type === 'HATCH' || (!DOC.jePrava(e) && e.type !== 'LWPOLYLINE' && !(e.center && e.r > 0))) return c.poruka('OFFSET radi sa linijama, polilinijama, krugovima i lukovima.');   // F67: tekst i kote nemaju offset
        k.cilj = e.id; k.izbor = [e.id];
        return undefined;
      }
      const e = nadji(c.S, k.cilj);
      const strana = stranaOffseta(e, p);
      const oblik = e.type === 'LWPOLYLINE' ? [CMD.offsetPolilinija(e, strana * k.dist)].filter(Boolean) : CMD.offsetEntity(e, strana * k.dist);   // F87: polilinija ostaje jedna
      k.cilj = null; k.izbor = [];
      if (!oblik.length) return c.poruka('Rastojanje je veće od poluprečnika; na tu stranu nema offseta.');
      c.snimak();
      const nove = oblik.map((n) => c.uCrtez(n, e));
      c.posle('offset', { od: e.id, dist: k.dist, strana, ids: nove.map((n) => n.id) });
      return undefined;
    },
    tekst(k, T, c) {
      if (k.dist != null) return undefined;
      const d = U.broj(T);
      if (d == null || d <= 0) { c.poruka('Rastojanje mora biti pozitivan broj.'); return true; }
      k.dist = d; c.S.poslednjiOffset = d;
      return true;
    },
    enter(k) {
      if (k.dist != null || k.posl == null) return false;
      k.dist = k.posl;
      return true;
    },
  },

  TRIM: {
    alijasi: ['TR'],
    upit: () => ['Klikni deo linije koji se odseca (↵ kraj)', []],
    tacka(k, p, c) {
      const r = CMD.trimAt(c.S.ent.filter((e) => SLJ.vidljiv(c.S, e.layer)), p);   // F87: iskljucen sloj se ne vidi, pa ni ne sece
      if (r.error) return c.poruka(r.error);
      const stari = nadji(c.S, r.remove[0]);
      if (stari && SLJ.zakljucan(c.S, stari.layer)) return c.poruka(`Sloj ${stari.layer} je zaključan (Lock): objekat se ne menja.`);
      c.snimak();
      c.S.ent = c.S.ent.filter((x) => !r.remove.includes(x.id));
      const nove = r.replace.map((n) => c.uCrtez(n, stari));
      c.posle('trim', { ukloni: r.remove, ids: nove.map((n) => n.id), p });
      return undefined;
    },
  },

  MOVE: {
    alijasi: ['M'],
    bira: true,
    upit: (k) => (!k.baza ? ['Bazna tačka', []] : ['Druga tačka', []]),
    mere: (k) => (k.baza ? { vrsta: 'polarno', od: k.baza } : null),
    tacka(k, p, c) {
      if (!k.baza) { k.baza = p; return undefined; }
      const dx = p.x - k.baza.x, dy = p.y - k.baza.y;
      c.snimak();
      const pomereni = new Map(CMD.moveEntities(izabrani(k, c.S.ent), dx, dy).map((e) => [e.id, e]));
      c.S.ent = c.S.ent.map((e) => (pomereni.has(e.id) ? zaokruziObjekat(pomereni.get(e.id)) : e));
      c.posle('pomeranje', { ids: k.izbor, dx, dy });
      return TIHO;
    },
    oslonac: (k) => k.baza,
    ortho: true,
    pregled: pregledPomaka,
  },

  COPY: {
    alijasi: ['CO', 'CP'],
    bira: true,
    upit: (k) => (!k.baza ? ['Bazna tačka', []] : ['Druga tačka (↵ kraj)', []]),
    mere: (k) => (k.baza ? { vrsta: 'polarno', od: k.baza } : null),
    /** Kao u AutoCAD-u: posle bazne tacke svaka sledeca tacka daje jos jednu kopiju, dok se ne pritisne Enter. */
    tacka(k, p, c) {
      if (!k.baza) { k.baza = p; return undefined; }
      const dx = p.x - k.baza.x, dy = p.y - k.baza.y;
      c.snimak();
      const izvor = izabrani(k, c.S.ent);
      const ids = CMD.moveEntities(izvor, dx, dy).map((n, i) => c.uCrtez(n, izvor[i]).id);
      c.posle('kopija', { od: k.izbor.slice(), dx, dy, ids });
      return undefined;
    },
    oslonac: (k) => k.baza,
    ortho: true,
    pregled: pregledPomaka,
  },

  MIRROR: {
    alijasi: ['MI'],
    bira: true,
    upit: (k) => (!k.osa1 ? ['Prva tačka ose ogledanja', []]
      : !k.osa2 ? ['Druga tačka ose ogledanja', []]
        : ['Obrisati izvorne objekte? <Ne>', [['Da', 'D'], ['Ne', 'N']]]),
    tacka(k, p, c) {
      if (!k.osa1) { k.osa1 = p; return undefined; }
      if (k.osa2) return c.poruka('Odgovori Da ili Ne (↵ = Ne).');
      if (Math.hypot(p.x - k.osa1.x, p.y - k.osa1.y) < 1e-6) return c.poruka('Druga tačka ose mora se razlikovati od prve.');
      k.osa2 = p;
      return undefined;
    },
    tekst(k, T, c) {
      if (!k.osa2) return undefined;
      if (/^(D|DA|Y|YES)$/.test(T)) return ogledaj(k, c, true);
      if (/^(N|NE|NO)$/.test(T)) return ogledaj(k, c, false);
      c.poruka('Odgovori Da ili Ne (↵ = Ne).');
      return true;
    },
    enter(k, c) {
      if (k.osa2) ogledaj(k, c, false);   // Enter = podrazumevano Ne; komanda se zatim zavrsava
      return false;
    },
    oslonac: (k) => k.osa1,
    ortho: true,
    pregled: (k, kur, ent, okvir) => {
      if (!k.osa1) return [];
      const osa2 = k.osa2 || kur;
      const slika = CMD.mirrorEntities(izabrani(k, ent), k.osa1, { x: osa2.x - k.osa1.x, y: osa2.y - k.osa1.y });
      return [[k.osa1, osa2], ...delovi(slika, okvir)];
    },
  },

  ARRAY: {
    alijasi: ['AR'],
    bira: true,
    upit(k) {
      if (!k.tip) return ['Tip niza <Pravougaoni>', [['Pravougaoni', 'R'], ['Polarni', 'PO']]];
      const q = pitanjeNiza(k);
      return [q.upit + (q.pod != null ? ` <${q.pod}>` : ''), []];
    },
    tacka(k, p, c) {
      if (!k.tip) return c.poruka('Izaberi tip niza: Pravougaoni ili Polarni.');
      const q = pitanjeNiza(k);
      if (!q.tacka) return c.poruka(`${q.upit}: upiši broj.`);
      k[q.kljuc] = p;
      return undefined;
    },
    tekst(k, T, c) {
      if (!k.tip) {
        const tip = TIP_NIZA[T];
        if (!tip) { c.poruka('Tip niza: R (pravougaoni) ili PO (polarni).'); return true; }
        k.tip = tip;
        return true;
      }
      const q = pitanjeNiza(k);
      if (q.tacka) return undefined;   // centar se cita kao tacka
      const v = U.broj(T);
      const greska = v == null ? 'upiši broj.' : q.provera(v, k);
      if (greska) { c.poruka(`${q.upit}: ${greska}`); return true; }
      return odgovorNiza(k, q, v, c);
    },
    enter(k, c) {
      if (!k.tip) { k.tip = 'R'; return true; }
      const q = pitanjeNiza(k);
      if (q.pod == null) { c.poruka(`${q.upit}: nema podrazumevane vrednosti, upiši je.`); return true; }
      const greska = q.provera(q.pod, k);
      if (greska) { c.poruka(`${q.upit}: ${greska}`); return true; }
      return odgovorNiza(k, q, q.pod, c) !== KRAJ;   // false = niz je napravljen, komanda se zavrsava
    },
  },

  XLINE: {
    alijasi: ['XL'],
    upit(k) {
      if (k.trazeUgao) return ['Ugao prave u stepenima', []];
      if (k.smer || k.p) return [`Kroz tačku${k.smerIme ? ' (' + k.smerIme + ')' : ''} (↵ kraj)`, []];
      return ['Tačka ili [Hor/Ver/Ugao]', [['Hor', 'H'], ['Ver', 'V'], ['Ugao', 'A']]];
    },
    /** Kao u AutoCAD-u: prva tacka pa svaka tacka "kroz" daje novu pravu kroz prvu tacku;
     *  posle Hor, Ver ili Ugao svaka tacka daje pravu tog pravca kroz sebe. Enter zavrsava. */
    tacka(k, p, c, izvor) {
      if (k.trazeUgao) return c.poruka('Upiši ugao u stepenima (npr. 30).');
      if (!k.smer && !k.p) { k.p = p; c.zapisi('tacka', { k: 'XLINE', p, izvor }); return undefined; }
      const [a, b] = pravaKroz(k, p);
      if (Math.hypot(b.x - a.x, b.y - a.y) < 1e-6) return c.poruka('Tačka kroz koju prolazi prava mora se razlikovati od prve.');
      c.snimak();
      const e = c.dodaj({ type: 'XLINE', p1: a, p2: b });
      c.posle('xlinija', { id: e.id, p1: e.p1, p2: e.p2, sloj: e.layer, pogled: e.pogled, izvor });
      return undefined;
    },
    tekst(k, T, c) {
      if (k.trazeUgao) {
        const v = U.broj(T);
        if (v == null) { c.poruka('Ugao prave: upiši broj stepeni.'); return true; }
        const r = (v * Math.PI) / 180;
        k.trazeUgao = false; k.smer = { x: 1000 * Math.cos(r), y: 1000 * Math.sin(r) }; k.smerIme = `${v}°`;
        return true;
      }
      if (k.smer || k.p) return undefined;   // tacka "kroz"
      const smer = SMER_PRAVE[T];
      if (!smer) return undefined;            // prva tacka
      if (smer === 'A') k.trazeUgao = true;
      else { k.smer = smer.v; k.smerIme = smer.ime; }
      return true;
    },
    oslonac: (k) => k.p,
    ortho: true,
    pregled(k, kur, ent, okvir) {
      if (k.trazeUgao || (!k.smer && !k.p)) return [];
      const [a, b] = pravaKroz(k, kur);
      return Math.hypot(b.x - a.x, b.y - a.y) < 1e-6 ? [] : DOC.segmentiUOkviru({ type: 'XLINE', p1: a, p2: b }, okvir);
    },
  },

  CIRCLE: {
    alijasi: ['C'],
    upit(k) {
      if (k.nacin) return [KRUG_NACIN[k.nacin].upiti[k.tacke.length], []];
      if (!k.centar) return ['Centar kruga ili [3T/2T]', [['3T', '3P'], ['2T', '2P']]];
      return k.precnik ? ['Prečnik', []] : ['Poluprečnik ili [Prečnik]', [['Prečnik', 'D']]];
    },
    /** Kao u AutoCAD-u: centar pa poluprecnik (tacka ili broj), opcija Precnik; 3T kroz tri tacke, 2T krajevi precnika. */
    tacka(k, p, c, izvor) {
      if (k.nacin) {
        k.tacke.push(p);
        if (k.tacke.length < KRUG_NACIN[k.nacin].upiti.length) return undefined;
        const kr = KRUG_NACIN[k.nacin].krug(k.tacke);
        if (!kr) { k.tacke.pop(); return c.poruka('Tačke su na istoj pravoj; izaberi drugu.'); }
        return napraviKrug(kr.center, kr.r, c, izvor);
      }
      if (!k.centar) { k.centar = p; c.zapisi('tacka', { k: 'CIRCLE', p, izvor }); return undefined; }
      const d = Math.hypot(p.x - k.centar.x, p.y - k.centar.y);
      return napraviKrug(k.centar, k.precnik ? d / 2 : d, c, izvor);
    },
    tekst(k, T, c) {
      if (k.nacin) return undefined;
      if (!k.centar) {
        const nacin = { '3P': '3P', '3T': '3P', '2P': '2P', '2T': '2P' }[T];
        if (!nacin) return undefined;   // centar
        k.nacin = nacin; k.tacke = [];
        return true;
      }
      if (!k.precnik && /^(D|P|PRECNIK|PREČNIK|DIAMETER)$/.test(T)) { k.precnik = true; return true; }
      const v = U.broj(T);
      if (v == null) return undefined;   // tacka, npr. @25,0
      if (v <= 0) { c.poruka((k.precnik ? 'Prečnik' : 'Poluprečnik') + ' mora biti pozitivan broj.'); return true; }
      return napraviKrug(k.centar, k.precnik ? v / 2 : v, c, 'unos');
    },
    oslonac: (k) => (k.nacin ? k.tacke[k.tacke.length - 1] : k.centar),
    ortho: false,
    mere: (k) => (!k.nacin && k.centar ? { vrsta: 'krug', od: k.centar, precnik: !!k.precnik } : null),
    pregled(k, kur, ent, okvir) {
      if (k.nacin) {
        if (!k.tacke.length) return [];
        const kr = KRUG_NACIN[k.nacin].krug([...k.tacke, kur]);
        return [[k.tacke[k.tacke.length - 1], kur], ...(kr ? DOC.segmentiUOkviru({ type: 'CIRCLE', ...kr }, okvir) : [])];
      }
      if (!k.centar) return [];
      const d = Math.hypot(kur.x - k.centar.x, kur.y - k.centar.y);
      return [[k.centar, kur], ...DOC.segmentiUOkviru({ type: 'CIRCLE', center: k.centar, r: k.precnik ? d / 2 : d }, okvir)];
    },
  },

  ARC: {
    alijasi: ['A'],
    upit(k) {
      if (k.poCentru) return [!k.centar ? 'Centar luka' : !k.pocetak ? 'Početna tačka luka' : 'Krajnja tačka luka (luk ide suprotno kazaljci)', []];
      return [['Početna tačka luka ili [Centar]', 'Druga tačka luka', 'Krajnja tačka luka'][k.tacke.length], k.tacke.length ? [] : [['Centar', 'C']]];
    },
    /** Kao u AutoCAD-u: tri tacke (pocetak, tacka na luku, kraj) ili Centar, pocetak, kraj (CCW). */
    tacka(k, p, c, izvor) {
      if (k.poCentru) {
        if (!k.centar) { k.centar = p; c.zapisi('tacka', { k: 'ARC', p, izvor }); return undefined; }
        if (!k.pocetak) {
          if (Math.hypot(p.x - k.centar.x, p.y - k.centar.y) < 1e-6) return c.poruka('Početna tačka mora se razlikovati od centra.');
          k.pocetak = p;
          return undefined;
        }
        const luk = DOC.lukOdCentra(k.centar, k.pocetak, p);
        return luk ? napraviLuk(luk, c, izvor) : c.poruka('Krajnja tačka mora dati drugi ugao od početne.');
      }
      if (p && p._luk) return napraviLuk(p._luk, c, izvor);
      if (!k.tacke.length) c.zapisi('tacka', { k: 'ARC', p, izvor });
      k.tacke.push(p);
      if (k.tacke.length < 3) return undefined;
      const luk = DOC.lukKrozTriTacke(...k.tacke);
      if (!luk) { k.tacke.pop(); return c.poruka('Tačke su na istoj pravoj; izaberi drugu krajnju tačku.'); }
      return napraviLuk(luk, c, izvor);
    },
    tekst(k, T) {
      if (k.poCentru || k.tacke.length || !/^(C|CE|CENTAR|CENTER)$/.test(T)) return undefined;
      k.poCentru = true;
      return true;
    },
    oslonac: (k) => (k.poCentru ? k.pocetak || k.centar : k.tacke[k.tacke.length - 1]),
    mere: (k) => (!k.poCentru && k.tacke.length === 1 ? { vrsta: 'luk', od: k.tacke[0] } : null),
    ortho: false,
    pregled(k, kur, ent, okvir) {
      const luk = (e) => (e ? DOC.segmentiUOkviru(e, okvir) : []);
      if (k.poCentru) return !k.centar ? [] : !k.pocetak ? [[k.centar, kur]] : [[k.centar, kur], ...luk(DOC.lukOdCentra(k.centar, k.pocetak, kur))];
      if (k.tacke.length === 1 && kur && kur._luk) return luk(kur._luk);
      if (k.tacke.length === 1) return [[k.tacke[0], kur]];
      if (k.tacke.length === 2) return luk(DOC.lukKrozTriTacke(k.tacke[0], k.tacke[1], kur));
      return [];
    },
  },

  FILLET: {
    alijasi: ['F'],
    pocetak: (k, S) => { k.r = S.poslednjiRadijus || 0; },
    upit(k) {
      if (k.trazi) return [`Poluprečnik zaobljenja <${k.r}>`, []];
      return k.prva ? ['Druga linija', []] : [`Prva linija ili [Poluprečnik] (R = ${k.r})`, [['Poluprečnik', 'R']]];
    },
    /** Kao u AutoCAD-u: dve linije, ostaju delovi na koje je kliknuto; R = 0 spaja ih u oštar ugao. */
    tacka(k, p, c) {
      if (k.trazi) return c.poruka('Upiši poluprečnik (0 = oštar ugao).');
      return biraUgao(k, p, c, (A, pa, B, pb) => CMD.filletLinije(A, pa, B, pb, k.r), 'arc', 'zaobljenje', { r: k.r });
    },
    tekst(k, T, c) {
      if (k.trazi) {
        const v = U.broj(T);
        if (v == null || v < 0) { c.poruka('Poluprečnik mora biti broj 0 ili veći.'); return true; }
        k.r = v; c.S.poslednjiRadijus = v; k.trazi = false;
        return true;
      }
      if (k.prva || !/^(R|P|POLUPRECNIK|POLUPREČNIK|RADIUS)$/.test(T)) return undefined;
      k.trazi = true;
      return true;
    },
    enter(k) {
      if (!k.trazi) return false;
      k.trazi = false;   // Enter zadrzava poluprecnik
      return true;
    },
  },

  CHAMFER: {
    alijasi: ['CHA'],
    pocetak: (k, S) => { const d = S.poslednjiRez || [0, 0]; k.d1 = d[0]; k.d2 = d[1]; },
    upit(k) {
      if (k.trazi === 'd1') return [`Prva dužina reza <${k.d1}>`, []];
      if (k.trazi === 'd2') return [`Druga dužina reza <${k.nova}>`, []];
      return k.prva ? ['Druga linija', []] : [`Prva linija ili [Dužine] (D1 = ${k.d1}, D2 = ${k.d2})`, [['Dužine', 'D']]];
    },
    /** Kao u AutoCAD-u: prva dužina se odseca od prve linije, druga od druge (meri se od ugla). */
    tacka(k, p, c) {
      if (k.trazi) return c.poruka('Upiši dužinu reza (0 = oštar ugao).');
      return biraUgao(k, p, c, (A, pa, B, pb) => CMD.chamferLinije(A, pa, B, pb, k.d1, k.d2), 'extra', 'zakosenje', { d1: k.d1, d2: k.d2 });
    },
    tekst(k, T, c) {
      if (k.trazi) {
        const v = U.broj(T);
        if (v == null || v < 0) { c.poruka('Dužina reza mora biti broj 0 ili veći.'); return true; }
        return duzinaReza(k, v, c);
      }
      if (k.prva || !/^(D|DUZINE|DUŽINE|DISTANCE)$/.test(T)) return undefined;
      k.trazi = 'd1';
      return true;
    },
    enter(k, c) {
      if (!k.trazi) return false;
      return duzinaReza(k, k.trazi === 'd1' ? k.d1 : k.nova, c);   // Enter prihvata ponudjenu duzinu
    },
  },

  DIMLINEAR: {
    alijasi: ['DLI', 'DIMLIN', 'DIM'],   // DIM je u AutoCAD-u opsta komanda kotiranja (traka Annotation); ovde vodi na linearnu kotu
    pocetak: (k, S) => { k.razmera = razmeraNapomena(S); k.stil = S.dimstil; },
    upit(k) {
      if (!k.a) return ['Početak prve pomoćne linije (OSNAP na teme, ivicu ili centar)', []];
      if (!k.b) return ['Početak druge pomoćne linije', []];
      if (k.cekaTekst) return ['Tekst kote (<> = izmerena mera, npr. (<>) za pomoćnu)', []];
      return ['Položaj kotne linije (klik ili rastojanje, npr. 10) ili [Tekst/Hor/Ver]', [['Tekst', 'T'], ['Hor', 'H'], ['Ver', 'V']]];
    },
    /** F86: posle druge tacke DYN nudi rastojanje kotne linije od objekta (otkucano 10 = kotna linija 10 od ivice). */
    mere: (k) => (k.a && k.b && !k.cekaTekst ? { vrsta: 'odmak', od: k.b, osnova: (kur) => KOTA.osnovaOdmaka(k.a, k.b, kur, 0, k.smer) } : null),
    /** Kao u AutoCAD-u: dve tacke pocetka pomocnih linija, pa polozaj kotne linije; iznad/ispod = horizontalna, levo/desno = vertikalna. */
    tacka(k, p, c, izvor) {
      if (!k.a) { k.a = p; c.zapisi('tacka', { k: 'DIMLINEAR', p, izvor }); return undefined; }
      if (!k.b) {
        if (Math.hypot(p.x - k.a.x, p.y - k.a.y) < 1e-6) return c.poruka('Druga tačka je ista kao prva.');
        k.b = p; c.zapisi('tacka', { k: 'DIMLINEAR', p, izvor }); return undefined;
      }
      const n = KOTA.linearna(k.a, k.b, p, k.smer, k.razmera, k.stil);
      const m = KOTA.mera(n);
      if (!(m >= 1e-6)) { c.poruka('Tačke se ne razlikuju u tom pravcu: kota bi bila 0. Izaberi Hor ili Ver.'); return undefined; }
      c.snimak();
      const e = { id: c.novId(), ...zaokruziObjekat(n), kota: { ...n.kota, d13: U.zaokruzi(n.kota.d13), d14: U.zaokruzi(n.kota.d14) },
        text: k.tekst || '', layer: SLOJ_KOTA, pogled: c.S.pogled };
      c.S.ent.push(e);
      c.posle('kota', { id: e.id, mera: +m.toFixed(6), d13: e.kota.d13, d14: e.kota.d14, ugao: e.kota.ugao === KOTA.VER ? 90 : 0, ...(e.text ? { tekst: e.text } : {}), izvor });
      c.poruka(`Kota = ${KOTA.tekstKote(e)}`);
      return TIHO;
    },
    tekst(k, T, c) {
      if (!k.b) return undefined;
      if (k.cekaTekst) { k.tekst = T === '<>' ? '' : T; k.cekaTekst = false; return true; }
      if (/^(H|HOR|HORIZONTAL)$/.test(T)) { k.smer = 'H'; return true; }
      if (/^(V|VER|VERTICAL)$/.test(T)) { k.smer = 'V'; return true; }
      if (/^(T|TEKST|TEXT)$/.test(T)) { k.cekaTekst = true; return true; }
      return undefined;
    },
    enter(k) { if (k.cekaTekst) { k.cekaTekst = false; return true; } return false; },
    oslonac: (k) => k.b || k.a,
    ortho: false,
    pregled(k, kur, ent, okvir) {
      if (!k.a) return [];
      if (!k.b) return [[k.a, kur]];
      return DOC.segmentiUOkviru(KOTA.linearna(k.a, k.b, kur, k.smer, k.razmera, k.stil), okvir);
    },
  },

  /**
   * F86: DIMALIGNED (DAL): kota paralelna sa kosom ivicom, kao u AutoCAD-u. Dve tacke pocetka pomocnih linija, pa
   * polozaj kotne linije (klik ili otkucano rastojanje od ivice); meri se stvarna duzina, ne vodoravni ili uspravni deo.
   */
  DIMALIGNED: {
    alijasi: ['DAL', 'DIMALI'],
    pocetak: (k, S) => { k.razmera = razmeraNapomena(S); k.stil = S.dimstil; },
    upit(k) {
      if (!k.a) return ['Početak prve pomoćne linije (OSNAP na teme)', []];
      if (!k.b) return ['Početak druge pomoćne linije', []];
      if (k.cekaTekst) return ['Tekst kote (<> = izmerena mera)', []];
      return ['Položaj kotne linije, paralelno sa ivicom (klik ili rastojanje, npr. 10) ili [Tekst]', [['Tekst', 'T']]];
    },
    mere: (k) => (k.a && k.b && !k.cekaTekst ? { vrsta: 'odmak', od: k.b, osnova: (kur) => KOTA.osnovaOdmaka(k.a, k.b, kur, 1) } : null),
    tacka(k, p, c, izvor) {
      if (!k.a) { k.a = p; c.zapisi('tacka', { k: 'DIMALIGNED', p, izvor }); return undefined; }
      if (!k.b) {
        if (Math.hypot(p.x - k.a.x, p.y - k.a.y) < 1e-6) return c.poruka('Druga tačka je ista kao prva.');
        k.b = p; c.zapisi('tacka', { k: 'DIMALIGNED', p, izvor }); return undefined;
      }
      const n = KOTA.poravnata(k.a, k.b, p, k.razmera, k.stil);
      if (!n) return c.poruka('Tačke se ne razlikuju: kota bi bila 0.');
      const m = KOTA.mera(n);
      c.snimak();
      const e = { id: c.novId(), ...zaokruziObjekat(n), kota: { ...n.kota, d13: U.zaokruzi(n.kota.d13), d14: U.zaokruzi(n.kota.d14) },
        text: k.tekst || '', layer: SLOJ_KOTA, pogled: c.S.pogled };
      c.S.ent.push(e);
      c.posle('kota', { id: e.id, vrsta: 1, mera: +m.toFixed(6), d13: e.kota.d13, d14: e.kota.d14, ...(e.text ? { tekst: e.text } : {}), izvor });
      c.poruka(`Kota = ${KOTA.tekstKote(e)} (poravnata: stvarna dužina kose ivice)`);
      return TIHO;
    },
    tekst(k, T) {
      if (!k.b) return undefined;
      if (k.cekaTekst) { k.tekst = T === '<>' ? '' : T; k.cekaTekst = false; return true; }
      if (/^(T|TEKST|TEXT)$/.test(T)) { k.cekaTekst = true; return true; }
      return undefined;
    },
    enter(k) { if (k.cekaTekst) { k.cekaTekst = false; return true; } return false; },
    oslonac: (k) => k.b || k.a,
    ortho: false,
    pregled(k, kur, ent, okvir) {
      if (!k.a) return [];
      if (!k.b) return [[k.a, kur]];
      const n = KOTA.poravnata(k.a, k.b, kur, k.razmera, k.stil);
      return n ? DOC.segmentiUOkviru(n, okvir) : [];
    },
  },

  /**
   * F86: DIMSTYLE (D): stil kota ISO-25 kao Modify Dimension Style u AutoCAD-u, u komandnoj liniji:
   * odmak pomocne linije od objekta (DIMEXO), prepust (DIMEXE), razmak teksta (DIMGAP), visina teksta (DIMTXT),
   * strelica (DIMASZ). Kao u AutoCAD-u, izmena stila menja i kote koje su vec nacrtane (jedan U je vraca).
   * Vrednosti su na papiru (mm); u crtezu u cm mnozi ih razmera napomena (kao DIMSCALE).
   */
  DIMSTYLE: {
    alijasi: ['D', 'DST', 'DIMSTY', 'DDIM'],
    pocetak: (k, S) => { k.stil = { ...KOTA.STIL, ...KOTA.ociscenStil(S.dimstil) }; },
    upit(k) {
      if (k.trazi) {
        const st = STIL_KOTE.find((x) => x.k === k.trazi);
        return [`${st.natpis} (${KOTA.PROMENLJIVE_STILA[st.k]}) <${fmtBroj(k.stil[st.k])}>`, [['↵ ' + fmtBroj(k.stil[st.k]), ''], ...st.ponuda.filter((v) => v !== k.stil[st.k]).map((v) => [String(v), String(v)])]];
      }
      const opis = STIL_KOTE.map((x) => `${x.kratko} ${fmtBroj(k.stil[x.k])}`).join(' · ');
      return [`Stil kota ISO-25: ${opis} · izaberi šta menjaš (↵ kraj)`, [...STIL_KOTE.map((x) => [x.dugme, x.opcija]), ['ISO-25', 'ISO']]];
    },
    tacka(k, p, c) { return c.poruka('DIMSTYLE: izaberi veličinu dugmetom ili je upiši (npr. O za odmak), ↵ završava.'); },
    tekst(k, T, c) {
      if (k.trazi) {
        const v = U.broj(T), st = STIL_KOTE.find((x) => x.k === k.trazi);
        if (v == null || v < 0 || (st.pozitivno && v === 0)) { c.poruka(`${st.natpis}: upiši broj${st.pozitivno ? ' veći od 0' : ' 0 ili veći'} (mm na papiru).`); return true; }
        k.stil[k.trazi] = v; k.trazi = null;
        return primeniStilKota(k, c);
      }
      if (T === 'ISO' || T === 'ISO-25' || T === 'ISO25') { k.stil = { ...KOTA.STIL }; return primeniStilKota(k, c); }
      const st = STIL_KOTE.find((x) => x.opcija === T || x.reci.includes(T));
      if (!st) { c.poruka('DIMSTYLE: O odmak, P prepust, R razmak teksta, V visina teksta, S strelica, ISO vraća ISO-25.'); return true; }
      k.trazi = st.k;
      return true;
    },
    enter(k) {
      if (!k.trazi) return false;
      k.trazi = null;   // Enter zadrzava vrednost
      return true;
    },
  },

  DIMDIAMETER: radijalnaKomanda(3, ['DDI', 'DIMDIA']),
  DIMRADIUS: radijalnaKomanda(4, ['DRA', 'DIMRAD']),

  /** CENTERMARK (CM): krst kroz centar kruga ili luka na sloju OSE, prepust CENTEREXE; ponavlja se do Enter, kao u AutoCAD-u. */
  CENTERMARK: {
    alijasi: ['CM'],
    upit: () => ['Izaberi krug ili luk za oznaku centra', []],
    tacka(k, p, c, izvor) {
      const e = c.najblizi(p);
      if (!e || (e.type !== 'CIRCLE' && e.type !== 'ARC')) return c.poruka('Izaberi krug ili luk.');
      c.snimak();
      const ids = OSE.oznakaCentra(e).map(([a, b]) => c.uCrtez({ type: 'LINE', p1: a, p2: b }, { pogled: e.pogled, layer: SLOJ_OSA }).id);
      k.broj++;
      c.posle('oznaka-centra', { ids, od: e.id, centar: e.center, r: e.r, izvor });
      return undefined;
    },
    ortho: false,
  },

  /** CENTERLINE (CL): osa na sredini izmedju dve paralelne ivice (valjak ili rupa u nacrtu i bokocrtu), prepust CENTEREXE. */
  CENTERLINE: {
    alijasi: ['CL'],
    upit: (k) => [k.prva ? 'Izaberi drugu liniju' : 'Izaberi prvu liniju', []],
    tacka(k, p, c, izvor) {
      const e = c.najblizi(p);
      if (!e || e.type !== 'LINE') return c.poruka('Izaberi liniju.');
      const a = k.prva && nadji(c.S, k.prva);
      if (!a) { k.prva = e.id; k.izbor = [e.id]; c.zapisi('tacka', { k: 'CENTERLINE', p, izvor, objekat: e.id }); return undefined; }
      if (a.id === e.id) return c.poruka('Izaberi drugu liniju.');
      const s = OSE.srednjaLinija(a, e);
      if (!s) return c.poruka('Linije nisu paralelne (ili leže na istoj pravoj): osa ide između paralelnih ivica.');
      c.snimak();
      const n = c.uCrtez({ type: 'LINE', p1: s[0], p2: s[1] }, { pogled: a.pogled, layer: SLOJ_OSA });
      c.posle('osa', { id: n.id, p1: n.p1, p2: n.p2, od: [a.id, e.id], izvor });
      return TIHO;
    },
    ortho: false,
  },

  /**
   * TEXT (DT, DTEXT), F67: jedan red teksta kao DTEXT u AutoCAD-u: pocetna tacka (levo, na osnovnoj liniji), visina,
   * ugao, pa redovi teksta; svaki Enter daje sledeci red ispod, Enter u praznom redu zavrsava. Klik dok se kuca
   * pocinje novi tekst na tom mestu. Visina i ugao mogu i tackom (rastojanje i pravac od pocetne tacke).
   * Tekst ide na sloj TEKST (kao kote na KOTE), ne ocenjuje se, a ulazi u DXF i na list Štampe A4.
   */
  TEXT: {
    alijasi: ['DT', 'DTEXT'],
    pocetak: (k, S) => {
      k.r = razmeraNapomena(S);
      k.visine = VISINE_TEKSTA.map((v) => +(v * k.r).toFixed(6));
      k.podV = S.poslednjaVisina > 0 && (S.poslednjaVisinaRazmera || 1) === k.r ? S.poslednjaVisina : k.visine[0];
      k.podU = S.poslednjiUgaoTeksta || 0;
      k.mm = MM_PO_JEDINICI[S.v && S.v.jedinica] || 1;
    },
    upit(k) {
      if (!k.p) return ['Početna tačka teksta', []];
      if (k.visina == null) return [`Visina <${fmtBroj(k.podV)}>${naListu(k, k.podV)}`, [['↵ ' + fmtBroj(k.podV), ''], ...k.visine.filter((v) => v !== k.podV).map((v) => [fmtBroj(v), String(v)])]];
      if (k.ugao == null) return [`Ugao teksta <${fmtBroj(k.podU)}>`, [['↵ ' + fmtBroj(k.podU), ''], ...[0, 90].filter((u) => u !== k.podU).map((u) => [String(u), String(u)])]];
      return ['Upiši tekst (↵ u praznom redu završava)', []];
    },
    tacka(k, p, c, izvor) {
      if (!k.p || (k.visina != null && k.ugao != null)) {   // pocetak, ili klik dok se kuca: nov tekst na tom mestu
        k.p = p; k.red = 0;
        c.zapisi('tacka', { k: 'TEXT', p, izvor });
        return undefined;
      }
      const d = Math.hypot(p.x - k.p.x, p.y - k.p.y);
      if (k.visina == null) {
        if (!(d >= 1e-6)) return c.poruka('Visina mora biti veća od 0.');
        zapamtiVisinu(k, c.S, +d.toFixed(6));
        // F78: klik na ovom upitu zadaje visinu rastojanjem od pocetne tacke (kao u AutoCAD-u); student to mora da vidi
        c.poruka(`Visina teksta je ${fmtBroj(k.visina)}${naListu(k, k.visina)}: klik je zadao rastojanje od početne tačke. Za tačnu visinu otkucaj broj, npr. ${fmtBroj(k.visine[0])} (Esc, pa DT ponovo).`);
        return undefined;
      }
      k.ugao = d < 1e-6 ? 0 : +((Math.atan2(p.y - k.p.y, p.x - k.p.x) * 180) / Math.PI).toFixed(6);
      if (k.ugao < 0) k.ugao += 360;
      c.S.poslednjiUgaoTeksta = k.ugao;
      return undefined;
    },
    tekst(k, T, c, sirovo) {
      if (!k.p) return undefined;   // pocetna tacka se cita kao tacka (10,20 · @5,0)
      if (k.visina == null) {
        const v = U.broj(T);
        if (v == null || v <= 0) { c.poruka(`Visina mora biti pozitivan broj (npr. ${fmtBroj(k.visine[0])}).`); return true; }
        zapamtiVisinu(k, c.S, v);
        return true;
      }
      if (k.ugao == null) {
        const u = U.broj(T);
        if (u == null) { c.poruka('Ugao teksta je broj u stepenima (0 vodoravno, 90 uspravno).'); return true; }
        k.ugao = ((u % 360) + 360) % 360; c.S.poslednjiUgaoTeksta = k.ugao;
        return true;
      }
      const s = String(sirovo == null ? T : sirovo).trim().slice(0, MAX_TEKST);
      const ug = (k.ugao * Math.PI) / 180, pomak = k.red * RAZMAK_REDOVA * k.visina;
      const p1 = U.zaokruzi({ x: k.p.x + pomak * Math.sin(ug), y: k.p.y - pomak * Math.cos(ug) });
      c.snimak();
      const e = { id: c.novId(), type: 'TEXT', p1, height: k.visina, rotation: ug ? +ug.toFixed(9) : 0, text: s, layer: SLOJ_TEKSTA, pogled: c.S.pogled };
      c.S.ent.push(e);
      k.red++; k.izbor = [];
      c.posle('tekst', { id: e.id, p1, visina: k.visina, ugao: k.ugao, tekst: s });
      return true;
    },
    enter(k, c) {
      if (!k.p) return false;
      if (k.visina == null) { zapamtiVisinu(k, c.S, k.podV); return true; }
      if (k.ugao == null) { k.ugao = k.podU; c.S.poslednjiUgaoTeksta = k.ugao; return true; }
      return false;   // Enter u praznom redu: kraj
    },
    oslonac: (k) => (k.p && (k.visina == null || k.ugao == null) ? k.p : null),
    ortho: false,
    pregled: (k, kur) => (k.p && (k.visina == null || k.ugao == null) ? [[k.p, kur]] : []),
  },

  /**
   * HATCH (H, BH): srafura kao u AutoCAD-u. Klik unutar zatvorene oblasti (Pick internal point) ili izbor zatvorenog
   * objekta (Objekat). Uzorak SOLID, ANSI31 ili ANSI37, skala (HPSCALE) i ugao (HPANG) se pamte. Srafura ide na sloj
   * SRAFURA, ne ocenjuje se; posle svake srafure komandna linija ispisuje povrsinu (kao Area u Properties srafure).
   */
  HATCH: {
    alijasi: ['H', 'BH', 'BHATCH'],
    pocetak: (k, S) => {
      const z = S.poslednjaSrafura || {};
      k.obrazac = SR.UZORCI[z.obrazac] ? z.obrazac : 'ANSI31';
      k.skala = z.skala > 0 ? z.skala : SR.podrazumevanaSkala(S.v && S.v.jedinica);
      k.ugao = Number.isFinite(z.ugao) ? z.ugao : 0;
    },
    upit(k) {
      if (k.trazi === 'S') return [`Skala uzorka <${fmtBroj(k.skala)}>`, [['↵ ' + fmtBroj(k.skala), ''], ...[1, 5, 10, 20, 50].filter((v) => v !== k.skala).map((v) => [String(v), String(v)])]];
      if (k.trazi === 'A') return [`Ugao uzorka <${fmtBroj(k.ugao)}>`, [['↵ ' + fmtBroj(k.ugao), ''], ...[0, 45, 90].filter((v) => v !== k.ugao).map((v) => [String(v), String(v)])]];
      const opis = `${k.obrazac}${k.obrazac === 'SOLID' ? '' : `, skala ${fmtBroj(k.skala)}, ugao ${fmtBroj(k.ugao)}°`}`;
      return [k.objekat ? `Izaberi zatvorenu poliliniju ili krug (${opis}) ↵ kraj` : `Klikni unutar zatvorene oblasti (${opis}) ↵ kraj`,
        [['Puna', 'SOLID'], ['ANSI31', 'ANSI31'], ['ANSI37', 'ANSI37'], ['Skala', 'S'], ['Ugao', 'A'], k.objekat ? ['Unutrašnja tačka', 'P'] : ['Objekat', 'O']]];
    },
    tacka(k, p, c, izvor) {
      if (k.trazi) return c.poruka(k.trazi === 'S' ? 'Upiši skalu uzorka (npr. 10).' : 'Upiši ugao u stepenima (npr. 0).');
      let g;
      if (k.objekat) {
        const e = c.najblizi(p);
        g = SR.granicaOdObjekta(e && e.type !== 'HATCH' ? e : null);
      } else {
        g = SR.granicaOdTacke(c.S.ent.filter((e) => e.type !== 'HATCH' && !DOC.beskonacan(e)), p);
      }
      if (g.greska) return c.poruka(g.greska);
      const h = { id: c.novId(), type: 'HATCH', obrazac: k.obrazac, skala: k.skala, ugao: +((k.ugao * Math.PI) / 180).toFixed(12),
        petlje: g.petlje.map((pe) => pe.map((z) => ({ x: +z.x.toFixed(6), y: +z.y.toFixed(6) }))), layer: SLOJ_SRAFURE, pogled: c.S.pogled };
      h.povrsina = +SR.povrsina(h.petlje).toFixed(6);
      if (h.obrazac !== 'SOLID') {
        const lu = SR.linijeUzorka(h);
        if (lu.greska) return c.poruka(lu.greska);
      }
      c.snimak();
      c.S.ent.push(h);
      c.S.poslednjaSrafura = { obrazac: k.obrazac, skala: k.skala, ugao: k.ugao };
      const jed = (c.S.v && c.S.v.jedinica) || 'mm';
      const m2 = SR.uKvadratneMetre(h.povrsina, jed);
      // spoljna kontura (bez oduzimanja ostrva): srafura zida daje i bruto povrsinu osnove
      const spolja = SR.uKvadratneMetre(Math.abs(SR.povrsinaSa(h.petlje[0])), jed);
      c.posle('srafura', { id: h.id, p, izvor, obrazac: h.obrazac, skala: h.skala, ugao: k.ugao, petlje: h.petlje.length, povrsina: h.povrsina, m2: +m2.toFixed(4), spoljna_m2: +spolja.toFixed(4) });
      c.poruka(`Šrafura ${h.obrazac}: površina ${povrsinaTekst(m2)} m²${h.petlje.length > 1 ? `; spoljna kontura ${povrsinaTekst(spolja)} m² (bez ${h.petlje.length - 1} ostrva)` : ''}. Klikni sledeću oblast ili ↵.`);
      return undefined;
    },
    tekst(k, T, c) {
      if (k.trazi) {
        const v = U.broj(T);
        if (k.trazi === 'S') { if (v == null || v <= 0) { c.poruka('Skala mora biti pozitivan broj.'); return true; } k.skala = v; }
        else { if (v == null) { c.poruka('Ugao je broj u stepenima.'); return true; } k.ugao = ((v % 360) + 360) % 360; }
        k.trazi = null;
        return true;
      }
      const ime = T === 'PUNA' || T === 'SOLID' || T === 'SO' ? 'SOLID' : T;
      if (SR.UZORCI[ime]) { k.obrazac = ime; return true; }
      if (T === 'S' || T === 'SKALA') { k.trazi = 'S'; return true; }
      if (T === 'A' || T === 'U' || T === 'UGAO') { k.trazi = 'A'; return true; }
      if (T === 'O' || T === 'OBJEKAT') { k.objekat = true; return true; }
      if (T === 'P' || T === 'K') { k.objekat = false; return true; }
      return undefined;
    },
    enter(k) {
      if (k.trazi) { k.trazi = null; return true; }
      return false;
    },
    ortho: false,
  },

  /**
   * F91: Iz Zadatka 1 (Z1), samo u Zadatku 2 (V22). Tvoj crtez iz V21 se pokaze kao podloga (S.podloga, samo za
   * gledanje), a okvir bira sta se kopira u ovaj crtez: nadesno Window (celi objekti), nalevo Crossing; Enter bez okvira
   * kopira ceo crtez. Kopije idu na iste koordinate (kao Paste to Original Coordinates), izabrane su, pa ih M pomera.
   * Crtez V21 se ne menja: podloga se samo cita. Jedan U vraca celu kopiju (i sloj koji je kopija napravila).
   */
  ZADATAK1: {
    alijasi: ['Z1', 'IZ1'],
    pocetak: (k, S) => { k.nema = !(S.v && S.v.podloga); k.prazna = !k.nema && !(S.podloga && S.podloga.length); if (!k.nema) S.podlogaVidi = true; },
    upit(k) {
      if (k.nema) return ['Z1 radi u Zadatku 2 (V22). Izaberi V22 u listi vežbi (↵ kraj)', []];
      if (k.prazna) return ['U ovom pregledaču nema tvog crteža iz Zadatka 1 pod ovim indeksom (↵ kraj)', []];
      return k.p1 ? ['Suprotan ugao okvira: nadesno Window (samo celi objekti), nalevo Crossing (i presečeni)', []]
        : ['Iz Zadatka 1: prvi ugao okvira oko onoga što kopiraš, ili ↵ za ceo crtež', []];
    },
    tacka(k, p, c) {
      if (k.nema || k.prazna) return c.poruka(k.nema ? 'Z1 radi u Zadatku 2 (V22).' : 'Nema crteža iz Zadatka 1 za ovaj indeks.');
      if (!k.p1) { k.p1 = p; return undefined; }
      const objekti = PODL.uOkviru(c.S.podloga, k.p1, p);
      if (!objekti.length) { c.poruka('Okvir nije obuhvatio nijedan objekat iz Zadatka 1. Probaj opet (nalevo je Crossing).'); k.p1 = null; return undefined; }
      kopirajIzPodloge(c, objekti, { okvir: [k.p1, p] });
      return TIHO;
    },
    enter(k, c) {
      if (k.nema || k.prazna) return false;
      if (k.p1) { k.p1 = null; return true; }   // Enter na pola okvira: prvi ugao otpada
      kopirajIzPodloge(c, c.S.podloga, { ceo: true });
      c.S.kom = null;
      return true;
    },
    ortho: false,
    pregled: (k, kur) => (k.p1 ? uglovi(k.p1, kur) : []),
  },

  /**
   * F91: LAYDEL kao u AutoCAD-u: brise sloj i sve objekte na njemu, posle potvrde (Da/Ne). Ne brise tekuci sloj, slojeve
   * vezbe i napomena (VIDLJIVE, NEVIDLJIVE, OSE, KOTE, TEKST, SRAFURA) ni zakljucan sloj sa objektima. Jedan U vraca sve.
   */
  LAYDEL: {
    alijasi: ['LAYDEL'],
    upit: (k) => (k.sloj ? [`Obrisati sloj ${k.sloj} i objekata na njemu: ${k.n} [Da/Ne]`, [['Da', 'D'], ['Ne', 'N']]] : ['Ime sloja za brisanje (sa svim objektima na njemu)', []]),
    tacka: (k, p, c) => c.poruka('LAYDEL: otkucaj ime sloja.'),
    tekst(k, T, c) {
      if (k.sloj) {
        if (T === 'D' || T === 'DA' || T === 'Y' || T === 'YES') {
          const r = c.obrisiSloj(k.sloj, true);
          c.poruka(r.ok ? `Sloj ${k.sloj} je obrisan zajedno sa objektima: ${r.ids.length}. U ga vraća.` : r.greska);
          return TIHO;
        }
        return T === 'N' || T === 'NE' || T === 'NO' ? KRAJ : (c.poruka('Odgovori Da ili Ne.'), true);
      }
      const ime = SLJ.kljucImena(T);
      const r = SLJ.proveriBrisanje(c.S, ime, c.S.ent, { saObjektima: true });
      if (!r.ok) { c.poruka(r.greska); return TIHO; }
      k.sloj = ime; k.n = r.ids.length;
      return true;
    },
  },

  ZOOM: {
    alijasi: ['Z'],
    upit: () => ['Zum', [['Sve', 'E'], ['Vežba', 'V']]],
    tekst(k, T, c) { c.zum(T === 'V' ? 'V' : 'E'); return TIHO; },
  },

  UNDO: {
    alijasi: ['U'],
    odmah: (c) => c.ponisti(),
  },

  /** F85: REDO (Ctrl+Y) vraca ono sto je poslednji U ponistio; nova izmena crteza brise sta se moze vratiti. */
  REDO: {
    alijasi: ['MREDO'],
    odmah: (c) => c.ponovi(),
  },

  /** F87: EXPLODE (X): izabrane polilinije postaju linije (svaka stranica jedna LINE, isti sloj i pogled). */
  EXPLODE: {
    alijasi: ['X'],
    bira: true,
    upit: () => ['Izaberi objekte', []],
    tacka: () => undefined,
    posleIzbora(k, c) {
      const pl = izabrani(k, c.S.ent).filter((e) => e.type === 'LWPOLYLINE' && !SLJ.zakljucan(c.S, e.layer));
      if (!pl.length) { c.poruka('EXPLODE razlaže poliliniju na linije; među izabranim objektima nema polilinije.'); return TIHO; }
      c.snimak();
      const ids = new Set(pl.map((e) => e.id));
      c.S.ent = c.S.ent.filter((e) => !ids.has(e.id));
      const nove = pl.flatMap((e) => CMD.razloziPoliliniju(e).map((n) => c.uCrtez(n, e).id));
      c.posle('razlaganje', { od: [...ids], ids: nove });
      c.poruka(`Razloženo polilinija: ${pl.length} → linija: ${nove.length}.`);
      return TIHO;
    },
  },

  /** F87: LAYER (LA) otvara Layer Manager (dijalog u Studiju); bez dijaloga (Node) samo javlja tekuci sloj. */
  LAYER: {
    alijasi: ['LA', 'LAYERS'],
    odmah: (c) => (c.slojevi ? c.slojevi() : c.poruka(`Tekući sloj: ${c.S.sloj}.`)),
  },

  /**
   * F87: LINETYPE (LT): tip linije tekuceg sloja, kao u AutoCAD-u gde tip ide sa slojem (ByLayer). Slojevi vezbe imaju
   * zadat tip (Nevidljive HIDDEN, Ose CENTER); tip se menja na sopstvenom sloju iz Layer Manager-a (LA).
   */
  LINETYPE: {
    alijasi: ['LT', 'LTYPE'],
    pocetak: (k, S) => { k.sloj = S.sloj; k.tip = SLJ.sloj(S, S.sloj).linetype; },
    upit: (k) => [`Tip linije sloja ${k.sloj} <${k.tip}>`, Object.keys(SLJ.TIPOVI).map((t) => [t[0] + t.slice(1).toLowerCase(), t])],
    tacka(k, p, c) { return c.poruka('LINETYPE: izaberi tip linije dugmetom ili ga upiši (Continuous, Hidden, Center, Dashed).'); },
    tekst(k, T, c) {
      const tip = Object.keys(SLJ.TIPOVI).find((t) => t === T || t.startsWith(T));
      if (!tip) { c.poruka('Tipovi linija: Continuous, Hidden, Center, Dashed.'); return true; }
      const r = SLJ.izmeni(c.S, k.sloj, { linetype: tip });
      if (r.greska) { c.poruka(r.greska); return TIHO; }
      c.zabelezi('tip-linije', { sloj: k.sloj, tip });
      c.poruka(`Sloj ${k.sloj}: tip linije ${tip}. LTSCALE menja dužinu crtica.`);
      return TIHO;
    },
  },

  /** F87: LTSCALE (LTS): faktor duzine crtica za ceo crtez (u crtezu u cm podrazumevano 10, kao za list 1:100). */
  LTSCALE: {
    alijasi: ['LTS'],
    pocetak: (k, S) => { k.sad = SLJ.ltscale(S, razmeraNapomena(S)); },
    upit: (k) => [`Faktor skale tipa linije <${fmtBroj(k.sad)}>`, [['↵ ' + fmtBroj(k.sad), ''], ...[0.5, 1, 2, 5, 10, 20].filter((v) => v !== k.sad).map((v) => [String(v), String(v)])]],
    tacka(k, p, c) { return c.poruka('LTSCALE: upiši broj (npr. 1 za crtež u mm, 10 za crtež u cm).'); },
    tekst(k, T, c) {
      const v = U.broj(T);
      if (v == null || v <= 0) { c.poruka('LTSCALE mora biti pozitivan broj.'); return true; }
      c.S.ltscale = v;
      c.zabelezi('ltscale', { vr: v });
      c.poruka(`LTSCALE = ${fmtBroj(v)}: crtice isprekidanih i osnih linija su ${v > k.sad ? 'duže' : v < k.sad ? 'kraće' : 'iste'}.`);
      return TIHO;
    },
  },
};

/** F86: velicine stila kote koje DIMSTYLE menja (mm na papiru) i ponudjene vrednosti na dugmadima. */
const STIL_KOTE = Object.freeze([
  { k: 'odmak', natpis: 'Odmak pomoćne linije od objekta', kratko: 'odmak', dugme: 'Odmak', opcija: 'O', reci: ['ODMAK', 'DIMEXO', 'EXO'], ponuda: [0.625, 1, 2, 3] },
  { k: 'preko', natpis: 'Prepust pomoćne linije preko kotne', kratko: 'prepust', dugme: 'Prepust', opcija: 'P', reci: ['PREPUST', 'DIMEXE', 'EXE'], ponuda: [1.25, 2, 3] },
  { k: 'razmak', natpis: 'Razmak teksta od kotne linije', kratko: 'razmak', dugme: 'Razmak', opcija: 'R', reci: ['RAZMAK', 'DIMGAP', 'GAP'], ponuda: [0.625, 1, 1.5] },
  { k: 'tekst', natpis: 'Visina teksta kote', kratko: 'tekst', dugme: 'Visina', opcija: 'V', reci: ['VISINA', 'DIMTXT', 'TXT', 'TEKST'], ponuda: [2.5, 3.5, 5], pozitivno: true },
  { k: 'strelica', natpis: 'Veličina strelice', kratko: 'strelica', dugme: 'Strelica', opcija: 'S', reci: ['STRELICA', 'DIMASZ', 'ASZ'], ponuda: [2.5, 3.5, 5], pozitivno: true },
]);
/** Nov stil vazi za sledece kote i (kao u AutoCAD-u) za sve kote vec nacrtane u crtezu; jedan U vraca prethodne. */
function primeniStilKota(k, c) {
  const st = KOTA.ociscenStil(k.stil), S = c.S;
  const isti = JSON.stringify(st) === JSON.stringify(KOTA.ociscenStil(S.dimstil));
  S.dimstil = Object.keys(st).length ? st : null;
  const kote = S.ent.filter((e) => e.type === 'DIMENSION' && e.kota && JSON.stringify(KOTA.ociscenStil(e.kota.stil)) !== JSON.stringify(st));
  if (kote.length) {
    c.snimak();
    const ids = new Set(kote.map((e) => e.id));
    S.ent = S.ent.map((e) => {
      if (!ids.has(e.id)) return e;
      const kota = { ...e.kota };
      if (Object.keys(st).length) kota.stil = st; else delete kota.stil;
      return { ...e, kota };
    });
  }
  if (kote.length) c.posle('stil-kota', { stil: st, kote: kote.length });
  else if (!isti) c.zabelezi('stil-kota', { stil: st, kote: 0 });
  c.poruka(`Stil kota: ${STIL_KOTE.map((x) => `${x.kratko} ${fmtBroj(k.stil[x.k])}`).join(', ')} mm${kote.length ? `; promenjeno kota u crtežu: ${kote.length}` : ''}.`);
  return true;
}

/** F87: polilinija komande PLINE u crtezu: prva stranica je pravi, svaka sledeca menja temena.
 *  Jedan snimak za U po celoj komandi (kao u AutoCAD-u: U posle PLINE skida celu poliliniju); opcija Poništi u komandi skida stranicu. */
function upisiPoliliniju(k, c, zatvori, izvor) {
  const vertices = k.tacke.map((t) => U.zaokruzi(t));
  const stara = k.id && nadji(c.S, k.id);
  if (!stara) c.snimak();
  let e;
  if (stara) { e = { ...stara, vertices, closed: !!zatvori }; c.S.ent = c.S.ent.map((x) => (x.id === stara.id ? e : x)); }
  else { e = { id: c.novId(), type: 'LWPOLYLINE', vertices, closed: !!zatvori, layer: c.S.sloj, pogled: c.S.pogled }; c.S.ent.push(e); k.id = e.id; }
  c.posle('polilinija', { id: e.id, temena: vertices.length, zatvorena: !!zatvori, sloj: e.layer, pogled: e.pogled, izvor });
}

/** F91: objekti podloge (V21) ulaze u crtez kao kopije na iste koordinate; jedan snimak za U (nosi i slojeve). */
function kopirajIzPodloge(c, objekti, opis) {
  c.snimak(true);
  const r = PODL.kopiraj(c.S, objekti, c.S.podlogaSlojevi, c.novId);
  c.S.ent.push(...r.ent);
  c.S.izbor = r.ent.map((e) => e.id);
  c.zabelezi('iz-zadatka1', { od: c.S.v.podloga, n: r.ent.length, ids: r.ent.map((e) => e.id), noviSlojevi: r.noviSlojevi, ...opis });
  if (r.noviSlojevi.length && c.slojeviPromenjeni) c.slojeviPromenjeni();
  c.poruka(`Iz Zadatka 1 kopirano objekata: ${r.ent.length}, na iste koordinate, izabrani su: pomeri ih sa M ili poništi sa U. Tvoj crtež iz Zadatka 1 se ne menja.`);
}

/** Cetiri stranice pravougaonika sa dijagonalom a-b. */
function uglovi(a, b) {
  const c = { x: b.x, y: a.y }, d = { x: a.x, y: b.y };
  return [[a, c], [c, b], [b, d], [d, a]];
}
/** Objekat zaokruzen na preciznost crteza (tacke i poluprecnik na 1e-6 mm; uglovi ostaju). */
function zaokruziObjekat(e) {
  const z = { ...e };
  for (const k of ['p1', 'p2', 'center']) if (e[k]) z[k] = U.zaokruzi(e[k]);
  if (typeof e.r === 'number') z.r = +e.r.toFixed(6);
  if (Array.isArray(e.vertices)) z.vertices = e.vertices.map((v) => ({ ...v, ...U.zaokruzi(v) }));   // F87: polilinija
  return z;
}
/** Da li objekat ima velicinu (prava: dve razlicite tacke; krug i luk: poluprecnik > 0). */
const imaVelicinu = (e) => (DOC.jePrava(e) ? Math.hypot(e.p2.x - e.p1.x, e.p2.y - e.p1.y) >= 1e-6 : e.r >= 1e-6);

/** OFFSET: +1 levo od smera prave (p1 -> p2) ili spolja kod kruga i luka, -1 na drugu stranu. */
function stranaOffseta(e, p) {
  if (e.type === 'LWPOLYLINE') {   // F87: strana najblize stranice polilinije
    let best = null, bd = Infinity;
    for (const [a, b] of DOC.segmenti(e)) { const q = GEOM.najblizaNaDuzi(p, a, b), d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = [a, b]; } }
    if (!best) return 1;
    const [a, b] = best;
    return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) >= 0 ? 1 : -1;
  }
  if (!DOC.jePrava(e)) return Math.hypot(p.x - e.center.x, p.y - e.center.y) >= e.r ? 1 : -1;
  const d = { x: e.p2.x - e.p1.x, y: e.p2.y - e.p1.y }, v = { x: p.x - e.p1.x, y: p.y - e.p1.y };
  return d.x * v.y - d.y * v.x >= 0 ? 1 : -1;
}

/* CIRCLE: nacini 3T (kroz tri tacke) i 2T (dve krajnje tacke precnika). */
const KRUG_NACIN = {
  '3P': { upiti: ['Prva tačka na krugu', 'Druga tačka na krugu', 'Treća tačka na krugu'], krug: (t) => (t.length === 3 ? GEOM.krugKrozTriTacke(...t) : null) },
  '2P': {
    upiti: ['Prva krajnja tačka prečnika', 'Druga krajnja tačka prečnika'],
    krug: ([a, b]) => ({ center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, r: Math.hypot(b.x - a.x, b.y - a.y) / 2 }),
  },
};
/** Nov krug ili luk ulazi u crtez (jedan UNDO); objekat bez velicine ne ulazi i komanda ceka dalje. */
function napravi(n, c, izvor, opis, podaci) {
  c.snimak();
  const e = c.dodaj(n);
  if (!e) { c.S.undo.pop(); return c.poruka('Poluprečnik mora biti veći od nule.'); }
  c.posle(opis, { id: e.id, ...podaci(e), sloj: e.layer, pogled: e.pogled, izvor });
  return TIHO;
}
const napraviKrug = (center, r, c, izvor) => napravi({ type: 'CIRCLE', center, r }, c, izvor, 'krug', (e) => ({ centar: e.center, r: e.r }));
const napraviLuk = (luk, c, izvor) => napravi(luk, c, izvor, 'luk', (e) => ({ centar: e.center, r: e.r, od: e.startAngle, do: e.endAngle }));

/* FILLET i CHAMFER: klik na prvu pa na drugu liniju; tacka klika kaze koji deo linije ostaje.
 * Uspeh menja obe linije (zadrzavaju oznake) i dodaje luk ili rez; komanda se zavrsava.
 * Greska (paralelne, prevelik poluprecnik ili rez) ponistava izbor i komanda ceka novu prvu liniju. */
function biraUgao(k, p, c, racunaj, novKljuc, opis, podaci) {
  const e = c.najblizi(p);
  if (!e) return c.poruka('Nema objekta ispod kursora.');
  if (e.type !== 'LINE') return c.poruka(`${opis === 'zaobljenje' ? 'FILLET' : 'CHAMFER'} u studiju radi samo sa linijama${e.type === 'LWPOLYLINE' ? ': poliliniju prvo razloži (EXPLODE, X)' : ''}.`);
  if (!k.prva) { k.prva = e.id; k.pa = p; k.izbor = [e.id]; return undefined; }
  if (e.id === k.prva) return c.poruka('Izaberi drugu liniju.');
  const A = nadji(c.S, k.prva), pa = k.pa;
  k.prva = null; k.izbor = [];
  const r = racunaj(A, pa, e, p);
  if (r.greska) return c.poruka(r.greska);
  c.snimak();
  const izmene = new Map([[A.id, r.lineA], [e.id, r.lineB]]);
  c.S.ent = c.S.ent.map((x) => (izmene.has(x.id) ? zaokruziObjekat(izmene.get(x.id)) : x));
  // AutoCAD: luk/rez je na sloju linija ako dele sloj, inace na tekucem sloju
  const nov = r[novKljuc] && c.uCrtez(r[novKljuc], { pogled: A.pogled, layer: A.layer === e.layer ? A.layer : c.S.sloj });
  c.posle(opis, { linije: [A.id, e.id], ...podaci, id: nov ? nov.id : null });
  return TIHO;
}
/** CHAMFER > Duzine: prva duzina, pa druga (podrazumevano jednaka prvoj), kao CHAMFERA i CHAMFERB. */
function duzinaReza(k, v, c) {
  if (k.trazi === 'd1') { k.nova = v; k.trazi = 'd2'; return true; }
  k.d1 = k.nova; k.d2 = v; k.trazi = null; c.S.poslednjiRez = [k.d1, k.d2];
  return true;
}

/* Izbor objekata (prvi korak MOVE, COPY, MIRROR i ARRAY; ERASE bira i brise odmah), kao u AutoCAD-u:
 * klik na objekat ga bira; klik u prazno je prvi ugao prozora, sledeci klik suprotan ugao.
 * Prozor vucen sleva nadesno bira objekte koji su celi u njemu, zdesna nalevo i one koje sece.
 * Enter zavrsava izbor (Enter bez ijednog izabranog objekta zavrsava komandu). */
const IZBOR = ['Izaberi objekte ili ugao prozora (↵ kad završiš)', []];
const UPIT_OKVIRA = 'Suprotan ugao okvira: nadesno Window (samo celi objekti), nalevo Crossing (i presečeni)';
const UPIT_PROZORA = ['Suprotan ugao prozora', []];
/** Dugmad uz upit kad su objekti izabrani bez komande (F50). */
const OPCIJE_IZBORA = [['Briši', 'E'], ['Pomeri', 'M'], ['Kopiraj', 'CO'], ['Ogledalo', 'MI']];
/** Klik u izboru -> oznake izabranih objekata ([] dok prozor ceka suprotan ugao). */
function klikIzbora(k, p, c) {
  if (!k.prozor) {
    const e = c.najblizi(p);
    if (e) return [e.id];
    k.prozor = p;
    return [];
  }
  const a = k.prozor, presecanje = p.x < a.x;
  k.prozor = null;
  const ids = c.S.ent.filter((e) => dostupan(c.S, e) && DOC.uProzoru(e, a, p, presecanje)).map((e) => e.id);
  c.zapisi('prozor', { a, b: p, presecanje, ids });
  if (!ids.length) c.poruka(`${presecanje ? 'Presecanje' : 'Prozor'}: nijedan objekat.`);
  return ids;
}
function izaberi(k, p, c) {
  const ids = klikIzbora(k, p, c).filter((id) => !k.izbor.includes(id));
  k.izbor.push(...ids);
  if (ids.length && k.izbor.length > 1) c.poruka(`Izabrano objekata: ${k.izbor.length}.`);
}
function zavrsiIzbor(k) {
  if (!k.izbor.length) return false;
  k.izabrano = true; k.prozor = null;
  return true;
}
const izabrani = (k, ent) => ent.filter((e) => k.izbor.includes(e.id));
/** F87: objekat se bira samo kad mu je sloj ukljucen (On) i otkljucan (Lock off), kao u AutoCAD-u. */
const dostupan = (S, e) => SLJ.vidljiv(S, e.layer) && !SLJ.zakljucan(S, e.layer);
const uIzboru = (d, k) => !!(d && d.bira && !k.izabrano);
/** Duzi za crtanje objekata (beskonacni odseceni okvirom pogleda). */
const delovi = (ent, okvir) => ent.flatMap((e) => DOC.segmentiUOkviru(e, okvir));

/** Gumena linija MOVE i COPY: izabrani objekti pomereni od bazne tacke do kursora. */
function pregledPomaka(k, kur, ent, okvir) {
  if (!k.baza) return [];
  return delovi(CMD.moveEntities(izabrani(k, ent), kur.x - k.baza.x, kur.y - k.baza.y), okvir);
}

/* XLINE: smer posle opcije (duzina 1000 drzi pravac tacnim i posle zaokruzivanja na 1e-6 mm). */
const SMER_PRAVE = {
  H: { v: { x: 1000, y: 0 }, ime: 'Hor' }, HOR: { v: { x: 1000, y: 0 }, ime: 'Hor' },
  V: { v: { x: 0, y: 1000 }, ime: 'Ver' }, VER: { v: { x: 0, y: 1000 }, ime: 'Ver' },
  A: 'A', ANG: 'A', UG: 'A', UGAO: 'A',
};
/** Dve tacke prave: kroz prvu tacku i p, ili kroz p u zadatom smeru. */
const pravaKroz = (k, p) => (k.smer ? [p, { x: p.x + k.smer.x, y: p.y + k.smer.y }] : [k.p, p]);

/** MIRROR: slike izabranih objekata preko ose osa1-osa2 ulaze u crtez; izvorni se brisu ako je trazeno. */
function ogledaj(k, c, brisi) {
  const izvor = izabrani(k, c.S.ent);
  const smer = { x: k.osa2.x - k.osa1.x, y: k.osa2.y - k.osa1.y };
  c.snimak();
  const ids = CMD.mirrorEntities(izvor, k.osa1, smer).map((n, i) => c.uCrtez(n, izvor[i]).id);
  if (brisi) c.S.ent = c.S.ent.filter((e) => !k.izbor.includes(e.id));
  c.posle('ogledalo', { od: k.izbor.slice(), osa: [k.osa1, k.osa2], obrisano: brisi, ids });
  return KRAJ;
}

/* ARRAY: posle izbora i tipa komanda postavlja pitanja redom; preskace ona koja ne vaze
 * (razmak kolona kad je kolona 1). Podrazumevane vrednosti su AutoCAD-ove (4 x 3, 6 elemenata, 360°). */
const MAX_NIZ = 400;
const TIP_NIZA = { R: 'R', RECTANGULAR: 'R', PRAVOUGAONI: 'R', P: 'PO', PO: 'PO', POLAR: 'PO', POLARNI: 'PO' };   // P: kljucna rec iz upita AutoCAD-a [Rectangular/Polar] (F51)
const ceo = (min) => (v) => (!Number.isInteger(v) || v < min ? `mora biti ceo broj, najmanje ${min}.` : null);
const nijeNula = (v) => (v === 0 ? 'ne sme biti 0.' : null);
const PITANJA_NIZA = {
  R: [
    { kljuc: 'kol', upit: 'Broj kolona', pod: 4, provera: ceo(1) },
    {
      kljuc: 'red', upit: 'Broj redova', pod: 3,
      provera: (v, k) => ceo(1)(v) || (v * k.kol < 2 ? 'niz mora imati bar 2 elementa.' : v * k.kol > MAX_NIZ ? `najviše ${MAX_NIZ} elemenata.` : null),
    },
    { kljuc: 'dk', upit: 'Razmak kolona', provera: nijeNula, vazi: (k) => k.kol > 1 },
    { kljuc: 'dr', upit: 'Razmak redova', provera: nijeNula, vazi: (k) => k.red > 1 },
  ],
  PO: [
    { kljuc: 'centar', upit: 'Centar niza', tacka: true },
    { kljuc: 'n', upit: 'Broj elemenata', pod: 6, provera: (v) => ceo(2)(v) || (v > MAX_NIZ ? `najviše ${MAX_NIZ} elemenata.` : null) },
    { kljuc: 'ug', upit: 'Ugao popunjavanja', pod: 360, provera: (v) => nijeNula(v) || (Math.abs(v) > 360 ? 'najviše 360°.' : null) },
  ],
};
const pitanjeNiza = (k) => PITANJA_NIZA[k.tip].find((q) => k[q.kljuc] == null && (!q.vazi || q.vazi(k)));

/** Upisuje odgovor; kad vise nema pitanja, pravi niz (KRAJ), inace true (komanda ceka sledece pitanje). */
function odgovorNiza(k, q, v, c) {
  k[q.kljuc] = v;
  if (pitanjeNiza(k)) return true;
  const izvor = izabrani(k, c.S.ent);
  let nove;
  if (k.tip === 'R') {
    nove = CMD.arrayRect(izvor, k.kol, k.red, k.dk || 0, k.dr || 0);
  } else {
    // AutoCAD: pun krug deli 360° na n jednakih koraka; deo kruga stavlja prvi i poslednji element na krajeve ugla.
    const ug = (k.ug * Math.PI) / 180;
    nove = CMD.arrayPolar(izvor, k.centar, k.n, Math.abs(k.ug) === 360 ? ug : (ug * k.n) / (k.n - 1));
  }
  c.snimak();
  // prvi blok niza je sam izvor (pomak 0, ugao 0) — on vec postoji u crtezu
  const ids = nove.slice(izvor.length).map((n, i) => c.uCrtez(n, izvor[i % izvor.length]).id);
  const podaci = k.tip === 'R' ? { kol: k.kol, red: k.red, dk: k.dk || 0, dr: k.dr || 0 } : { centar: k.centar, n: k.n, ug: k.ug };
  c.posle('niz', { od: k.izbor.slice(), tip: k.tip, ...podaci, ids });
  return KRAJ;
}

/** Alijas -> puno ime, izvedeno iz tabele (jedini spisak komandi). */
const ALIJASI = Object.freeze(Object.fromEntries(Object.entries(KOMANDE).flatMap(([ime, d]) => [[ime, ime], ...d.alijasi.map((a) => [a, ime])])));

/** "l", "_rec", ".tr" -> puno ime komande ili null. */
function komanda(tekst) {
  const k = String(tekst || '').trim().toUpperCase().replace(/^[_.-]+/, '');
  return ALIJASI[k] || null;
}

/**
 * Motor komandi nad stanjem studija.
 * S: { ent, undo, nextId, sloj, pogled, kursor, ortho, kom, poslednjaKom, poslednjiOffset, poslednjiRadijus, poslednjiRez }
 */
function motor(S, spolja) {
  /**
   * Snimak za U i REDO: objekti i brojac oznaka. F91: snimak koji je pravila izmena slojeva (brisanje sloja, kopiranje sa
   * novim slojem) nosi i definicije slojeva i tekuci sloj; samo takav snimak ih vraca, pa U posle obicnog crtanja ne
   * dira slojeve (On/Off, Lock i boje se ne vracaju unazad).
   */
  const snimi = (sa) => JSON.stringify({ ent: S.ent, nextId: S.nextId, ...(sa ? { slojevi: S.slojevi || SLJ.prazno(), sloj: S.sloj } : {}) });
  const vratiSnimak = (d) => {
    S.ent = d.ent; S.nextId = d.nextId;
    if (d.slojevi) { S.slojevi = SLJ.procitaj(d.slojevi); if (d.sloj) S.sloj = d.sloj; }
  };
  /** F85: stanje pre U ide na REDO stek (Ctrl+Y ga vraca). */
  const uRedo = (sa) => (S.redo || (S.redo = [])).push(snimi(sa));
  const c = {
    S,
    zapisi: spolja.zapisi,
    poruka: spolja.poruka,
    zum: spolja.zum,
    slojevi: spolja.slojevi,   // F87: Layer Manager (dijalog u Studiju)
    novId: () => 'S' + (S.nextId++),
    slojeviPromenjeni: () => { if (spolja.slojeviPromenjeni) spolja.slojeviPromenjeni(); },
    /**
     * F91: brisanje sopstvenog sloja (Layer Properties > Delete) ili sloja sa objektima (LAYDEL, saObjektima): jedan
     * snimak za U sa slojevima. Vraca { ok, ids } ili { greska, kod } (SLJ.proveriBrisanje), bez izmene kad je greska.
     */
    obrisiSloj(ime, saObjektima) {
      const p = SLJ.proveriBrisanje(S, ime, S.ent, { saObjektima });
      if (!p.ok) return p;
      c.snimak(true);
      SLJ.obrisi(S, ime, S.ent, { saObjektima });
      if (p.ids.length) { const skup = new Set(p.ids); S.ent = S.ent.filter((e) => !skup.has(e.id)); S.izbor = (S.izbor || []).filter((id) => !skup.has(id)); }
      c.zabelezi('sloj-obrisan', { ime, objekata: p.ids.length });
      return p;
    },
    snimak(sa) {
      S.undo.push(snimi(sa));
      if (S.undo.length > 200) S.undo.shift();
      S.redo = [];   // F85: nova izmena: ponisteno se vise ne vraca (kao REDO u AutoCAD-u)
    },
    ponisti() {
      if (!S.undo.length) return spolja.poruka('Nema šta da se poništi.');
      const d = JSON.parse(S.undo.pop()); uRedo(!!d.slojevi); vratiSnimak(d);
      if (d.slojevi && spolja.slojeviPromenjeni) spolja.slojeviPromenjeni();
      S.izbor = (S.izbor || []).filter((id) => nadji(S, id));
      spolja.sacuvaj(); spolja.zapisi('undo', { n: S.ent.length }); spolja.poruka('Poništeno. REDO (↷, Ctrl+Y) vraća.');
      return undefined;
    },
    ponovi() {
      if (!S.redo || !S.redo.length) return spolja.poruka('Nema šta da se vrati (REDO).');
      const d = JSON.parse(S.redo.pop());
      S.undo.push(snimi(!!d.slojevi)); vratiSnimak(d);
      if (d.slojevi && spolja.slojeviPromenjeni) spolja.slojeviPromenjeni();
      S.izbor = (S.izbor || []).filter((id) => nadji(S, id));
      spolja.sacuvaj(); spolja.zapisi('redo', { n: S.ent.length }); spolja.poruka('Vraćeno (REDO).');
      return undefined;
    },
    posle(opis, podaci) { spolja.sacuvaj(); spolja.zapisi(opis, podaci); },
    /** F87: izmena stanja crteza bez snimka za U (tip linije sloja, LTSCALE): cuva crtez i pise dnevnik. */
    zabelezi(opis, podaci) { spolja.sacuvaj(); spolja.zapisi(opis, podaci); },
    /** Nov objekat (LINE, XLINE, CIRCLE, ARC) na tekucem sloju i pogledu; objekat bez velicine se odbija (null). */
    dodaj(n) {
      const z = zaokruziObjekat(n);
      if (!imaVelicinu(z)) return null;
      const e = { id: c.novId(), ...z, layer: S.sloj, pogled: S.pogled };
      S.ent.push(e);
      return e;
    },
    dodajLiniju: (a, b) => c.dodaj({ type: 'LINE', p1: a, p2: b }),
    /** Nov objekat iz jezgra (OFFSET, TRIM) ulazi u crtez sa sopstvenom oznakom, slojem i pogledom uzora. */
    uCrtez(n, uzor) {
      const e = zaokruziObjekat({ ...n, id: c.novId(), pogled: uzor.pogled, layer: uzor.layer });
      S.ent.push(e);
      return e;
    },
    najblizi(p) {
      const tol = spolja.tolerancija();
      let best = null, bd = tol;
      for (const e of S.ent) {
        if (!dostupan(S, e)) continue;   // F87: iskljucen ili zakljucan sloj
        const q = DOC.closestPointOn(e, p);
        if (!q) continue;
        let d = Math.hypot(q.x - p.x, q.y - p.y);
        if (e.type === 'HATCH' && d < 1e-12) d = tol * 0.99;   // klik unutar srafure: linija u toleranciji ima prednost
        if (d < bd) { bd = d; best = e; }
      }
      return best;
    },
  };

  const def = () => (S.kom ? KOMANDE[S.kom.ime] : null);

  // ---- F50: izbor bez komande (kao PICKFIRST u AutoCAD-u): prvo objekti, pa komanda, sloj ili Delete
  S.izbor = S.izbor || []; S.prozorIzbora = S.prozorIzbora || null;
  /** Izbor bez objekata koji vise ne postoje (UNDO, brisanje). */
  const zivIzbor = () => { S.izbor = (S.izbor || []).filter((id) => nadji(S, id)); return S.izbor; };
  const ocistiIzbor = () => { S.izbor = []; S.prozorIzbora = null; };

  /**
   * Klik bez komande: na objekat ga bira; u prazno je prvi ugao okvira, sledeci klik suprotan ugao
   * (nadesno Window: samo celi objekti; nalevo Crossing: i preseceni). opcije.ukloni (Shift): skida iz izbora;
   * opcije.prebaci (dodir): klik na vec izabran objekat ga skida. Vraca oznake koje je klik zahvatio.
   */
  function izborKlik(p, opcije) {
    if (S.kom) return [];
    const o = opcije || {}, drzac = { prozor: S.prozorIzbora };
    const ids = klikIzbora(drzac, U.zaokruzi(p), c);
    S.prozorIzbora = drzac.prozor;
    if (!ids.length) return ids;
    zivIzbor();
    const jedan = ids.length === 1 && S.izbor.includes(ids[0]);
    if (o.ukloni || (o.prebaci && jedan)) S.izbor = S.izbor.filter((id) => !ids.includes(id));
    else S.izbor.push(...ids.filter((id) => !S.izbor.includes(id)));
    spolja.zapisi('izbor', { ids, ukupno: S.izbor.length, ...(o.ukloni || (o.prebaci && jedan) ? { skinuto: true } : {}) });
    return ids;
  }
  /** Da li bi klik sada birao objekte (bez komande, u koraku izbora komande, ili u ERASE). */
  const biraSada = () => !S.kom || uIzboru(def(), S.kom) || S.kom.ime === 'ERASE';
  /** Prevlacenje misem: prvi ugao okvira je mesto gde je taster pritisnut. Vraca false kad se sada ne bira ili okvir vec ceka. */
  function pocniProzor(a) {
    if (!biraSada()) return false;
    const p = U.zaokruzi(a);
    if (S.kom) { if (S.kom.prozor) return false; S.kom.prozor = p; return true; }
    if (S.prozorIzbora) return false;
    S.prozorIzbora = p;
    return true;
  }
  /** Izabrani objekti prelaze na sloj ili u pogled (kao izbor sloja u listi dok su objekti izabrani). Kote i tekst ostaju na svom sloju. */
  function dodeli(sta) {
    const ids = new Set(zivIzbor());
    const meta = S.ent.filter((e) => ids.has(e.id) && (sta.pogled || (e.type !== 'DIMENSION' && e.type !== 'TEXT' && e.type !== 'HATCH')));
    if (!meta.length) return 0;
    const skup = new Set(meta.map((e) => e.id));
    c.snimak();
    S.ent = S.ent.map((e) => (skup.has(e.id) ? { ...e, ...(sta.sloj ? { layer: sta.sloj } : {}), ...(sta.pogled ? { pogled: sta.pogled } : {}) } : e));
    c.posle(sta.sloj ? 'sloj-objekata' : 'pogled-objekata', { ids: [...skup], ...(sta.sloj ? { sloj: sta.sloj } : {}), ...(sta.pogled ? { pogled: sta.pogled } : {}) });
    ocistiIzbor();
    return skup.size;
  }

  function prekini(tiho) {
    if (S.kom && !tiho) spolja.poruka(`${S.kom.ime} završen.`);
    if (!S.kom) ocistiIzbor();   // Esc bez komande skida izbor
    S.kom = null;
  }
  function zavrsi(r) { if (r === KRAJ || r === TIHO) prekini(r === TIHO); }

  function pokreni(ime) {
    const d = KOMANDE[ime];
    if (!d) return spolja.poruka(`Nepoznata komanda: ${ime}`);
    if (d.odmah) return d.odmah(c);
    const unapred = S.kom ? [] : zivIzbor().slice();   // objekti izabrani pre komande
    prekini(true);
    ocistiIzbor();
    S.kom = { ime, izbor: [], broj: 0, tacke: [] };
    if (d.pocetak) d.pocetak(S.kom, S);
    S.poslednjaKom = ime;
    spolja.zapisi('komanda', { k: ime, ...(unapred.length && (d.bira || ime === 'ERASE') ? { izabrano: unapred.length } : {}) });
    if (unapred.length && ime === 'ERASE') {   // kao u AutoCAD-u: izabrano pa E ili Delete brise odmah
      c.snimak();
      S.ent = S.ent.filter((x) => !unapred.includes(x.id));
      c.posle('brisanje', unapred.length === 1 ? { id: unapred[0] } : { ids: unapred });
      S.kom = null;
      spolja.poruka(`Obrisano objekata: ${unapred.length}.`);
    } else if (unapred.length && d.bira) {
      S.kom.izbor = unapred; S.kom.izabrano = true;
      if (d.posleIzbora) zavrsi(d.posleIzbora(S.kom, c));   // F87: EXPLODE radi odmah posle izbora
    }
    return undefined;
  }

  /** Tacka iz klika/dodira ili otkucana — jedini ulaz za sve komande. */
  function tacka(p, izvor) {
    const d = def();
    if (!d || !d.tacka) return;
    const luk = p && p._luk;
    p = U.zaokruzi(p);
    if (luk) p._luk = luk;
    if (uIzboru(d, S.kom)) { izaberi(S.kom, p, c); return; }
    zavrsi(d.tacka(S.kom, p, c, izvor));
  }

  /** Enter / otkucan tekst iz komandne linije. */
  function predaj(tekst) {
    const t = String(tekst || '').trim();
    const k = S.kom, d = def();
    if (!t) {   // Enter: zavrsi korak ili ponovi poslednju komandu
      if (!k) { if (S.poslednjaKom) pokreni(S.poslednjaKom); return; }
      if (uIzboru(d, k)) {
        if (zavrsiIzbor(k)) { if (d.posleIzbora) zavrsi(d.posleIzbora(k, c)); return; }   // F87: EXPLODE posle izbora
      } else if (d.enter && d.enter(k, c)) return;
      prekini();
      return;
    }
    spolja.zapisi('unos', { tekst: t, k: k ? k.ime : null });
    if (!k) {
      const ime = komanda(t);
      if (!ime) { spolja.poruka(`Nepoznata komanda: ${t}`); return; }
      pokreni(ime);
      return;
    }
    const r = d.tekst && !uIzboru(d, k) ? d.tekst(k, t.toUpperCase(), c, t) : undefined;   // u izboru tekst je tacka; TEXT dobija i otkucano kako jeste
    if (r !== undefined) { zavrsi(r); return; }
    const p = U.tacka(t, { poslednja: oslonac(), kursor: S.kursor, ortho: S.ortho });
    if (p) { tacka(p, 'unos'); return; }
    const ime = komanda(t);
    if (ime) { pokreni(ime); return; }
    spolja.poruka(`Ne razumem „${t}“. Primeri: 10,20 · @30,0 · @25<90 · 40`);
  }

  const oslonac = () => { const d = def(); return (d && d.oslonac && d.oslonac(S.kom)) || null; };

  /** Prozor izbora koji se vuce do kursora: { a, b, presecanje } ili null (u komandi ili bez nje). */
  const prozor = (kursor) => {
    const a = S.kom ? S.kom.prozor : S.prozorIzbora;
    return a ? { a, b: kursor, presecanje: kursor.x < a.x } : null;
  };

  return {
    pokreni, tacka, predaj, prekini,
    ponisti: c.ponisti, ponovi: c.ponovi, snimak: c.snimak, posle: c.posle,
    izborKlik, biraSada, pocniProzor, dodeli, najblizi: c.najblizi, obrisiSloj: c.obrisiSloj,
    /**
     * F92: Ctrl+C (COPYCLIP) bez komande: zapis ostave za izabrane objekte (PODL.zapisOstave) ili null kad nista nije
     * izabrano. Crtez se ne menja; upis u skladiste radi pozivalac.
     */
    uOstavu() {
      if (S.kom) return null;
      const ids = zivIzbor();
      if (!ids.length) return null;
      const d = PODL.zapisOstave(S, ids);
      spolja.zapisi('ostava-kopija', { n: d.ent.length });
      return d;
    },
    /**
     * F92: Ctrl+V: objekti iz ostave (PODL.citajOstavu) ulaze u crtez kao kopije na iste koordinate (kao Paste to Original
     * Coordinates), sa novim oznakama; sopstveni sloj koji ne postoji se pravi. Jedan U vraca sve (i slojeve). U ravnoj
     * vezbi sve ide u pogled nacrt, inace kopija zadrzava pogled iz kog je kopirana. Vraca broj ubacenih objekata.
     */
    izOstave(d) {
      if (!d || !d.ent || !d.ent.length) { spolja.poruka('Ostava je prazna: u drugom prozoru izaberi objekte i pritisni Ctrl+C.'); return 0; }
      if (S.kom) prekini();
      c.snimak(true);
      const r = PODL.kopiraj(S, d.ent, d.slojevi, c.novId);
      if (!(S.v && S.v.ravna)) r.ent.forEach((e, i) => { e.pogled = d.ent[i].pogled || S.pogled || 'nacrt'; });
      S.ent.push(...r.ent);
      S.izbor = r.ent.map((e) => e.id);
      c.zabelezi('ostava-ubaci', { od: d.od, n: r.ent.length, ids: S.izbor.slice(), noviSlojevi: r.noviSlojevi });
      if (r.noviSlojevi.length) c.slojeviPromenjeni();
      spolja.poruka(`Ubačeno objekata: ${r.ent.length}${d.od ? ' iz ' + d.od : ''}, na iste koordinate. Izabrani su: pomeri ih sa M ili poništi sa U.${d.od && d.od !== S.vezba ? ' Crtež ' + d.od + ' se ne menja.' : ''}`);
      return r.ent.length;
    },
    /** Oznake objekata koje bi okvir do kursora sada izabrao (zivo isticanje dok se okvir vuce). */
    uProzoruSada(kursor) {
      const pr = prozor(kursor);
      return pr ? S.ent.filter((e) => dostupan(S, e) && DOC.uProzoru(e, pr.a, pr.b, pr.presecanje)).map((e) => e.id) : [];
    },
    /** [tekst upita, opcije] za trenutno stanje. */
    upit() {
      const k = S.kom, d = def();
      if (!k && S.prozorIzbora) return [UPIT_OKVIRA, []];
      if (!k && zivIzbor().length) return [`Izabrano: ${S.izbor.length} · komanda, sloj, Delete ili Esc`, OPCIJE_IZBORA];
      if (!k) return ['Komanda', []];
      if (uIzboru(d, k)) return k.prozor ? UPIT_PROZORA : IZBOR;
      return d.upit(k);
    },
    oslonac,
    /** Opis mera koje korak prima (studio/mere.js) ili null: polja dinamickog unosa na platnu. */
    mere: () => { const d = def(); return d && d.mere && S.kom && !uIzboru(d, S.kom) ? d.mere(S.kom) : null; },
    /** Oslonac za ORTHO (pravougaonik ga nema). */
    orthoOd: () => { const d = def(); return d && d.ortho ? oslonac() : null; },
    /** Duzi gumene linije za kursor (okvir pogleda odseca beskonacne prave). */
    pregled: (kursor, okvir) => { const d = def(); return d && d.pregled && !uIzboru(d, S.kom) ? d.pregled(S.kom, kursor, S.ent, okvir) : []; },
    prozor,
  };
}

module.exports = { STIL_KOTE, dostupan, KOMANDE, ALIJASI, KRAJ, TIHO, SLOJ_KOTA, SLOJ_OSA, SLOJ_TEKSTA, SLOJ_SRAFURE, VISINA_TEKSTA, VISINE_TEKSTA, razmeraNapomena, RAZMAK_REDOVA, OFFSET_RASTOJANJA, komanda, motor };
