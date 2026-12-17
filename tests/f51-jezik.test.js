'use strict';
/**
 * cad-lab / tests / f51-jezik.test.js
 * F51: prekidac jezika SR / SR+EN / EN (studio/jezik.js). Engleski tekst se poredi sa onim sto AutoCAD 2025 stvarno
 * ispisuje (tests/acad2025/upiti_2025.txt, accoreconsole en-US) i sa imenima iz njegovog acad.cuix
 * (tests/acad2025/cuix_imena_2025.json). Svaki upit do kog komanda Studija moze da dodje mora imati engleski oblik.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const K = require('../studio/komande');
const J = require('../studio/jezik');
const P = require('../katalog/projekcije');

const koren = path.join(__dirname, '..');
const IZMERENO = fs.readFileSync(path.join(__dirname, 'acad2025', 'upiti_2025.txt'), 'utf8').split('\n').filter((l) => l && !l.startsWith('#'));
const CUIX = JSON.parse(fs.readFileSync(path.join(__dirname, 'acad2025', 'cuix_imena_2025.json'), 'utf8'));

function studio() {
  const S = { ent: [], undo: [], nextId: 1, sloj: 'VIDLJIVE', pogled: 'nacrt', kursor: { x: 0, y: 0 }, ortho: false, kom: null, izbor: [] };
  const trag = { poruke: [] };
  const M = K.motor(S, { zapisi: () => {}, poruka: (t) => trag.poruke.push(t), sacuvaj: () => {}, zum: () => {}, tolerancija: () => 2 });
  const upiti = [];
  const beleži = () => { const [t, o] = M.upit(); upiti.push({ ime: S.kom ? S.kom.ime : null, t, o }); };
  /** Korak: string se kuca, [x, y] je klik. Posle svakog koraka belezi upit. */
  const radi = (...koraci) => { for (const k of koraci) { if (Array.isArray(k)) M.tacka({ x: k[0], y: k[1] }); else M.predaj(k); beleži(); } };
  beleži();
  return { S, M, trag, radi, upiti };
}

/** Obilazak svih komandi Studija, sa engleskim kljucnim recima tamo gde ih upit nudi (Y, P, D, R ...). */
function obilazak() {
  const st = studio();
  const { radi, M, S } = st;
  radi('L', '0,0', '100,0', '100,50', 'U', '100,50', '0,50', 'C');
  radi('REC', '200,0', '@50,40');
  radi('XL', 'H', '0,10', '', 'XL', 'A', '30', '50,50', '', 'XL', '5000,5000', '5100,5100', '');
  radi('C', '300,0', 'D', '20', 'C', '3000,0', '10', 'C', '3P', '400,0', '420,0', '410,10', 'C', '2P', '500,0', '520,0');
  radi('A', '600,0', '610,10', '620,0', 'A', 'C', '700,0', '710,0', '700,10');
  radi('O', '5', [50, 0], [50, -10], '', 'O', '', [50, -5], [50, -20], '');
  radi('L', '50,-30', '50,70', '', 'TR', [75, 0], '');
  radi('E', [9000, 9000], [9100, 9100], '');
  radi('M', [50, 0], '', '0,0', '0,0');
  radi('CO', [50, 0], '', '0,0', '10,0', '');
  radi('MI', [50, 0], '', '0,0', '0,10', 'Y');
  radi('MI', [50, 50], '', '0,0', '0,10', 'N');
  radi('AR', [300, 10], '', 'R', '2', '2', '20', '20');
  radi('AR', [300, 10], '', 'P', '0,0', '4', '360');
  radi('L', '1000,0', '1100,0', '', 'L', '1100,0', '1100,100', '');
  radi('F', 'R', '5', [1050, 0], [1100, 50]);
  radi('L', '1200,0', '1300,0', '', 'L', '1300,0', '1300,100', '');
  radi('CHA', 'D', '5', '', [1250, 0], [1300, 50]);
  radi('L', '2000,0', '2100,0', '', 'L', '2000,20', '2100,20', '');
  radi('DLI', '2000,0', '2100,0', 'T', '', 'H', '2050,-20');
  radi('DDI', [3010, 0], 'T', '<>', '3030,10');
  radi('DRA', [3010, 0], '3030,-10');
  radi('CM', [3010, 0], '');
  radi('CL', [2050, 0], [2050, 20]);
  radi('DT', '5000,0', '', '', 'Ana', '', 'TEXT', '5000,50', '5', '90', 'B', '');
  radi('Z', 'E');
  // izbor bez komande: klik u prazno, pa okvir; zatim izabrano i opcije
  M.izborKlik({ x: 2200, y: 40 }); st.upiti.push({ ime: null, t: M.upit()[0], o: M.upit()[1] });
  M.izborKlik({ x: 1990, y: 15 }); st.upiti.push({ ime: null, t: M.upit()[0], o: M.upit()[1] });
  radi('AR', 'R', '');
  return { ...st, S };
}

