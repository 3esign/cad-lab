'use strict';
/**
 * cad-lab / katalog / kurikulum.js
 * Jedan redosled AutoCAD bloka: nedelja 0 (PSVT:R screening + remedijalna radionica, F33) i
 * nedelje 1-5 — teme, komande koje se uvode i vezbe iz kataloga.
 *
 * Polaziste je radni nacrt "kicme" (sesija c1796079100542mk99, 20_KURIKULUM_PRESEK.md), uskladjen sa
 * vezbama koje postoje: nedelja n dobija vezbe nivoa n, a komanda se uvodi najkasnije u nedelji prve
 * vezbe koja je trazi. Zato OFFSET, TRIM i LAYER idu u 1. nedelju: vec V02 ima nevidljivu ivicu i
 * trazi OFFSET/TRIM. Anotacija (4.) i list (5.) postoje samo u pravom AutoCAD-u; studio ih nema.
 * Ovo je predlog za odluku profesora, ne potvrdjen raspored predmeta.
 */
const { VEZBE } = require('./vezbe');
const PSVT = require('./psvt');

/** Kako se komanda radi u studiju kad nije komanda iz komandne linije. */
const STUDIO_PUT = Object.freeze({
  OSNAP: 'taster F3 ili dugme OSNAP',
  ORTHO: 'taster F8 ili dugme ORTHO',
  LAYER: 'dugme sloja (Vidljive, Nevidljive, Ose) ili LA: Layer Manager sa sopstvenim slojevima (F87)',
  LINETYPE: 'tip linije ide sa slojem: Nevidljive HIDDEN, Ose CENTER; LT menja tip sopstvenog sloja (F87)',
});

const NEDELJE = Object.freeze([
  {
    n: 1, tema: 'Prostor, preciznost i prve izmene',
    ishod: 'Student crta tacno po merama (koordinate, ORTHO, OSNAP), nevidljivu ivicu stavlja na njen sloj i cita tri pogleda kvadra.',
    uvodi: ['LINE', 'PLINE', 'RECTANG', 'ORTHO', 'OSNAP', 'ZOOM', 'ERASE', 'UNDO', 'REDO', 'OFFSET', 'TRIM', 'LAYER', 'LAYDEL', 'LINETYPE'],
    samoAutocad: ['UNITS', 'interfejs i radni prostor', 'cuvanje .dwg i izvoz .dxf'],
  },
  {
    n: 2, tema: 'Izmene i ponavljanje',
    ishod: 'Student gradi simetrican i ponovljen oblik izmenom postojecih linija umesto crtanja iz pocetka.',
    uvodi: ['MOVE', 'COPY', 'MIRROR', 'ARRAY', 'FILLET', 'CHAMFER', 'EXPLODE', 'ZADATAK1'],
    samoAutocad: ['ROTATE', 'EXTEND'],
  },
  {
    n: 3, tema: 'Organizacija i citanje crteza',
    ishod: 'Student prenosi mere izmedju pogleda konstrukcionim linijama i razlikuje vidljivo od skrivenog u sva tri pogleda.',
    uvodi: ['XLINE', 'LTSCALE'],
    samoAutocad: ['svojstva objekta u Properties (boja, debljina po objektu)'],
  },
  {
    n: 4, tema: 'Anotacija',
    ishod: 'Student kotira i oznacava crtez tako da ga drugi moze izraditi bez pitanja.',
    uvodi: ['DIMLINEAR', 'DIMALIGNED', 'DIMSTYLE', 'TEXT', 'HATCH'],
    samoAutocad: ['BLOCK', 'INSERT'],
  },
  {
    n: 5, tema: 'Kruzni oblici, list i predaja',
    ishod: 'Student crta krug i luk sa osama, stavlja crtez na list u razmeri i predaje PDF i .dxf.',
    uvodi: ['CIRCLE', 'ARC', 'CENTERMARK', 'CENTERLINE', 'DIMDIAMETER', 'DIMRADIUS'],
    samoAutocad: ['LAYOUT', 'viewport u razmeri', 'PLOT u PDF'],
  },
].map((x) => Object.freeze({ ...x, vezbe: VEZBE.filter((v) => v.nivo === x.n).map((v) => v.id) })));

/**
 * Nedelja 0 (pre bloka): PSVT:R screening prostorne vizuelizacije + remedijalna radionica (F33,
 * iz literature 10.18260/1-2--31736 ugrađene u proizvod). Nije deo NEDELJE: vezbe postoje samo
 * u nedeljama 1-5, a nedelja 0 ne uvodi nijednu komandu studija.
 */
const NEDELJA_0 = Object.freeze({
  n: 0,
  tema: 'Provera prostorne vizuelizacije (PSVT:R) i remedijalna radionica',
  ishod: 'Svaki student radi PSVT:R u prvoj nedelji kursa; skor ispod 70% poziva u 4-nedeljnu radionicu prostorne vizuelizacije (Sorby), ucesce u radionici nosi 5% ocene kursa, uz ponovni PSVT:R posle svake faze. Upitnik se radi kao GUI u studiju (dugme "Nedelja 0", F34): skor se cuva u stanje studenta i ulazi u .cadpack manifest (polje nedelja0).',
  izvor: PSVT.IZVOR,
});

