'use strict';
// F69: koji alat je u kom panelu kartica Home (2D) i Annotate, iz acad.cuix AutoCAD-a 2025 (RibbonRoot.cui + MenuGroup.cui)
const fs = require('fs'), path = require('path');
const d = process.argv[2] || path.join(__dirname, 'cuix');
const rr = fs.readFileSync(path.join(d, 'RibbonRoot.cui'), 'utf8'), mg = fs.readFileSync(path.join(d, 'MenuGroup.cui'), 'utf8');
const mak = {};
for (const m of mg.matchAll(/<MenuMacro UID="([^"]+)"[\s\S]*?<\/MenuMacro>/g)) {
  const c = (/<Command>([^<]*)<\/Command>/.exec(m[0]) || [])[1] || '', n = (/<Name[^>]*>([^<]*)<\/Name>/.exec(m[0]) || [])[1] || '';
  mak[m[1]] = { c, n };
}
const paneli = {};
for (const m of rr.matchAll(/<RibbonPanelSource UID="([^"]+)" Text="([^"]*)"[\s\S]*?<\/RibbonPanelSource>/g)) {
  const kom = [];
  for (const b of m[0].matchAll(/<RibbonCommandButton [^>]*?Text="([^"]*)"[^>]*?MenuMacroID="([^"]+)"/g)) kom.push(`${b[1]} [${(mak[b[2]] || {}).c || '?'}]`);
  for (const b of m[0].matchAll(/<RibbonCommandButton [^>]*?MenuMacroID="([^"]+)"[^>]*?Text="([^"]*)"/g)) kom.push(`${b[2]} [${(mak[b[1]] || {}).c || '?'}]`);
  paneli[m[1]] = { ime: m[2], kom };
}
const izlaz = {};
for (const tab of ['ID_TabHome', 'ID_TabAnnotate']) {
  const t = new RegExp(`<RibbonTabSource [^>]*UID="${tab}"[\\s\\S]*?</RibbonTabSource>`).exec(rr)[0];
  izlaz[tab] = [...t.matchAll(/PanelId="([^"]+)"/g)].map((p) => ({ id: p[1], ...(paneli[p[1]] || { ime: '?', kom: [] }) }));
}
console.log(JSON.stringify(izlaz, null, 1));
