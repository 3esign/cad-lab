'use strict';
/**
 * cad-lab / studio / jezik.js — F51: prekidac jezika interfejsa SR / SR+EN / EN (bez DOM-a, testira se u Node-u).
 *
 * AutoCAD nema srpsko izdanje: studenti na casu i na ispitu rade u engleskom AutoCAD-u 2025. Zato se prevodi samo
 * povrsina interfejsa koju vide i u AutoCAD-u: dugmad alata, slojevi, pogledi, upiti komandne linije i opcije upita.
 * Objasnjenja (panel Zadatak, Proveri, poruke, lekcije, uputstvo) ostaju na srpskom.
 *
 * Izvori engleskog teksta:
 *   - upiti: AutoCAD 2025 accoreconsole V.72.0.0, /l en-US, acadiso.dwt, izmereno 2026-12-08
 *     (tests/acad2025/upiti_2025.txt). Upit Studija je pocetak AutoCAD-ovog upita, a u [ ] su samo opcije koje
 *     Studio ume; opcije koje Studio nema (Ttr, Bisect, Mtext ...) su izostavljene, da student ne kuca ono sto ne radi.
 *   - nazivi alata: acad.cuix AutoCAD-a 2025 (MenuGroup.cui, ime makroa), za kote natpis sa trake Annotate
 *     (tests/acad2025/cuix_imena_2025.json).
 *   - pogledi: opcije -VIEW > Orthographic (Top/Front/Left), izmereno u istom jezgru.
 *   - slojevi: imena slojeva u AutoCAD-u bira korisnik; Hidden i Center prate imena tipova linija HIDDEN i CENTER
 *     iz acadiso.lin, Visible je opisno ime za punu liniju (Continuous).
 */

const JEZICI = Object.freeze(['sr', 'sren', 'en']);
const PODRAZUMEVANI = 'sren';
const KLJUC = 'cadlab.jezik';
const NATPISI_JEZIKA = Object.freeze({ sr: 'SR', sren: 'SR+EN', en: 'EN' });
const OPIS_JEZIKA = Object.freeze({
  sr: 'Interfejs na srpskom',
  sren: 'Engleski kao u AutoCAD-u, srpski ispod (za učenje)',
  en: 'Samo engleski, kao u AutoCAD-u 2025',
});

const jezik = (j) => (JEZICI.includes(j) ? j : PODRAZUMEVANI);

/** Dugmad alata: naziv u AutoCAD-u 2025 (acad.cuix) i ono sto se kuca (ispod srpskog natpisa u SR+EN). */
const ALATI = Object.freeze({
  LINE: ['Line', 'LINE'],
  PLINE: ['Polyline', 'PLINE'],
  XLINE: ['Construction Line', 'XLINE'],
  RECTANG: ['Rectangle', 'RECTANG'],
  CIRCLE: ['Circle', 'CIRCLE'],
  ARC: ['Arc', 'ARC'],
  CENTERMARK: ['Center Mark', 'CENTERMARK'],
  CENTERLINE: ['Centerline', 'CENTERLINE'],
  OFFSET: ['Offset', 'OFFSET'],
  TRIM: ['Trim', 'TRIM'],
  FILLET: ['Fillet', 'FILLET'],
  CHAMFER: ['Chamfer', 'CHAMFER'],
  DIMLINEAR: ['Linear', 'DIMLINEAR'],
  DIMALIGNED: ['Aligned', 'DIMALIGNED'],
  DIMDIAMETER: ['Diameter', 'DIMDIAMETER'],
  DIMRADIUS: ['Radius', 'DIMRADIUS'],
  TEXT: ['Single Line Text', 'TEXT'],
  HATCH: ['Hatch', 'HATCH'],
  ERASE: ['Erase', 'ERASE'],
  EXPLODE: ['Explode', 'EXPLODE'],
  MOVE: ['Move', 'MOVE'],
  COPY: ['Copy', 'COPY'],
  MIRROR: ['Mirror', 'MIRROR'],
  ARRAY: ['Array', 'ARRAY'],
  UNDO: ['Undo', 'U'],
  REDO: ['Redo', 'REDO'],
  ZOOM: ['Zoom Extents', 'ZOOM E'],
});
/** Dugmad koja ostaju ista u svim polozajima (znak, ne rec). */
const BEZ_PREVODA = Object.freeze(['ENTER', 'ESC']);