/** Osnovni deo engleskog upita: bez ' or [..]', '[..]', '<..>' i dodatka Studija u zagradi (Radius = 5). */
const osnova = (en) => en.replace(/ \((Radius|Dist1) = [^)]*\)$/, '').replace(/ or \[[^\]]*\]/, '').replace(/ \[[^\]]*\]/, '').replace(/ <[^>]*>$/, '').trim();
/** Kljucne reci iz [ ] izmerenih upita koji pocinju tom osnovom. */
const recIzmereno = (baza) => new Set(IZMERENO.filter((l) => l.startsWith(baza)).flatMap((l) => [...l.matchAll(/\[([^\]]*)\]/g)].flatMap((m) => m[1].split('/'))));

test('f51: svaki upit do kog komanda Studija dodje ima engleski oblik', () => {
  const { upiti } = obilazak();
  const bez = upiti.filter((u) => !J.upitEn(u.ime, u.t, u.o));
  assert.deepEqual(bez.map((u) => `${u.ime}: ${u.t}`), []);
  const komande = new Set(upiti.map((u) => u.ime).filter(Boolean));
  for (const k of ['LINE', 'RECTANG', 'XLINE', 'CIRCLE', 'ARC', 'OFFSET', 'TRIM', 'ERASE', 'MOVE', 'COPY', 'MIRROR', 'ARRAY', 'FILLET', 'CHAMFER', 'DIMLINEAR', 'DIMDIAMETER', 'DIMRADIUS', 'CENTERMARK', 'CENTERLINE', 'TEXT', 'ZOOM']) {
    assert.ok(komande.has(k), 'obilazak prolazi kroz ' + k);
  }
  assert.ok(upiti.length > 80, 'obidjeno je ' + upiti.length + ' upita');
  const sr = new Set(upiti.map((u) => u.t.replace(/: .*$/, '')));
  for (const t of ['Suprotan ugao okvira', 'Suprotan ugao prozora', 'Komanda']) assert.ok(sr.has(t), 'obilazak prolazi kroz upit ' + t);
  assert.ok(upiti.some((u) => /^Izabrano: \d+ · /.test(u.t)), 'obilazak prolazi kroz izbor bez komande');
});

test('f51: engleski upit je AutoCAD-ov (izmeren u AutoCAD-u 2025), sa samo onim opcijama koje Studio ume', () => {
  const { upiti } = obilazak();
  const vidjeno = new Set();
  for (const u of upiti) {
    const en = J.upitEn(u.ime, u.t, u.o);
    if (vidjeno.has(en)) continue;
    vidjeno.add(en);
    if (en === 'Command') { assert.ok(IZMERENO.includes('Command:')); continue; }
    const baza = osnova(en);
    assert.ok(IZMERENO.some((l) => l.startsWith(baza)), `„${baza}“ (iz „${en}“) nije izmeren u AutoCAD-u 2025`);
    const reci = recIzmereno(baza);
    const ponudjene = (/\[([^\]]*)\]/.exec(en) || [, ''])[1].split('/').filter(Boolean);
    for (const r of ponudjene) {
      if (u.ime === 'ZOOM' && r === 'Exercise') continue;   // Studio: zum na vezbu, AutoCAD to nema
      if (u.ime === 'ZOOM' && r === 'Extents') { assert.ok(IZMERENO.some((l) => /\[[^\]]*Extents[^\]]*\]/.test(l))); continue; }
      assert.ok(reci.has(r), `opcija ${r} u „${en}“ nije u izmerenom upitu (${[...reci].join('/')})`);
    }
  }
  assert.ok(vidjeno.size >= 45, 'razlicitih engleskih upita: ' + vidjeno.size);
});

