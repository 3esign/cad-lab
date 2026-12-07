/* cad-lab — racun jedinica, razmere i stampe za lekcije (studio/lekcije.html).
   Isti fajl radi u pregledacu (window.cadRazmera) i u Node testovima (require). Bez zavisnosti, bez DOM-a.
   Brojevi su provereni u AutoCAD-u 2025 (accoreconsole, -PLOT u PDF): crtez u cm, "1 mm = 10 units",
   zid od 500 jedinica izlazi 50,0 mm na papiru; isto preko Layout-a sa viewportom 1/10xp i stampom 1:1.
   F48, isto merenje: lista razmera (17 stavki, "mm papira : jedinice crteza"), UNITS ne menja ni crtez ni stampu,
   LTSCALE iz Modela = 0.5 x faktor, a na Layout-u 0.5 (PSLTSCALE 1 sam mnozi razmerom viewporta). */
(function (g, f) { if (typeof module === 'object' && module.exports) module.exports = f(); else g.cadRazmera = f(); })(this, function () {
  'use strict';

  /** Jedinica crteza: koliko milimetara vredi jedna jedinica i kako se zove u dijalogu UNITS (Insertion scale). */
  var JEDINICE = {
    mm: { mm: 1, naziv: 'milimetri', skraceno: 'mm', acad: 'Millimeters' },
    cm: { mm: 10, naziv: 'centimetri', skraceno: 'cm', acad: 'Centimeters' },
    m: { mm: 1000, naziv: 'metri', skraceno: 'm', acad: 'Meters' }
  };
  /** Listovi u milimetrima (uspravno: sirina, visina) i naziv papira u AutoCAD-u za PDF bez margina. */
  var PAPIRI = {
    A4: { sirina: 210, visina: 297, acad: 'ISO full bleed A4 (297.00 x 210.00 MM)', acadUspravno: 'ISO full bleed A4 (210.00 x 297.00 MM)' },
    A3: { sirina: 297, visina: 420, acad: 'ISO full bleed A3 (420.00 x 297.00 MM)', acadUspravno: 'ISO full bleed A3 (297.00 x 420.00 MM)' }
  };
  var RAZMERE = [20, 25, 50, 100, 200, 500];
  /** Visina teksta i kotnih brojeva na papiru (mm) koja se cita bez naprezanja. */
  var TEKST_MM = 2.5;
  /** Lista razmera u acadiso.dwt (AutoCAD 2025, -SCALELISTEDIT ?). Stavka znaci "mm papira : jedinice crteza". */
  var LISTA_RAZMERA = ['1:1', '1:2', '1:4', '1:5', '1:8', '1:10', '1:16', '1:20', '1:30', '1:40', '1:50', '1:100', '2:1', '4:1', '8:1', '10:1', '100:1'];
  /** Umnozak sare isprekidane linije na papiru. Izmereno sa 0.5: HIDDEN iz acadiso.lin ima crticu 3,2 mm i razmak 1,6 mm. */
  var LTSCALE_PAPIR = 0.5;

  function jed(j) { var x = JEDINICE[j]; if (!x) throw new Error('nepoznata jedinica: ' + j); return x; }
  function raz(n) { n = Number(n); if (!(n > 0) || !isFinite(n)) throw new Error('razmera mora biti pozitivan broj: ' + n); return n; }
  /** Zaokruzivanje koje sklanja binarni sum (0.1 * 3), a ne dira smislene decimale. */
  function cist(x) { return Math.round(x * 1e6) / 1e6; }
  /** Broj po nasem pravopisu: decimalni zarez, bez nula na kraju. */
  function broj(x) { return String(cist(x)).replace('.', ','); }
  /** Broj onako kako se kuca u AutoCAD: decimalna tacka (zarez u AutoCAD-u razdvaja X i Y). */
  function brojAcad(x) { return String(cist(x)); }

  /** Koliko jedinica crteza staje u jedan milimetar papira u razmeri 1:n. To je broj u polju "1 mm = ? units". */
  function jedinicaPoMm(j, n) { return cist(raz(n) / jed(j).mm); }
  /** Faktor: razmera podeljena milimetrima u jednoj jedinici. Isti broj kao jedinicaPoMm; nosi stampu, tekst, kote i okvir. */
  function faktor(j, n) { return jedinicaPoMm(j, n); }
  /** Da li razmera pod tim nazivom postoji u listi razmera AutoCAD-a (Plot i viewport). */
  function uListiRazmera(naziv) { return LISTA_RAZMERA.indexOf(naziv) >= 0; }
  /** LTSCALE za stampu iz Modela. Na Layout-u (PSLTSCALE 1) vazi LTSCALE_PAPIR, jer AutoCAD sam mnozi razmerom viewporta. */
  function ltscaleModel(j, n) { return cist(LTSCALE_PAPIR * jedinicaPoMm(j, n)); }
  /** Faktor viewporta (ZOOM ... XP): koliko milimetara lista zauzima jedna jedinica crteza. */
  function faktorViewporta(j, n) { return cist(jed(j).mm / raz(n)); }
  /** Zapis razmere viewporta: sta se kuca posle ZOOM i sta se bira u listi razmera. */
  function viewport(j, n) {
    var k = jedinicaPoMm(j, n), f = faktorViewporta(j, n);
    if (k >= 1) return { faktor: f, xp: (k === 1 ? '1' : '1/' + brojAcad(k)) + 'xp', lista: '1:' + brojAcad(k) };
    return { faktor: f, xp: brojAcad(f) + 'xp', lista: brojAcad(f) + ':1' };
  }
  /** Duzina iz stvarnosti (metri) u jedinicama crteza: to se kuca dok se crta. */
  function uJedinice(metri, j) { return cist(metri * 1000 / jed(j).mm); }
  /** Duzina iz stvarnosti (metri) na papiru (mm) u razmeri 1:n: to se meri lenjirom. */
  function naPapiru(metri, n) { return cist(metri * 1000 / raz(n)); }
  /** Visina teksta u jedinicama crteza da na papiru bude mmNaPapiru. */
  function visinaTeksta(j, n, mmNaPapiru) { return cist((mmNaPapiru == null ? TEKST_MM : mmNaPapiru) * jedinicaPoMm(j, n)); }
  /** DIMSCALE (Dimension Style > Fit > Use overall scale of) kad se kotira u Modelu. */
  function dimscale(j, n) { return jedinicaPoMm(j, n); }
  /** Faktor za SCALE kad je crtez nacrtan u pogresnoj jedinici (iz -> u). */
  function popravka(iz, u) { return cist(jed(iz).mm / jed(u).mm); }

  /** Mere lista u mm za zadati polozaj. */
  function list(papir, polozen) {
    var p = PAPIRI[papir]; if (!p) throw new Error('nepoznat papir: ' + papir);
    return polozen ? { sirina: p.visina, visina: p.sirina, acad: p.acad } : { sirina: p.sirina, visina: p.visina, acad: p.acadUspravno };
  }
  /** Okvir lista nacrtan u Modelu, u jedinicama crteza: unutar njega se slaze crtez za stampu. */
  function okvirUModelu(papir, polozen, j, n) {
    var l = list(papir, polozen), k = jedinicaPoMm(j, n);
    return { sirina: cist(l.sirina * k), visina: cist(l.visina * k) };
  }
  /** Koliko stvarnog prostora (m) staje na list u razmeri 1:n, sa marginom (mm) sa svake strane. */
  function stajeNaList(papir, polozen, n, margina) {
    var l = list(papir, polozen), m = margina == null ? 10 : margina;
    return { sirinaM: cist((l.sirina - 2 * m) * raz(n) / 1000), visinaM: cist((l.visina - 2 * m) * raz(n) / 1000) };
  }

  /**
   * Raspored vise jednakih osnova (sirM x dubM, u metrima) na listu u razmeri 1:n.
   * Izmedju osnova i oko njih ostaje razmak za kote (mm na papiru). Vraca polozaje u mm lista (gornji levi ugao)
   * i da li sve staje. Kad ne staje, polozaji se i dalje vracaju (slika pokazuje koliko viri).
   */
  function raspored(papir, polozen, n, sirM, dubM, komada, o) {
    o = o || {};
    var l = list(papir, polozen), margina = o.margina == null ? 10 : o.margina, razmak = o.razmak == null ? 18 : o.razmak;
    var w = naPapiru(sirM, n), h = naPapiru(dubM, n), k = Math.max(1, Math.floor(komada) || 1);
    var korisnoW = l.sirina - 2 * margina, korisnoH = l.visina - 2 * margina;
    var uRedu = Math.max(1, Math.min(k, Math.floor((korisnoW - razmak) / (w + razmak))));
    var redova = Math.ceil(k / uRedu), polja = [];
    for (var i = 0; i < k; i++) {
      var r = Math.floor(i / uRedu), c = i % uRedu;
      polja.push({ x: cist(margina + razmak + c * (w + razmak)), y: cist(margina + razmak + r * (h + razmak)), sirina: w, visina: h });
    }
    var trebaW = razmak + uRedu * (w + razmak), trebaH = razmak + redova * (h + razmak);
    return { list: l, sirina: w, visina: h, uRedu: uRedu, redova: redova, polja: polja, staje: trebaW <= korisnoW + 1e-9 && trebaH <= korisnoH + 1e-9 };
  }

  /** Sve sto student kuca i meri za izabranu jedinicu, razmeru, papir i osnovu. Jedan izvor za kalkulator i testove. */
  function izracunaj(u) {
    var j = u.jedinica || 'cm', n = raz(u.razmera || 100), papir = u.papir || 'A4', polozen = u.polozen !== false;
    var sirM = u.sirinaM == null ? 8 : Number(u.sirinaM), dubM = u.dubinaM == null ? 5 : Number(u.dubinaM), komada = u.komada == null ? 3 : u.komada;
    if (!(sirM > 0) || !(dubM > 0)) throw new Error('mere osnove moraju biti pozitivne');
    var k = jedinicaPoMm(j, n), vp = viewport(j, n), l = list(papir, polozen);
    return {
      jedinica: j, razmera: n, papir: papir, polozen: polozen, sirinaM: sirM, dubinaM: dubM, komada: komada,
      kucaSirina: uJedinice(sirM, j), kucaDubina: uJedinice(dubM, j),
      papirSirina: naPapiru(sirM, n), papirDubina: naPapiru(dubM, n),
      jedinicaPoMm: k, faktor: k, stampa: '1 mm = ' + brojAcad(k) + ' units', viewport: vp, viewportUListi: uListiRazmera(vp.lista),
      tekst: visinaTeksta(j, n), dimscale: dimscale(j, n), ltscale: ltscaleModel(j, n), ltscaleLayout: LTSCALE_PAPIR,
      okvir: okvirUModelu(papir, polozen, j, n), list: l, staje: stajeNaList(papir, polozen, n),
      raspored: raspored(papir, polozen, n, sirM, dubM, komada),
      povrsina: cist(sirM * dubM)
    };
  }

  /** Slika lista sa osnovama u razmeri (SVG, 1 jedinica slike = 1 mm lista). */
  function slikaLista(r) {
    var l = r.list, rs = r.raspored, m = 10, s = [];
    s.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 ' + (l.sirina + 8) + ' ' + (l.visina + 8) + '" role="img" aria-label="List ' + r.papir + ' sa ' + rs.polja.length + ' osnove u razmeri 1:' + r.razmera + '">');
    s.push('<rect x="0" y="0" width="' + l.sirina + '" height="' + l.visina + '" fill="#fff" stroke="#8f99a8" stroke-width="0.6"/>');
    s.push('<rect x="' + m + '" y="' + m + '" width="' + (l.sirina - 2 * m) + '" height="' + (l.visina - 2 * m) + '" fill="none" stroke="#b9c0cb" stroke-width="0.4" stroke-dasharray="2 2"/>');
    for (var i = 0; i < rs.polja.length; i++) {
      var p = rs.polja[i], van = p.x + p.sirina > l.sirina - m || p.y + p.visina > l.visina - m;
      s.push('<rect x="' + p.x + '" y="' + p.y + '" width="' + p.sirina + '" height="' + p.visina + '" fill="' + (van ? '#ffd9d9' : '#e7f3ff') + '" stroke="' + (van ? '#d33' : '#14181f') + '" stroke-width="0.7"/>');
      s.push('<text x="' + (p.x + p.sirina / 2) + '" y="' + (p.y + p.visina / 2 + 2) + '" font-size="6" text-anchor="middle" fill="#14181f" font-family="system-ui,sans-serif">' + (i + 1) + '</text>');
      s.push('<text x="' + (p.x + p.sirina / 2) + '" y="' + (p.y - 2.5) + '" font-size="4.2" text-anchor="middle" fill="#55606f" font-family="system-ui,sans-serif">' + broj(p.sirina) + ' mm</text>');
    }
    s.push('<text x="' + (l.sirina - 3) + '" y="' + (l.visina - 3) + '" font-size="5" text-anchor="end" fill="#8f99a8" font-family="system-ui,sans-serif">' + r.papir + ' · ' + l.sirina + ' × ' + l.visina + ' mm · 1:' + r.razmera + '</text>');
    s.push('</svg>');
    return s.join('');
  }

  /**
   * Samoprovera: pitanje, ponudjeni odgovori, redni broj tacnog i objasnjenje. Odgovori sa brojevima nose i "racun",
   * da test moze da ih izracuna istim funkcijama kao kalkulator (nema rucno prepisanih brojeva koji bi zastareli).
   */
  var PITANJA = [
    { id: 'jedinica', lekcija: 'jedinice', pitanje: 'U AutoCAD-u si nacrtao liniju dužine 500. Koliko je to u stvarnosti?',
      odgovori: ['500 mm', '500 cm', 'Onoliko koliko si ti odlučio: AutoCAD pamti samo broj 500'], tacan: 2,
      zasto: 'Jedinica crteža nema ime. Ti biraš da li 1 jedinica znači 1 mm, 1 cm ili 1 m i toga se držiš u celom crtežu.' },
    { id: 'kucanje', lekcija: 'jedinice', pitanje: 'Vikendicu crtaš u centimetrima. Zid je dug 8 m. Šta kucaš?',
      odgovori: ['8', '800', '8000'], tacan: 1, racun: { funkcija: 'uJedinice', argumenti: [8, 'cm'] },
      zasto: '8 m = 800 cm. Crta se uvek 1:1, u jedinici koju si izabrao.' },
    { id: 'units', lekcija: 'jedinice', pitanje: 'Nacrtao si kuću u milimetrima, a treba u centimetrima. Šta radiš?',
      odgovori: ['U dijalogu UNITS promenim jedinicu na Centimeters', 'Komandom SCALE smanjim ceo crtež faktorom 0.1', 'Ništa, AutoCAD će sam preračunati pri štampi'], tacan: 1,
      racun: { funkcija: 'popravka', argumenti: ['mm', 'cm'] },
      zasto: 'UNITS menja samo opis jedinice, brojevi u crtežu ostaju isti. Crtež stvarno menja SCALE: iz mm u cm faktor je 0.1.' },
    { id: 'znacenje', lekcija: 'razmera', pitanje: 'Šta znači razmera 1:100?',
      odgovori: ['1 cm na papiru je 1 m u stvarnosti', '1 mm na papiru je 1 m u stvarnosti', 'Crtež je uvećan 100 puta'], tacan: 0,
      zasto: 'Sve je na papiru 100 puta manje: 1 m = 100 cm postaje 1 cm.' },
    { id: 'lenjir', lekcija: 'razmera', pitanje: 'Zid od 5 m odštampan u 1:100. Koliko pokazuje lenjir?',
      odgovori: ['5 mm', '50 mm', '500 mm'], tacan: 1, racun: { funkcija: 'naPapiru', argumenti: [5, 100] },
      zasto: '5 m = 5000 mm, podeljeno sa 100 daje 50 mm. Ovo je i provera odštampanog lista.' },
    { id: 'kada', lekcija: 'razmera', pitanje: 'Kada se u AutoCAD-u zadaje razmera 1:100?',
      odgovori: ['Na početku: sve mere delim sa 100 dok crtam', 'Tek pri štampi ili u viewportu na Layout-u', 'U dijalogu UNITS'], tacan: 1,
      zasto: 'U Modelu se crta 1:1. Razmera je odnos crteža i papira, pa se zadaje tek kad se crtež stavlja na papir.' },
    { id: 'plot', lekcija: 'stampa', pitanje: 'Crtež je u centimetrima, štampaš u 1:100. Šta pišeš u polje „1 mm = ? units“?',
      odgovori: ['100', '10', '1'], tacan: 1, racun: { funkcija: 'jedinicaPoMm', argumenti: ['cm', 100] },
      zasto: '1 mm papira treba da pokrije 100 mm stvarnosti, a to je 10 cm, dakle 10 jedinica crteža.' },
    { id: 'tekst', lekcija: 'razmera', pitanje: 'Crtež u cm, razmera 1:100. Kolika je visina teksta u Modelu da na papiru bude 2,5 mm?',
      odgovori: ['2.5', '25', '250'], tacan: 1, racun: { funkcija: 'visinaTeksta', argumenti: ['cm', 100, 2.5] },
      zasto: '2,5 mm na papiru × 10 jedinica po milimetru = 25 jedinica (25 cm u stvarnosti).' },
    { id: 'fit', lekcija: 'stampa', pitanje: 'PDF je tačan, ali odštampan zid od 5 m meri 47 mm umesto 50. Gde je greška?',
      odgovori: ['U jedinicama crteža', 'Program za štampu PDF-a je smanjio stranu („Fit“, „Uklopi“)', 'U debljini linija'], tacan: 1,
      zasto: 'Pri štampi PDF-a izaberi „Actual size“ / „Stvarna veličina“ / 100%. „Fit“ smanjuje stranu da stane u margine štampača i kvari razmeru.' },
    { id: 'viewport', lekcija: 'stampa', pitanje: 'Na Layout-u je list u milimetrima, a crtež u centimetrima. Koju razmeru viewporta biraš za 1:100?',
      odgovori: ['1:100', '1:10', '1:1'], tacan: 1, racun: { funkcija: 'viewport', argumenti: ['cm', 100], polje: 'lista' },
      zasto: 'Jedna jedinica crteža je 10 mm, pa je 1:10 u listi isto što i 1:100 na papiru. Kuca se i kao ZOOM, pa 1/10xp.' }
  ];

  return {
    JEDINICE: JEDINICE, PAPIRI: PAPIRI, RAZMERE: RAZMERE, TEKST_MM: TEKST_MM, PITANJA: PITANJA,
    LISTA_RAZMERA: LISTA_RAZMERA, LTSCALE_PAPIR: LTSCALE_PAPIR, faktor: faktor, uListiRazmera: uListiRazmera, ltscaleModel: ltscaleModel,
    broj: broj, brojAcad: brojAcad, jedinicaPoMm: jedinicaPoMm, faktorViewporta: faktorViewporta, viewport: viewport,
    uJedinice: uJedinice, naPapiru: naPapiru, visinaTeksta: visinaTeksta, dimscale: dimscale, popravka: popravka,
    list: list, okvirUModelu: okvirUModelu, stajeNaList: stajeNaList, raspored: raspored, izracunaj: izracunaj, slikaLista: slikaLista
  };
});