// Kratka nastavna pomoć ostaje na srpskom u sva tri prikaza trake.
const OPISI_ALATA = Object.freeze({
  UNDO: 'Poništava poslednju izmenu crteža.',
  REDO: 'Vraća ono što je U poništio (Ctrl+Y), dok ne nacrtaš nešto novo.',
  ZOOM: 'Prilagođava prikaz tako da ceo crtež stane u prozor.',
  ENTER: 'Potvrđuje unos ili završava trenutni korak.',
  ESC: 'Prekida aktivnu komandu.',
  LINE: 'Crta prave duži između tačaka koje redom izabereš.',
  PLINE: 'Crta poliliniju: više stranica koje su jedan objekat, otvorena ili zatvorena.',
  EXPLODE: 'Razlaže poliliniju na zasebne linije, da bi se svaka menjala posebno.',
  DIMALIGNED: 'Kotira stvarnu dužinu kose ivice, sa kotnom linijom paralelnom ivici.',
  CIRCLE: 'Crta krug kada odrediš centar i poluprečnik.',
  ARC: 'Crta kružni luk kroz tri izabrane tačke.',
  RECTANG: 'Crta pravougaonik iz dva suprotna ugla.',
  HATCH: 'Šrafira ili popunjava zatvorenu površinu.',
  XLINE: 'Crta beskonačnu pomoćnu pravu za poravnanje delova crteža.',
  MOVE: 'Pomera izabrane objekte na novo mesto.',
  COPY: 'Pravi kopiju izabranih objekata i ostavlja originale na mestu.',
  MIRROR: 'Preslikava izabrane objekte kao u ogledalu preko ose koju zadaš.',
  TRIM: 'Uklanja deo linije koji prelazi preko izabrane granice.',
  FILLET: 'Spaja dve linije zaobljenim uglom zadatog poluprečnika.',
  CHAMFER: 'Spaja dve linije kosom ivicom umesto oštrog ugla.',
  ARRAY: 'Raspoređuje više kopija objekta po pravilnom obrascu.',
  ERASE: 'Briše izabrane objekte sa crteža.',
  OFFSET: 'Pravi paralelnu kopiju linije na zadatom rastojanju, recimo za drugu ivicu zida.',
  TEXT: 'Dodaje tekst na izabrano mesto na crtežu.',
  DIMLINEAR: 'Upisuje horizontalno ili vertikalno rastojanje između dve tačke.',
  DIMRADIUS: 'Obeležava poluprečnik kruga ili luka slovom R i merom.',
  DIMDIAMETER: 'Obeležava prečnik kruga ili luka znakom Ø i merom.',
  CENTERMARK: 'Obeležava centar kruga ili luka ukrštenim osama.',
  CENTERLINE: 'Crta osu tačno na sredini između dve paralelne ivice.',
});