test('f51: tri polozaja komandne linije; SR je isti kao pre F51', () => {
  const o = [['Zatvori', 'C'], ['Poništi', 'U']];
  assert.deepEqual(J.upit('sr', 'LINE', 'Sledeća tačka', o), { glavni: 'LINE · Sledeća tačka:', sporedni: null, opcije: [['Zatvori', 'C', null], ['Poništi', 'U', null]], preveden: true });
  assert.deepEqual(J.upit('sren', 'LINE', 'Sledeća tačka', o), { glavni: 'LINE Specify next point or [Close/Undo]:', sporedni: 'Sledeća tačka', opcije: [['Close', 'C', 'Zatvori'], ['Undo', 'U', 'Poništi']], preveden: true });
  assert.deepEqual(J.upit('en', 'LINE', 'Sledeća tačka', o), { glavni: 'LINE Specify next point or [Close/Undo]:', sporedni: null, opcije: [['Close', 'C', 'Zatvori'], ['Undo', 'U', 'Poništi']], preveden: true });
  assert.equal(J.upit('en', null, 'Komanda', []).glavni, 'Command:');
  assert.equal(J.upit('sr', null, 'Komanda', []).glavni, 'Komanda:');
  assert.equal(J.upit('sren', 'MIRROR', 'Obrisati izvorne objekte? <Ne>', [['Da', 'D'], ['Ne', 'N']]).glavni, 'MIRROR Erase source objects? [Yes/No] <No>:');
  // OFFSET: brojevi i „↵ 10“ ostaju kako jesu, nisu kljucne reci
  assert.deepEqual(J.upit('en', 'OFFSET', 'Rastojanje <10>', [['↵ 10', ''], ['5', '5']]), { glavni: 'OFFSET Specify offset distance <10>:', sporedni: null, opcije: [['↵ 10', '', null], ['5', '5', null]], preveden: true });
  // nepoznat upit ne nestaje: ostaje srpski
  assert.deepEqual(J.upit('en', 'LINE', 'Nešto novo', []), { glavni: 'LINE · Nešto novo:', sporedni: null, opcije: [], preveden: false });
  assert.equal(J.jezik('xx'), 'sren'); assert.equal(J.jezik(null), 'sren'); assert.equal(J.PODRAZUMEVANI, 'sren');
});

test('f51: engleske kljucne reci rade u komandama (MIRROR Y, ARRAY P), srpske i dalje rade', () => {
  const a = studio();
  a.radi('L', '0,0', '10,0', '', 'MI', [5, 0], '', '0,5', '10,5', 'Y');
  assert.equal(a.S.ent.length, 1, 'Yes brise izvor');
  assert.equal(a.S.ent[0].p1.y, 10);
  const b = studio();
  b.radi('L', '0,0', '10,0', '', 'MI', [5, 0], '', '0,5', '10,5', 'D');
  assert.equal(b.S.ent.length, 1, 'Da i dalje brise izvor');
  const c = studio();
  c.radi('L', '10,0', '20,0', '', 'AR', [15, 0], '', 'P', '0,0', '4', '360');
  assert.equal(c.S.ent.length, 4, 'P je polarni niz sa 4 elementa');
  const d = studio();
  d.radi('L', '10,0', '20,0', '', 'AR', [15, 0], '', 'PO', '0,0', '3', '360');
  assert.equal(d.S.ent.length, 3, 'PO i dalje radi');
  // svaka engleska opcija salje vrednost koju komanda prima: obilazak sa Y, P, D, R, T, H, A, C, 3P, 2P prolazi bez poruke o gresci
  const { trag } = obilazak();
  assert.deepEqual(trag.poruke.filter((p) => /Odgovori Da ili Ne|Tip niza: R/.test(p)), []);
});

