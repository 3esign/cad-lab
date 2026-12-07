'use strict';
// node tools/build-studio.js -> studio/cadlab.bundle.js
// Jedan izvor istine: isti CommonJS moduli koje testira Node, umotani u mini-require za pregledac.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const MODULI = ['core/geom.js', 'core/doc.js', 'core/snaps.js', 'core/commands.js', 'core/dxf.js',
  'katalog/vezbe.js', 'katalog/vezbe-ravne.js', 'katalog/projekcije.js', 'katalog/grader.js', 'katalog/svg.js', 'studio/unos.js', 'studio/komande.js', 'core/kota.js', 'core/ose.js', 'katalog/kurikulum.js', 'katalog/psvt.js', 'katalog/upitnik.js', 'predaja/kote.js', 'predaja/cadpack.js', 'predaja/rasturene.js', 'predaja/acad.js', 'predaja/qr.js', 'predaja/slanje.js'];
let out = '/* cad-lab bundle — generisano iz tools/build-studio.js, ne menjati rucno */\n(function (g) {\n' +
  '  var defs = {}, cache = {};\n' +
  '  function norm(from, req) { var b = from.split("/"); b.pop(); req.split("/").forEach(function (p) { if (p === "..") b.pop(); else if (p !== ".") b.push(p); }); var s = b.join("/"); return /\\.js$/.test(s) ? s : s + ".js"; }\n' +
  '  function load(id) { if (cache[id]) return cache[id].exports; var m = cache[id] = { exports: {} }; if (!defs[id]) throw new Error("cadlab: nema modula " + id); defs[id](m, m.exports, function (r) { return load(norm(id, r)); }); return m.exports; }\n';
for (const rel of MODULI) {
  const src = fs.readFileSync(path.join(root, rel), 'utf8');
  out += `  defs[${JSON.stringify(rel)}] = function (module, exports, require) {\n${src}\n};\n`;
}
out += '  g.cadlab = { require: function (id) { return load(id); } };\n})(typeof window !== "undefined" ? window : globalThis);\n';
fs.writeFileSync(path.join(root, 'studio', 'cadlab.bundle.js'), out);
console.log('studio/cadlab.bundle.js', out.length, 'B,', MODULI.length, 'modula');