// F80: oblačić i za ostale opcije Studija (dugo držanje na telefonu, miš na računaru): [naslov, objašnjenje].
// Ključ je id dugmeta, 'prek:<ime>' za prekidač ili 'tab:<panel>' za jezičak. Dugme bez ključa koristi svoj opis (title).
const OPISI_UI = Object.freeze({
  btnMeni: ['Meni', 'Indeks, Zadatak 1, jezik, uputstva, štampa i prijava.'],
  mobiIndeks: ['Indeks', 'Tvoj broj indeksa. Od njega zavise mere zadatka i pod njim se čuva crtež. Dodir otvara meni da ga upišeš.'],
  btnZadatak: ['Zadatak', 'Otvara ili sklapa panel sa crtežom zadatka, koracima i opisom vežbe.'],
  btnProveri: ['Proveri', 'Poredi tvoj crtež sa zadatkom i označava šta nedostaje ili nije tačno.'],
  btnDnevnik: ['Predaja', 'Šalje crtež profesoru. Za Zadatak 1 ovde šalješ i fajl iz svog CAD-a.'],
  btnTastatura: ['Tastatura', 'Otvara komandnu liniju za kucanje komandi i koordinata, npr. L, 10,20 ili @30,0.'],
  btnPuno: ['Celo platno', 'Sklanja zaglavlje i jezičke, pa platno zauzima skoro ceo ekran. Ponovni dodir vraća sve.'],
  'prek:osnap': ['OSNAP (F3)', 'Kursor se lepi za krajeve, sredine i preseke linija, pa tačka pada tačno na mesto.'],
  'prek:ortho': ['ORTHO (F8)', 'Linije idu samo vodoravno ili uspravno.'],
  'prek:grid': ['GRID', 'Prikazuje mrežu tačaka na platnu, kao pomoć za orijentaciju.'],
  'prek:dyn': ['DYN (F12)', 'Polja za mere na platnu dok crtaš: upiši dužinu, pa izaberi smer ili ugao.'],
  'tab:crtanje': ['Draw · Crtanje', 'Linija, krug, luk, pravougaonik, šrafura i pomoćna prava.'],
  'tab:izmena': ['Modify · Izmena', 'Pomeri, kopiraj, ogledalo, trim, zaobli, zakosi, niz, briši i offset.'],
  'tab:napomene': ['Annotation · Napomene', 'Tekst i kote: linearna, poluprečnik i prečnik.'],
  'tab:ose': ['Centerlines · Osne linije', 'Oznaka centra kruga i osa između dve paralelne ivice.'],
  'tab:slojevi': ['Layers · Slojevi', 'Sloj na kome crtaš: vidljive ivice, nevidljive ivice, ose ili tvoj sloj (Layer Properties, LA).'],
  btnSlojevi: ['Layer Properties · Svojstva lejera (LA)', 'Lista slojeva kao u AutoCAD-u: nov sloj, brisanje sloja, boja, tip linije, debljina, uključi, zaključaj, LTSCALE.'],
  tekuciSloj: ['Tekući sloj', 'Sloj na koji ide novo crtanje. Dok su objekti izabrani, izbor ih prebacuje na taj sloj.'],
  btnAlati: ['Alati: Učenje ili Svi', 'Učenje: na traci su samo komande uvedene do ove vežbe, nove su označene. Svi: cela traka. Kucati se može svaka komanda.'],
  trakaAlati: ['Učenje ili Svi alati', 'Učenje: na traci su samo komande uvedene do ove vežbe, nove imaju žutu tačku. Svi: cela traka. Kucati se može svaka komanda.'],
  trakaDril: ['Trening komandi', 'Vežba kucanja: piše se radnja, a ti kucaš komandu ili alijas (L, PL, REC, O, TR...).'],
  btnDril: ['Trening komandi', 'Vežba kucanja: piše se radnja, a ti kucaš komandu ili alijas (L, PL, REC, O, TR...).'],
  btnProjekti: ['Crteži i fajlovi', 'Otvara spisak crteža, izbor jedinice (mm/cm), čuvanje .cadlab.json i otvaranje .dxf fajla.'],
  btnSnapPodes: ['Podešavanje hvatanja', 'Bira kojih 8 OSNAP modova radi (uključujući PER, TAN i NEA), jednokratni snap i korak mreže.'],
  'prek:gridSnap': ['SNAP (F9)', 'Lepi slobodne tačke na izabrani korak mreže (1–100) dok MREŽA može ostati nezavisno uključena ili isključena.'],
  btnBeleska: ['Beleška na crtežu', 'Dodirni mesto ili objekat na crtežu da ostaviš žutu belešku (Feedback iglu).'],
  btnFb: ['Feedback paket', 'Pregled svih beleški na crtežu, slanje Svemiru ili preuzimanje .json paketa.'],
  btnFbPrikazi: ['Prikaz beleški', 'Uključuje ili skriva dugmad žutih beleški kad želiš sasvim čist CAD alat.'],
  btnUcenje: ['Studentske vežbe', 'Prelaz na vežbe tehničkog crtanja V01–V22, zadatke i predaju profesoru.'],
});