test('f51: nazivi alata su iz acad.cuix AutoCAD-a 2025; pogledi i slojevi prate AutoCAD', () => {
  const ocisti = (s) => s.replace(/\.\.\.$/, '');
  for (const [k, [en, kuca]] of Object.entries(J.ALATI)) {
    const kom = k === 'UNDO' ? 'U' : k === 'REDO' ? 'MREDO' : k;   // Redo: ID_Redo ^C^C_mredo 1
    const izvor = [...(CUIX.makro[kom] || []), ...(CUIX.traka[kom] || [])].map(ocisti);
    assert.ok(izvor.includes(en), `${k}: „${en}“ nije u acad.cuix (${izvor.join(', ')})`);
    assert.ok(k === 'ZOOM' ? kuca === 'ZOOM E' : k === 'UNDO' ? kuca === 'U' : kuca === k, k);
  }
  const vidi = IZMERENO.find((l) => l.startsWith('Enter an option [Top/Bottom/Front'));
  for (const v of Object.values(J.POGLEDI)) assert.ok(vidi.includes(v), 'pogled ' + v + ' je opcija -VIEW Orthographic');
  assert.deepEqual(Object.keys(J.POGLEDI).sort(), Object.keys(P.NAZIVI_POGLEDA).sort());
  assert.deepEqual(Object.keys(J.SLOJEVI).sort(), ['NEVIDLJIVE', 'OSE', 'VIDLJIVE']);
  assert.equal(J.SLOJEVI.NEVIDLJIVE, 'Hidden'); assert.equal(J.SLOJEVI.OSE, 'Center');
  // dugme: SR+EN = srpski natpis i ispod ono sto se kuca; EN = naziv iz AutoCAD-a; SR = kao pre
  assert.deepEqual(J.natpis('sren', 'alat', 'LINE', 'Linija'), { glavni: 'Linija', sporedni: 'LINE', naslov: 'Line (LINE)' });
  assert.deepEqual(J.natpis('en', 'alat', 'LINE', 'Linija'), { glavni: 'Line', sporedni: null, naslov: 'Line (LINE) · Linija' });
  assert.deepEqual(J.natpis('sr', 'alat', 'LINE', 'Linija'), { glavni: 'Linija', sporedni: null, naslov: null });
  assert.deepEqual(J.natpis('en', 'alat', 'ENTER', '↵'), { glavni: '↵', sporedni: null, naslov: null });
  assert.deepEqual(J.natpis('sren', 'pogled', 'tlocrt', 'Osnova'), { glavni: 'Osnova', sporedni: 'Top', naslov: null });
  assert.deepEqual(J.natpis('en', 'sloj', 'OSE', 'Ose'), { glavni: 'Center', sporedni: null, naslov: 'Ose' });
});

test('f51: Studio ima prekidac SR / SR+EN / EN, srpski red upita i modul u paketu', () => {
  const html = fs.readFileSync(path.join(koren, 'studio', 'index.html'), 'utf8');
  const dugmad = [...html.matchAll(/data-jezik="(\w+)" aria-pressed="(\w+)"[^>]*>([^<]+)</g)].map((m) => [m[1], m[2], m[3]]);
  // dva kompleta: gore (telefon) i dole pored OSNAP ... DYN (siri ekran); CSS pokazuje tacno jedan
  const komplet = [['sr', 'false', 'SR'], ['sren', 'true', 'SR+EN'], ['en', 'false', 'EN']];
  assert.deepEqual(dugmad, [...komplet, ...komplet]);
  assert.match(html, /class="grupa jezik jezik-gore"/); assert.match(html, /class="grupa jezik jezik-dole"/);
  assert.match(html, /<span id="upitSr" class="upit-sr" hidden><\/span>/);
  // svako dugme alata ima engleski naziv (osim ↵ i Esc)
  const alati = [...html.matchAll(/class="alat[^"]*" data-k="([A-Z]+)"/g)].map((m) => m[1]);
  for (const k of alati) assert.ok(J.ALATI[k] || J.BEZ_PREVODA.includes(k), 'alat ' + k);
  const app = fs.readFileSync(path.join(koren, 'studio', 'app.js'), 'utf8');
  assert.match(app, /J\.upit\(S\.jezik, S\.kom \? S\.kom\.ime : null, tekst, opc\)/);
  assert.match(app, /zapisi\('jezik', \{ vr: j \}\)/, 'promena jezika ide u dnevnik poteza (.cadpack)');
  assert.match(app, /upisi\(J\.KLJUC, j\)/, 'izbor se pamti u pregledacu');
  const B = require('../tools/build-studio');
  assert.ok(B.MODULI.includes('studio/jezik.js'));
  assert.ok(fs.readFileSync(path.join(koren, 'studio', 'cadlab.bundle.js'), 'utf8').includes('defs["studio/jezik.js"]'));
  const css = fs.readFileSync(path.join(koren, 'studio', 'studio.css'), 'utf8');
  assert.match(css, /\.upit-sr \{ display: none; \}/, 'polozen telefon: srpski upit ide u opis, ne u drugi red');
});
