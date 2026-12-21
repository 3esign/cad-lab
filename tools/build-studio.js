'use strict';
// node tools/build-studio.js -> studio/cadlab.bundle.js + oznaka verzije (?v=) u stranama studija (STRANE)
// Jedan izvor istine: isti CommonJS moduli koje testira Node, umotani u mini-require za pregledac.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.join(__dirname, '..');
const MODULI = ['core/geom.js', 'core/srafura.js', 'core/doc.js', 'core/snaps.js', 'core/commands.js', 'core/dxf.js',
  'katalog/vezbe.js', 'katalog/vezbe-ravne.js', 'katalog/projekcije.js', 'katalog/grader.js', 'katalog/koraci.js', 'katalog/objasnjenja.js', 'katalog/svg.js', 'studio/unos.js', 'studio/mere.js', 'studio/slojevi.js', 'studio/podloga.js', 'studio/komande.js', 'studio/jezik.js', 'studio/dril.js', 'studio/panel.js', 'studio/mobi-jezgro.js', 'katalog/slobodno.js', 'studio/stampa.js', 'core/kota.js', 'core/ose.js', 'katalog/kurikulum.js', 'katalog/psvt.js', 'katalog/upitnik.js', 'predaja/kote.js', 'predaja/cadpack.js', 'studio/otvori-paket.js', 'predaja/rasturene.js', 'predaja/acad.js', 'predaja/qr.js', 'predaja/slanje.js', 'studio/projekti.js'];
/** Fajlovi koje stranice ucitavaju i strane koje nose njihovu oznaku verzije. */
const OZNACENI = ['studio/studio.css', 'studio/cadlab.bundle.js', 'studio/app.js', 'studio/ulaz.js', 'studio/razmera.js', 'studio/lekcije.js', 'studio/recnik.js', 'studio/mobi.css', 'studio/mobi.js'];
const STRANE = ['studio/index.html', 'studio/cad.html', 'studio/ulaz.html', 'studio/uputstvo.html', 'studio/lekcije.html', 'studio/recnik.html', 'studio/mobi.html'];
// za oznaku verzije kraj reda se svodi na LF: isti sadrzaj daje istu oznaku bez obzira na git autocrlf
const citaj = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');

function bundle() {
  let out = '/* cad-lab bundle — generisano iz tools/build-studio.js, ne menjati rucno */\n(function (g) {\n' +
    '  var defs = {}, cache = {};\n' +
    '  function norm(from, req) { var b = from.split("/"); b.pop(); req.split("/").forEach(function (p) { if (p === "..") b.pop(); else if (p !== ".") b.push(p); }); var s = b.join("/"); return /\\.js$/.test(s) ? s : s + ".js"; }\n' +
    '  function load(id) { if (cache[id]) return cache[id].exports; var m = cache[id] = { exports: {} }; if (!defs[id]) throw new Error("cadlab: nema modula " + id); defs[id](m, m.exports, function (r) { return load(norm(id, r)); }); return m.exports; }\n';
  for (const rel of MODULI) out += `  defs[${JSON.stringify(rel)}] = function (module, exports, require) {\n${fs.readFileSync(path.join(root, rel), 'utf8')}\n};\n`;
  return out + '  g.cadlab = { require: function (id) { return load(id); } };\n})(typeof window !== "undefined" ? window : globalThis);\n';
}

/**
 * Oznaka verzije studija: otisak sadrzaja stila i skripti. Ide kao ?v= uz svaki od tih fajlova, pa telefon posle
 * objave odmah povuce novu verziju (GitHub Pages kesira fajl 10 minuta, a nova adresa nije u kesu).
 */
function verzija() {
  const h = crypto.createHash('sha256');
  for (const rel of OZNACENI) h.update(rel + '\n' + citaj(rel) + '\n');
  return h.digest('hex').slice(0, 10);
}

const RE_OZNAKE = new RegExp(`((?:href|src)=")(${OZNACENI.map((f) => path.basename(f).replace(/\./g, '\\.')).join('|')})(?:\\?v=[\\w.-]*)?(")`, 'g');
/** Tekst strane sa upisanom oznakom verzije na svim oznacenim fajlovima. */
const saOznakom = (html, v) => html.replace(RE_OZNAKE, (_, pre, fajl, posle) => `${pre}${fajl}?v=${v}${posle}`);

function izgradi() {
  const out = bundle();
  fs.writeFileSync(path.join(root, 'studio', 'cadlab.bundle.js'), out);
  const v = verzija();
  for (const rel of STRANE) {
    const f = path.join(root, rel), staro = fs.readFileSync(f, 'utf8'), novo = saOznakom(staro, v);
    if (novo !== staro) fs.writeFileSync(f, novo);
  }
  console.log('studio/cadlab.bundle.js', out.length, 'B,', MODULI.length, 'modula · verzija', v);
}

if (require.main === module) izgradi();
module.exports = { MODULI, OZNACENI, STRANE, bundle, verzija, saOznakom };