const SLOJEVI = Object.freeze({ VIDLJIVE: 'Visible', NEVIDLJIVE: 'Hidden', OSE: 'Center' });
const POGLEDI = Object.freeze({ nacrt: 'Front', tlocrt: 'Top', bokocrt: 'Left' });
/**
 * F69: paneli trake, kao kartica Home u AutoCAD-u 2025 (acad.cuix, RibbonRoot.cui: ID_TabHome = Draw, Modify,
 * Annotation, Layers; Center Mark i Centerline su na kartici Annotate, panel Centerlines). Redosled alata u panelu je
 * redosled iz acad.cuix (bez alata koje Studio nema). Dokaz: tests/acad2025/traka_2025.json.
 */
const PANELI = Object.freeze({
  crtanje: Object.freeze({ en: 'Draw', kartica: 'Home', alati: ['LINE', 'PLINE', 'CIRCLE', 'ARC', 'RECTANG', 'HATCH', 'XLINE'] }),
  izmena: Object.freeze({ en: 'Modify', kartica: 'Home', alati: ['MOVE', 'COPY', 'MIRROR', 'TRIM', 'FILLET', 'CHAMFER', 'ARRAY', 'ERASE', 'EXPLODE', 'OFFSET'] }),
  napomene: Object.freeze({ en: 'Annotation', kartica: 'Home', alati: ['TEXT', 'DIMLINEAR', 'DIMALIGNED', 'DIMRADIUS', 'DIMDIAMETER'] }),
  ose: Object.freeze({ en: 'Centerlines', kartica: 'Annotate', alati: ['CENTERMARK', 'CENTERLINE'] }),
  slojevi: Object.freeze({ en: 'Layers', kartica: 'Home', slojevi: ['VIDLJIVE', 'NEVIDLJIVE', 'OSE'] }),
});
/** Dugmad van panela (uz komandnu liniju): Undo je u AutoCAD-u na traci za brz pristup, ostalo su tasteri. */
const UPRAVLJANJE = Object.freeze(['UNDO', 'REDO', 'ZOOM', 'ENTER', 'ESC']);
/** Panel u kome je alat (data-k) ili null. */
const panelAlata = (k) => Object.keys(PANELI).find((p) => (PANELI[p].alati || []).includes(k)) || null;

/**
 * Opcije upita po komandi: vrednost Studija -> [natpis u AutoCAD-u, vrednost koja se salje].
 * Kljuc '' su opcije bez komande (objekti izabrani unapred).
 */
const OPCIJE = Object.freeze({
  LINE: { C: ['Close', 'C'], U: ['Undo', 'U'] },
  PLINE: { C: ['Close', 'C'], U: ['Undo', 'U'] },
  DIMALIGNED: { T: ['Text', 'T'] },
  CIRCLE: { '3P': ['3P', '3P'], '2P': ['2P', '2P'], D: ['Diameter', 'D'] },
  ARC: { C: ['Center', 'C'] },
  XLINE: { H: ['Hor', 'H'], V: ['Ver', 'V'], A: ['Ang', 'A'] },
  FILLET: { R: ['Radius', 'R'] },
  CHAMFER: { D: ['Distance', 'D'] },
  MIRROR: { D: ['Yes', 'Y'], N: ['No', 'N'] },
  ARRAY: { R: ['Rectangular', 'R'], PO: ['Polar', 'P'] },
  DIMLINEAR: { T: ['Text', 'T'], H: ['Horizontal', 'H'], V: ['Vertical', 'V'] },
  DIMDIAMETER: { T: ['Text', 'T'] },
  DIMRADIUS: { T: ['Text', 'T'] },
  ZOOM: { E: ['Extents', 'E'], V: ['Exercise', 'V'] },
  HATCH: { SOLID: ['Solid', 'SOLID'], ANSI31: ['ANSI31', 'ANSI31'], ANSI37: ['ANSI37', 'ANSI37'], S: ['Scale', 'S'], A: ['Angle', 'A'], O: ['Select objects', 'O'], P: ['Pick internal point', 'P'] },
  '': { E: ['Erase', 'E'], M: ['Move', 'M'], CO: ['Copy', 'CO'], MI: ['Mirror', 'MI'] },
});

/** Opcija sa recju (ne broj rastojanja i ne „↵ 10“) ulazi u [ ] upita. */
const jeRec = (natpis) => /[A-Za-z]/.test(natpis) && !/^↵/.test(natpis);

