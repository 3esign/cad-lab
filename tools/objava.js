'use strict';
// node tools/objava.js [--provera] [--nova]
// Gradi javnu granu `javno` iz trenutnog HEAD-a: isti fajlovi bez internih dnevnika, sa sopstvenom
// cistom istorijom (jedan komit po objavi; razvojna istorija se ne prenosi). Radno stablo i `master`
// se ne diraju: stablo se sastavlja u privremenom indeksu. Nista se ne salje na mrezu — to je poseban,
// rucni korak:  git push github javno:main  (github = https://github.com/3esign/cad-lab, Pages iz main /)
// --provera: samo sastavi stablo i proveri zabranjene niske, bez komita.
// --nova: gradi granu iz pocetka (jedan komit bez roditelja); samo dok grana jos nije poslata,
//         inace bi prepisala javnu istoriju i trazila push --force. Grana je poslata 06.12.2026: --nova se vise ne koristi.
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path');
const koren = path.join(__dirname, '..');
const GRANA = 'javno';
/** Autor javnih komitova: GitHub noreply adresa naloga 3esign, da licni mejl ne ide javno. */
const AUTOR = { GIT_AUTHOR_NAME: 'Semir Poturak', GIT_AUTHOR_EMAIL: '119817398+3esign@users.noreply.github.com', GIT_COMMITTER_NAME: 'Semir Poturak', GIT_COMMITTER_EMAIL: '119817398+3esign@users.noreply.github.com' };
/** Interni dnevnici i radni tragovi: ostaju u razvojnom repou, ne idu u javni. */
const IZOSTAVLJENO = ['LOG.md', 'KNOWLEDGE.md', 'STANJE.md', 'UPUTSTVO.md', 'RECNIK.jsonl', 'svemir_kit.json'];
/** Niske koje ne smeju u javno stablo (prosireni regex, bez obzira na velicinu slova). Prvi uzorak je sastavljen iz dva dela da alat ne uhvati sam sebe; ne hvata DXF promenljivu TREEDEPTH. */
const ZABRANJENO = ['tre' + 'ed([^e]|$)', '[a-z0-9._-]+@gmail\\.com', 'BEGIN [A-Z ]*PRIVATE KEY', 'data/secrets\\.json'];

const indeks = path.join(koren, '.git', 'objava.index');
const git = (args, opts = {}) => execFileSync('git', args, { cwd: koren, encoding: 'utf8', env: { ...process.env, GIT_INDEX_FILE: indeks }, ...opts }).trim();
const gitTiho = (args) => { try { return git(args, { stdio: ['ignore', 'pipe', 'ignore'] }); } catch (_) { return null; } };
const samoProvera = process.argv.includes('--provera');
const nova = process.argv.includes('--nova');

try {
  const prljavo = execFileSync('git', ['status', '--porcelain'], { cwd: koren, encoding: 'utf8' }).trim();
  if (prljavo && !samoProvera) { console.error('objava: radno stablo nije cisto; prvo komituj izmene.\n' + prljavo); process.exit(1); }
  const izvor = git(['rev-parse', '--short', 'HEAD']);
  git(['read-tree', 'HEAD']);
  git(['rm', '--cached', '-r', '-q', '--ignore-unmatch', '--', ...IZOSTAVLJENO]);

  // zabranjene niske u svemu sto ide javno (i u binarnim fajlovima)
  const nalazi = [];
  for (const uzorak of ZABRANJENO) {
    const r = gitTiho(['grep', '--cached', '-a', '-l', '-i', '-E', uzorak]);
    if (r) for (const f of r.split('\n')) nalazi.push(`${f}  <-  ${uzorak}`);
  }
  // javna verzija mora da ima ulaz i licencu, a studio ne sme da ucitava samoprobu sa javne adrese
  const fajlovi = new Set(git(['ls-files']).split('\n'));
  for (const f of ['index.html', 'LICENSE', 'README.md', '.nojekyll', 'studio/index.html', 'studio/cadlab.bundle.js'])
    if (!fajlovi.has(f)) nalazi.push(`${f}  <-  nedostaje u javnom stablu`);
  for (const f of IZOSTAVLJENO) if (fajlovi.has(f)) nalazi.push(`${f}  <-  interni fajl je ostao u javnom stablu`);
  const app = git(['show', ':studio/app.js']);
  if (!/LOKALNO && \/\[\?&\]proba=1\//.test(app)) nalazi.push('studio/app.js  <-  samoproba (?proba=1) nije ogranicena na lokalno otvaranje');
  if (nalazi.length) { console.error('objava: ZAUSTAVLJENO, javno stablo nije cisto:\n  ' + nalazi.join('\n  ')); process.exit(1); }

  const stablo = git(['write-tree']);
  const prethodni = gitTiho(['rev-parse', '--verify', '--quiet', 'refs/heads/' + GRANA]);
  console.log(`objava: izvor ${izvor}, ${fajlovi.size} fajlova, stablo ${stablo.slice(0, 10)}, provera niski cista`);
  if (samoProvera) { console.log('objava: --provera, bez komita'); process.exit(0); }
  const roditelj = nova ? null : prethodni;
  if (roditelj && git(['rev-parse', prethodni + '^{tree}']) === stablo) { console.log(`objava: grana ${GRANA} je vec na ovom sadrzaju (${prethodni.slice(0, 7)})`); process.exit(0); }
  const d = new Date(), dan = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; // lokalni datum, ne UTC
  const poruka = roditelj ? `cad-lab: objava ${dan}` : `cad-lab: prva javna objava ${dan}`;
  const komit = git(['commit-tree', stablo, ...(roditelj ? ['-p', roditelj] : []), '-m', poruka], { env: { ...process.env, GIT_INDEX_FILE: indeks, ...AUTOR } });
  git(['update-ref', 'refs/heads/' + GRANA, komit]);
  console.log(`objava: ${GRANA} -> ${komit.slice(0, 7)} (${poruka})${nova && prethodni ? `; prethodni vrh ${prethodni.slice(0, 7)} vise nije u grani` : ''}`);
  console.log(`sledece (rucno, tek po odluci): git push github ${GRANA}:main`);
} finally {
  fs.rmSync(indeks, { force: true });
}