/** Nedelja u kojoj se komanda uvodi (0 ako nigde). */
const nedeljaKomande = (k) => (NEDELJE.find((x) => x.uvodi.includes(k)) || { n: 0 }).n;
/** Nedelja vezbe (po nivou). */
const nedeljaVezbe = (id) => (NEDELJE.find((x) => x.vezbe.includes(id)) || { n: 0 }).n;

/**
 * Nesklad kurikuluma: vezba koja trazi komandu uvedenu kasnije ili nigde, komanda bez puta u studiju,
 * komanda studija koja nije uvedena, vezba van nedelja. Prazan niz znaci da je redosled uskladjen.
 * @param {string[]} komandeStudija imena iz studio/komande.js KOMANDE
 */
function nesklad(komandeStudija) {
  const out = [];
  for (const v of VEZBE) {
    const n = nedeljaVezbe(v.id);
    if (!n) out.push(`${v.id}: nije ni u jednoj nedelji`);
    for (const k of v.komande) {
      const m = nedeljaKomande(k);
      if (!m) out.push(`${v.id}: komanda ${k} se nigde ne uvodi`);
      else if (m > n) out.push(`${v.id} (${n}. nedelja): komanda ${k} se uvodi tek u ${m}. nedelji`);
    }
  }
  const studio = new Set(komandeStudija);
  for (const x of NEDELJE) for (const k of x.uvodi) if (!studio.has(k) && !STUDIO_PUT[k]) out.push(`${k} (${x.n}. nedelja): nema je u studiju`);
  for (const k of studio) if (!nedeljaKomande(k)) out.push(`${k}: studio je ima, kurikulum je ne uvodi`);
  return out;
}

/** Komande studija koje nijedna vezba ne trazi (uvedene, ali se ne vezbaju u ocenjenoj vezbi). */
function bezVezbe(komandeStudija) {
  const trazene = new Set(VEZBE.flatMap((v) => v.komande));
  return komandeStudija.filter((k) => !trazene.has(k));
}

/** KURIKULUM.md: jedna tabela po nedeljama + napomene, iz istih podataka koje proverava test. */
function uMarkdown(komandeStudija) {
  const ime = Object.fromEntries(VEZBE.map((v) => [v.id, v.naziv]));
  const red = (x) => {
    const st = x.uvodi.map((k) => (STUDIO_PUT[k] ? `${k} (${STUDIO_PUT[k]})` : k)).join(', ') || '—';
    const vz = x.vezbe.map((id) => `${id} ${ime[id]}`).join('; ') || '—';
    return `| ${x.n} | **${x.tema}**<br>${x.ishod} | ${st} | ${x.samoAutocad.join(', ') || '—'} | ${vz} |`;
  };
  const nes = nesklad(komandeStudija), bv = bezVezbe(komandeStudija);
  return [
    '# Kurikulum AutoCAD bloka: nedelje 0-5',
    '',
    '> Generisano iz `katalog/kurikulum.js` (`npm run kurikulum`, tj. `node tools/gen-kurikulum.js`); testovi `tests/kurikulum.test.js` i `tests/f33-nedelja0.test.js` proveravaju isti sadrzaj. Predlog za odluku profesora, ne potvrdjen raspored predmeta.',
    '',
    '## Nedelja 0 — PSVT:R screening i remedijalna radionica (pre svih vezbi, F33)',
    '',
    `- **${NEDELJA_0.tema}:** ${NEDELJA_0.ishod}`,
    `- Prag poziva u radionicu: PSVT:R skor strogo ispod ${PSVT.PRAG_RADIONICE * 100}%. Radionica nosi ${PSVT.UDIO_U_OCENI * 100}% ocene kursa (max ${PSVT.MAX_BODOVA} bodova — Workshop A = ${PSVT.BODOVI_WORKSHOP_A}, oba workshopa = ${PSVT.MAX_BODOVA}), uz ponovni PSVT:R posle svake radionice.`,
    `- Izvor: ${PSVT.IZVOR} — ${PSVT.CITAT_EFEKTA}.`,
    '',
    'Pravilo za nedelje 1-5: nedelja n dobija vezbe nivoa n; komanda se uvodi najkasnije u nedelji prve vezbe koja je trazi. Komanda koja nije u komandnoj liniji studija ima opisan put (taster ili dugme).',
    '',
    '| Ned. | Tema i ishod | Uvodi se (studio) | Samo u AutoCAD-u | Vezbe u studiju |',
    '|---|---|---|---|---|',
    ...NEDELJE.map(red),
    '',
    `Nesklad: ${nes.length ? nes.join('; ') : 'nema (svaka vezba trazi samo vec uvedene komande, svaka komanda studija je uvedena)'}.`,
    '',
    `Uvedeno u studiju, a nijedna ocenjena vezba ga ne trazi: ${bv.join(', ') || 'nista'}.`,
    '',
  ].join('\n');
}

module.exports = { NEDELJE, NEDELJA_0, STUDIO_PUT, nedeljaKomande, nedeljaVezbe, nesklad, bezVezbe, uMarkdown };