/**
 * Upiti: [regularni izraz nad srpskim upitom, (pogodak, z) -> engleski upit]. z(t) dodaje ' or [Opcije]' pre t
 * (t je podrazumevana vrednost '<...>' ili ''), a z.zag daje samo '[Opcije]'. Komanda je kljuc kad isti srpski upit
 * znaci razlicito u dve komande (Druga linija: FILLET „object", CHAMFER „line").
 */
const UPITI = [
  [/^Komanda$/, () => 'Command'],
  [/^Izabrano: \d+ · /, () => 'Command'],
  // LINE, RECTANG
  [/^Prva tačka$/, () => 'Specify first point'],
  [/^Sledeća tačka$/, (m, z) => 'Specify next point' + z('')],
  [/^Prvi ugao$/, () => 'Specify first corner point'],
  [/^Drugi ugao \(ili @širina,visina\)$/, () => 'Specify other corner point'],
  // izbor objekata
  [/^Izaberi objekat za brisanje ili ugao prozora \(↵ kraj\)$/, () => 'Select objects'],
  [/^Izaberi objekte ili ugao prozora \(↵ kad završiš\)$/, () => 'Select objects'],
  [/^Suprotan ugao (prozora|okvira)\b/, () => 'Specify opposite corner'],
  // OFFSET, TRIM
  [/^Rastojanje(?: <(.+)>)?$/, (m) => 'Specify offset distance' + (m[1] != null ? ` <${m[1]}>` : '')],
  [/^Izaberi objekat \(↵ kraj\)$/, () => 'Select object to offset <Exit>'],
  [/^Strana na koju se pomera$/, () => 'Specify point on side to offset'],
  [/^Klikni deo linije koji se odseca \(↵ kraj\)$/, () => 'Select object to trim'],
  // MOVE, COPY, MIRROR
  [/^Bazna tačka$/, () => 'Specify base point'],
  [/^Druga tačka$/, () => 'Specify second point'],
  [/^Druga tačka \(↵ kraj\)$/, () => 'Specify second point <Exit>'],
  [/^Prva tačka ose ogledanja$/, () => 'Specify first point of mirror line'],
  [/^Druga tačka ose ogledanja$/, () => 'Specify second point of mirror line'],
  [/^Obrisati izvorne objekte\? <Ne>$/, (m, z) => `Erase source objects? ${z.zag} <No>`],
  // ARRAY
  [/^Tip niza <Pravougaoni>$/, (m, z) => `Enter the type of array ${z.zag} <R>`],
  [/^Broj kolona(?: <(.+)>)?$/, (m) => 'Enter the number of columns' + (m[1] != null ? ` <${m[1]}>` : '')],
  [/^Broj redova(?: <(.+)>)?$/, (m) => 'Enter the number of rows' + (m[1] != null ? ` <${m[1]}>` : '')],
  [/^Razmak kolona$/, () => 'Specify the distance between columns'],
  [/^Razmak redova$/, () => 'Specify the distance between rows'],
  [/^Centar niza$/, () => 'Specify center point of array'],
  [/^Broj elemenata(?: <(.+)>)?$/, (m) => 'Enter number of items' + (m[1] != null ? ` <${m[1]}>` : '')],
  [/^Ugao popunjavanja(?: <(.+)>)?$/, (m) => 'Specify the angle to fill (+=ccw, -=cw)' + (m[1] != null ? ` <${m[1]}>` : '')],
  // XLINE
  [/^Tačka ili \[Hor\/Ver\/Ugao\]$/, (m, z) => 'Specify a point' + z('')],
  [/^Kroz tačku\b/, () => 'Specify through point'],
  [/^Ugao prave u stepenima$/, () => 'Enter angle of xline (0)'],
  // CIRCLE
  [/^Centar kruga ili \[3T\/2T\]$/, (m, z) => 'Specify center point for circle' + z('')],
  [/^Poluprečnik ili \[Prečnik\]$/, (m, z) => 'Specify radius of circle' + z('')],
  [/^Prečnik$/, () => 'Specify diameter of circle'],
  [/^Prva tačka na krugu$/, () => 'Specify first point on circle'],
  [/^Druga tačka na krugu$/, () => 'Specify second point on circle'],
  [/^Treća tačka na krugu$/, () => 'Specify third point on circle'],
  [/^Prva krajnja tačka prečnika$/, () => "Specify first end point of circle's diameter"],
  [/^Druga krajnja tačka prečnika$/, () => "Specify second end point of circle's diameter"],
  // ARC
  [/^Početna tačka luka ili \[Centar\]$/, (m, z) => 'Specify start point of arc' + z('')],
  [/^Druga tačka luka$/, () => 'Specify second point of arc'],
  [/^Krajnja tačka luka(?: \(luk ide suprotno kazaljci\))?$/, () => 'Specify end point of arc'],
  [/^Centar luka$/, () => 'Specify center point of arc'],
  [/^Početna tačka luka$/, () => 'Specify start point of arc'],
  // FILLET, CHAMFER
  [/^Poluprečnik zaobljenja <(.+)>$/, (m) => `Specify fillet radius <${m[1]}>`],
  [/^Prva linija ili \[Poluprečnik\] \(R = (.+)\)$/, (m, z) => `Select first object${z('')} (Radius = ${m[1]})`],
  [/^Prva dužina reza <(.+)>$/, (m) => `Specify first chamfer distance <${m[1]}>`],
  [/^Druga dužina reza <(.+)>$/, (m) => `Specify second chamfer distance <${m[1]}>`],
  [/^Prva linija ili \[Dužine\] \(D1 = (.+), D2 = (.+)\)$/, (m, z) => `Select first line${z('')} (Dist1 = ${m[1]}, Dist2 = ${m[2]})`],
  [/^Druga linija$/, (m, z, ime) => (ime === 'CHAMFER' ? 'Select second line' : 'Select second object')],
  // kote
  [/^Početak prve pomoćne linije\b/, () => 'Specify first extension line origin'],
  [/^Početak druge pomoćne linije$/, () => 'Specify second extension line origin'],
  [/^Tekst kote\b/, () => 'Enter dimension text'],
  [/^Položaj kotne linije(?: \([^)]*\))? ili \[Tekst\/Hor\/Ver\]$/, (m, z) => 'Specify dimension line location' + z('')],
  [/^Položaj kotne linije, paralelno sa ivicom\b/, (m, z) => 'Specify dimension line location' + z('')],   // F86: DIMALIGNED
  // F87: PLINE, EXPLODE, LTSCALE
  [/^Početna tačka$/, () => 'Specify start point'],
  [/^Izaberi objekte$/, () => 'Select objects'],
  [/^Faktor skale tipa linije <(.+)>$/, (m) => `Enter new linetype scale factor <${m[1]}>`],
  [/^Položaj kote ili \[Tekst\]$/, (m, z) => 'Specify dimension line location' + z('')],
  [/^Izaberi krug ili luk$/, () => 'Select arc or circle'],
  // ose
  [/^Izaberi krug ili luk za oznaku centra$/, () => 'Select circle or arc to add center mark'],
  [/^Izaberi prvu liniju$/, () => 'Select first line'],
  [/^Izaberi drugu liniju$/, () => 'Select second line'],
  // TEXT (F67, izmereno u AutoCAD-u 2025 11.12): Justify/Style Studio nema, pa se ne nude
  [/^Početna tačka teksta$/, () => 'Specify start point of text'],
  // F78: u crtezu u cm upit nosi i visinu na listu, npr. "Visina <25> (2,5 mm na listu 1:100)"
  [/^Visina <([^>]+)>(?: \((.+) mm na listu 1:(\d+)\))?$/, (m) => `Specify height <${m[1]}>${m[2] ? ` (${m[2].replace(',', '.')} mm on the sheet at 1:${m[3]})` : ''}`],
  [/^Ugao teksta <(.+)>$/, (m) => `Specify rotation angle of text <${m[1]}>`],
  [/^Upiši tekst\b/, () => 'Enter text'],
  // HATCH (prema -HATCH u AutoCAD-u; nije izmereno u AutoCAD-u 2025)
  [/^Klikni unutar zatvorene oblasti /, (m, z) => 'Pick internal point' + z('')],
  [/^Izaberi zatvorenu poliliniju ili krug /, (m, z) => 'Select objects' + z('')],
  [/^Skala uzorka <(.+)>$/, (m) => `Specify a scale for the pattern <${m[1]}>`],
  [/^Ugao uzorka <(.+)>$/, (m) => `Specify an angle for the pattern <${m[1]}>`],
  // ZOOM
  [/^Zum$/, (m, z) => `Enter an option ${z.zag}`],
];

/** Opcije upita u trazenom jeziku: [[natpis, vrednost, srpski natpis]]. */
function opcije(ime, opc, j) {
  j = jezik(j);
  const mapa = OPCIJE[ime || ''] || {};
  return (opc || []).map(([natpis, vr]) => {
    const en = mapa[vr];
    if (j === 'sr' || !en || !jeRec(natpis)) return [natpis, vr, null];
    return [en[0], en[1], natpis];
  });
}

/** Engleski upit za srpski (ili null kad ga tabela nema). ime = komanda koja pita (null bez komande). */
function upitEn(ime, sr, opc) {
  const reci = opcije(ime, opc, 'en').filter((o) => jeRec(o[0])).map((o) => o[0]);
  const zag = reci.length ? `[${reci.join('/')}]` : '';
  const z = (t) => (zag ? ` or ${zag}` : '') + t;
  z.zag = zag;
  for (const [re, fn] of UPITI) {
    const m = re.exec(sr);
    if (m) return fn(m, z, ime).replace(/\s+/g, ' ').trim();
  }
  return null;
}

/**
 * Sta komandna linija pokazuje: { glavni, sporedni, opcije }.
 *   sr   — „LINE · Prva tačka:" (kao do sada)
 *   en   — „LINE Specify first point:" (kao komandna linija AutoCAD-a 2025: ime komande, pa upit)
 *   sren — engleski upit, a ispod njega srpski; opcije engleske, uz srpski natpis
 * Kad engleskog upita nema, ostaje srpski (glavni) i nema sporednog reda.
 */
function upit(j, ime, sr, opc) {
  j = jezik(j);
  const srTekst = (ime ? ime + ' · ' : '') + sr + ':';
  const en = j === 'sr' ? null : upitEn(ime, sr, opc);
  if (!en) return { glavni: srTekst, sporedni: null, opcije: opcije(ime, opc, 'sr'), preveden: j === 'sr' };
  return { glavni: (ime ? ime + ' ' : '') + en + ':', sporedni: j === 'sren' ? sr : null, opcije: opcije(ime, opc, j), preveden: true };
}

/** Natpis dugmeta: { glavni, sporedni, naslov } za alat (data-k), sloj (data-sloj), pogled (data-pogled) ili panel trake (F69). */
function natpis(j, vrsta, kljuc, sr) {
  j = jezik(j);
  if (vrsta === 'alat') {
    const a = ALATI[kljuc];
    if (!a || BEZ_PREVODA.includes(kljuc)) return { glavni: sr, sporedni: null, naslov: null };
    if (j === 'sr') return { glavni: sr, sporedni: null, naslov: null };
    if (j === 'en') return { glavni: a[0], sporedni: null, naslov: `${a[0]} (${a[1]}) · ${sr}` };
    return { glavni: sr, sporedni: a[1], naslov: `${a[0]} (${a[1]})` };
  }
  const en = vrsta === 'panel' ? (PANELI[kljuc] || {}).en : (vrsta === 'sloj' ? SLOJEVI : POGLEDI)[kljuc];
  if (!en || j === 'sr') return { glavni: sr, sporedni: null, naslov: null };
  if (j === 'en') return { glavni: en, sporedni: null, naslov: sr };
  return { glavni: sr, sporedni: en, naslov: null };
}

module.exports = {
  JEZICI, PODRAZUMEVANI, KLJUC, NATPISI_JEZIKA, OPIS_JEZIKA, ALATI, BEZ_PREVODA, SLOJEVI, POGLEDI, PANELI, UPRAVLJANJE, panelAlata, OPCIJE, UPITI,
  OPISI_ALATA, OPISI_UI, jezik, upit, upitEn, opcije, natpis,
};
