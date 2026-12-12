'use strict';
/**
 * cad-lab / katalog / objasnjenja.js — F57: „O vežbi“ za svaku vežbu Studija.
 *
 * Semir (09.12.2026): svaka lekcija treba da ima zaokruženo šta student uči, smisao i kako se vežba radi,
 * jasno i jednostavno, „kao detetu“. Zato svaka vežba ima tri dela:
 *   uci   — šta student uči (jedna do tri kratke rečenice),
 *   zasto — zašto je to važno, smisao u pravom crtanju,
 *   kako  — plan rada u 3–5 kratkih tačaka (tačan unos za svaki deo ostaje u koracima, katalog/koraci.js).
 * Vežbe tri projekcije dobijaju i zajednički podsetnik TRI_POGLEDA.
 *
 * Činjenice o skrivenim ivicama i osnovi proverene su na modulu projekcija (sesija F57, pogledi.cjs):
 * npr. V08/V13 imaju po 2 nevidljive linije u prednjem i bočnom izgledu, V09 po 3, osnova V10 su 8 pravih
 * (dva pravougaonika koja se seku). Komande i odgovori (`MI`, `CHA`, `D`, `F`, `R` ...) su iz studio/komande.js;
 * test tests/f57-objasnjenja.test.js proverava da svaka ukucana komanda postoji u Studiju.
 * Tekst je običan; `ovako` je ono što se kuca (stranica ga prikazuje kao kod).
 */

const TRI_POGLEDA = Object.freeze({
  naslov: 'Podsetnik: tri pogleda',
  tekst: [
    'Zamisli da predmet držiš u ruci i gledaš ga iz tri pravca.',
    'Spreda vidiš **prednji izgled**. Odozgo vidiš **osnovu**, i ona se crta ispod prednjeg izgleda. Sa strane vidiš **bočni izgled**, i on se crta desno od prednjeg.',
    'Pogledi stoje u redu. Predmet je u osnovi širok isto koliko i u prednjem izgledu. U bočnom izgledu je visok isto koliko i u prednjem.',
    'Ivica koju vidiš crta se punom linijom. Ivica skrivena iza nečeg crta se isprekidano, na sloju „Nevidljive“.',
    'Mere zavise od tvog indeksa, pa svako crta svoj predmet.',
  ],
});

const PROVERI = 'Kad su koraci ispod zeleni, pritisni Proveri, pa Pošalji profesoru.';

const OBJASNJENJA = Object.freeze({
  V00: {
    uci: 'Prve komande AutoCAD-a: liniju tačno po meri, paralelnu liniju (OFFSET), sečenje viška (TRIM), krug i luk.',
    zasto: 'U AutoCAD-u se ne crta „od oka“. Svaka linija ima tačnu dužinu koju ukucaš. Sa ovih pet komandi nacrtaš skoro svaki ravan predmet. Ovo je proba: mere su iste za sve, a greška ništa ne košta.',
    kako: [
      'Pogledaj crtež: pločica 100 × 60, unutra okvir, tri otvora i ručka na vrhu.',
      'Radi korake ispod redom. U svakom piše tačno šta kucaš, a ↵ znači Enter.',
      'Pogrešio si? ↶ ili `U` ↵ vraća jedan korak nazad. Ništa se ne kvari.',
      PROVERI,
    ],
  },
  V01: {
    uci: 'Kako se predmet prenosi na papir iz tri pravca. Kvadar je obična kutija, pa je svaki njegov pogled pravougaonik. Usput učiš da kucaš meru umesto da klikćeš: `@50,0` znači „50 udesno od poslednje tačke“.',
    zasto: 'Svaki tehnički crtež, od šrafa do kuće, sastoji se od ovakvih pogleda. Iz njih majstor zna kako predmet izgleda i koliki je, iako ga nikad nije video. Kutija je prva stepenica: ostali predmeti su kutije sa dodacima i izrezima.',
    kako: [
      'Na zadatku pročitaj tri mere: širinu, dubinu i visinu.',
      'Prednji izgled je pravougaonik širina × visina. Osnova ispod njega je širina × dubina. Bočni izgled desno je dubina × visina.',
      'Pre svakog pogleda pritisni dugme tog pogleda, pa crtaj sa `REC` ↵, klik, i `@širina,visina` ↵.',
      PROVERI,
    ],
  },
  V02: {
    uci: 'Predmet koji nije kutija. Spreda izgleda kao slovo L, pa se crta liniju po liniju. Učiš i da držiš poglede u redu: ista ivica stoji tačno ispod sebe u osnovi.',
    zasto: 'Tri pogleda su jedan predmet. Ako osnova „pobegne“ ulevo ili udesno, crtež laže i majstor ne može da ga pročita. ORTHO crta samo vodoravno i uspravno, a OSNAP kači klik za teme. Tako ne možeš da promašiš.',
    kako: [
      'Uključi ORTHO (F8) i OSNAP (F3).',
      'Prednji izgled: oblik slova L, sa `L` ↵ ivicu po ivicu, a `C` ↵ zatvara oblik.',
      'Osnova ide ispod, bočni izgled desno. Svaka ivica stepena mora da se poklopi sa istom ivicom u susednom pogledu.',
      'U bočnom izgledu ivica stepena je skrivena iza visokog dela, pa ide isprekidano, na sloj „Nevidljive“. ' + PROVERI,
    ],
  },
  V03: {
    uci: 'Skrivenu ivicu u prednjem izgledu. Deo predmeta stoji iza drugog i spreda se ne vidi. Crtež ipak mora da kaže da je tu, pa se njegova ivica crta isprekidano, na sloju „Nevidljive“.',
    zasto: 'Bez isprekidane linije dva različita predmeta mogu da imaju isti crtež. Isprekidana linija kaže: „iza ovoga ima još nešto“. To je jedno od najvažnijih pravila tehničkog crtanja.',
    kako: [
      'Zamisli stepenik okrenut od tebe: napred je visok, pozadi nizak. Spreda se niski deo ne vidi, jer ga visoki zaklanja.',
      'Prednji izgled crtaj punom linijom, na sloju „Vidljive“.',
      'Za skrivenu ivicu izaberi sloj „Nevidljive“: linija se sama crta isprekidano. Posle vrati sloj „Vidljive“.',
      'U osnovi i bočnom izgledu stepenik se vidi, pa su tu sve linije pune. ' + PROVERI,
    ],
  },
  V04: {
    uci: 'Simetriju. Leva i desna polovina ovog predmeta su iste, kao krila leptira. Nacrtaš jednu polovinu, a drugu dobiješ komandom MIRROR (ogledalo).',
    zasto: 'Mnogi predmeti su simetrični. Crtaš upola manje, a druga strana ne može da ispadne pogrešna, jer je ona slika prve u ogledalu.',
    kako: [
      'Spreda predmet izgleda kao slovo T okrenuto naopako: široka ploča dole, uži deo gore u sredini.',
      'Nacrtaj levu polovinu prednjeg izgleda, do zamišljene ose u sredini.',
      '`MI` ↵ (MIRROR): izaberi tu polovinu, ↵, pa klikni dve tačke na osi u sredini. Na pitanje da li da obriše original pritisni ↵ (Ne).',
      'Isto možeš i u osnovi. ' + PROVERI,
    ],
  },
  V05: {
    uci: 'Kako se crta žleb (kanal) komandama OFFSET i TRIM. Umesto da računaš svaku tačku, napraviš paralelnu liniju na tačnoj udaljenosti i odsečeš ono što štrči.',
    zasto: 'U pravom crtanju retko se kuca svaka koordinata. Brže je i sigurnije „pomeriti“ postojeću ivicu za meru (OFFSET) i očistiti višak (TRIM). Tako se crta većina delova.',
    kako: [
      'Spreda predmet izgleda kao slovo U: dva zida, a između njih kanal kroz celu dubinu.',
      'Nacrtaj spoljnu konturu prednjeg izgleda kao pravougaonik.',
      '`O` ↵ (OFFSET): odmakni ivice za debljinu zida i za dubinu kanala. `TR` ↵ (TRIM): odseci krajeve koji štrče.',
      'U bočnom izgledu dno kanala je skriveno iza zida, pa je ta linija isprekidana. ' + PROVERI,
    ],
  },
  V06: {
    uci: 'Ponavljanje. Tri stepenika su ista, pa jedan nacrtaš, a ostale dobiješ komandom COPY (kopiraj).',
    zasto: 'Kad se nešto ponavlja (stepenice, rupe, prozori, stubovi), crta se jednom i kopira. Svi primerci su sigurno isti, a izmena je brza.',
    kako: [
      'Spreda stepenice izgledaju kao tri stepenika koji se penju udesno. Svi su jednako široki i jednako visoki.',
      'Nacrtaj prvi stepenik: gazište i čelo.',
      '`CO` ↵ (COPY): izaberi ga, ↵, klikni baznu tačku, pa tačku jedan stepenik udesno i naviše. Ponovi za treći, pa ↵.',
      'Osnova i bočni izgled dobijaju linije na istim mestima kao ivice stepenika. ' + PROVERI,
    ],
  },
  V07: {
    uci: 'Kako jedna ista ivica izgleda u tri pogleda. Iz ugla predmeta izrezan je komad, kao ugao odgrižen sa kocke šećera. Izrez se vidi u svakom pogledu, ali svaki put drugačije.',
    zasto: 'Ovde učiš da „čitaš“ crtež: da tri slike u glavi spojiš u jedan predmet. Pomoćne prave (XLINE) prenose meru iz pogleda u pogled, pa ne moraš da računaš.',
    kako: [
      'Izrezan je prednji desni gornji ugao. Prvo nacrtaj prednji izgled sa izrezom.',
      '`XL` ↵ (XLINE): iz temena prednjeg izgleda povuci uspravne pomoćne prave nadole. One pokazuju gde su ivice u osnovi. Vodoravne prave prenose visine u bočni izgled.',
      'U bočnom izgledu deo izreza je skriven, pa su dve linije isprekidane.',
      'Pomoćne prave se ne ocenjuju. ' + PROVERI,
    ],
  },
  V08: {
    uci: 'Otvor koji ide skroz kroz ploču, kao prozor kroz zid. Odozgo ga vidiš, pa je u osnovi puna linija. Spreda i sa strane je skriven u ploči, pa je isprekidan.',
    zasto: 'Isti otvor je u jednom pogledu vidljiv, a u drugom skriven. Kad ovo razumeš, za svaki predmet znaš kad je linija puna, a kad isprekidana.',
    kako: [
      'Osnova: pravougaonik ploče, a unutra pravougaoni otvor. Dva puta `REC`, ili `O` ↵ od ivica ploče.',
      'Prednji izgled: pravougaonik ploče. Zidovi otvora su u ploči, pa su to dve uspravne linije na sloju „Nevidljive“.',
      'Bočni izgled: isto, ploča i dve isprekidane linije.',
      PROVERI,
    ],
  },
  V09: {
    uci: 'Udubljenje koje ne ide do dna, kao kutija bez poklopca utisnuta u ploču. Odozgo izgleda isto kao prolazni otvor. Koliko je duboko, kažu isprekidane linije u drugim pogledima.',
    zasto: 'Osnova sama ne kaže da li otvor ide kroz ceo predmet ili samo do pola. To kažu prednji i bočni izgled. Zato se crtaju sva tri pogleda.',
    kako: [
      'Osnova: ploča i unutra pravougaonik džepa, punom linijom.',
      'Prednji izgled: ploča, a džep isprekidano. To su dve uspravne linije od vrha do dna džepa i jedna vodoravna na dnu džepa.',
      'Bočni izgled: isto, tri isprekidane linije.',
      'Uporedi sa V08: tamo isprekidane linije idu do dna ploče. ' + PROVERI,
    ],
  },
  V10: {
    uci: 'Simetriju na dve strane. Osnova je krst, kao znak plus, a u sredini krsta stoji stub. Predmet je isti levo i desno, ali i napred i pozadi.',
    zasto: 'Simetričan predmet se lakše crta i lakše proverava: ako jedna strana ne liči na drugu, negde je greška. OSNAP (F3) pomaže da klikneš tačno na teme.',
    kako: [
      'Osnova je trik: krst su dva pravougaonika koji se seku. Nacrtaj oba sa `REC`. Kvadrat koji nastane u sredini je baš ivica stuba.',
      'Prednji izgled: ploča krsta, a na njoj stub u sredini. Bočni izgled je istog oblika, sa merama iz dubine.',
      'Posle svakog pogleda uporedi broj linija sa koracima ispod.',
      PROVERI,
    ],
  },
  V11: {
    uci: 'Predmet čiji su delovi jedan iza drugog. Napred je visok deo, a iza njega dva niža kraka, kao zupci viljuške. Spreda se krakovi ne vide, pa su njihove ivice isprekidane.',
    zasto: 'Prednji izgled ne pokazuje sve. Tek osnova otkriva da su pozadi dva kraka sa prorezom. Zato se uvek čitaju sva tri pogleda zajedno.',
    kako: [
      'Počni od osnove, jer se odozgo vidi sve: napred pun pravougaonik, pozadi dva kraka i prorez između njih.',
      'Prednji izgled: visok deo je pravougaonik. Krakovi i prorez su iza njega, pa njihove ivice idu na sloj „Nevidljive“.',
      'Bočni izgled: profil kao slovo L, visok napred, nizak pozadi.',
      PROVERI,
    ],
  },
  V12: {
    uci: 'Da sklopiš sve što si naučio na predmetu sa tri visine i dva reda u dubinu: vidljive i skrivene ivice, poglede u redu, OFFSET, TRIM i MIRROR.',
    zasto: 'Pravi delovi su retko jednostavni. Ovo je proba za ispit: složen predmet se crta mirno, deo po deo, i proverava pogled po pogled.',
    kako: [
      'Pre crtanja pogledaj zadatak i u glavi sastavi predmet: šta je dole, šta je u sredini, šta je na vrhu.',
      'Crtaj pogled po pogled, odozdo nagore: prvo postolje, pa srednji deo, pa vrh.',
      'Pomoćne prave (`XL` ↵) prenose mere iz pogleda u pogled. U bočnom izgledu dve ivice su skrivene.',
      'Posle svakog pogleda uporedi sa koracima ispod: koliko linija ima i koje su isprekidane. ' + PROVERI,
    ],
  },
  V17: {
    uci: 'Kako se ugao odseče koso, komandom CHAMFER. Dva prednja ugla ploče su zakošena pod 45°, kao odsečen ugao kartice.',
    zasto: 'Oštri uglovi se u praksi skoro uvek zakose ili zaoble: ne seku ruku i lakše se sklapaju. CHAMFER to uradi jednim potezom, bez crtanja kose linije i brisanja ostatka.',
    kako: [
      'Osnova: `REC` za ploču.',
      '`CHA` ↵ (CHAMFER), `D` ↵, dužina reza ↵, i još jednom ↵ da druga dužina bude ista. Iste dužine daju 45°. Klikni dve ivice koje se sustižu u uglu, pa ponovi za drugi prednji ugao.',
      'Spreda se kosa ploha vidi kao uzan pravougaonik, pa prednji izgled dobija dve uspravne linije. Bočni izgled dobija jednu.',
      'Oznaka zakošenja: na crtežu zadatka piše npr. `2×15×45°`. To znači dva ugla, rez od 15 i ugao 45°. Kotiraj kosu liniju sa `DLI` ↵, oba kraja uhvati sa OSNAP i kotu postavi vodoravno. Izmeriće 15. Pre postavljanja izaberi Tekst i upiši `2x<>x45%%d`. Studio zameni `<>` merom, a `%%d` je znak za stepen. Ne crtaj liniju i natpis rukom, jer se linija računa kao višak.',
      PROVERI,
    ],
  },
  V13: {
    uci: 'Okruglu rupu. Odozgo je rupa krug. Spreda i sa strane je skrivena u ploči, pa se vide samo njene dve ivice, isprekidano. Kroz sredinu rupe ide osa, tanka crta-tačka linija.',
    zasto: 'Rupe su svuda: za šrafove, cevi i osovine. Osa kaže majstoru gde je tačno centar, da bi znao gde da buši.',
    kako: [
      'Osnova: `REC` za ploču, pa `C` ↵ krug u sredini. Posle centra kucaš poluprečnik, ili `D` ↵ pa prečnik.',
      'Prednji i bočni izgled: ploča, a rupa kao dve isprekidane uspravne linije, razmaknute koliko je rupa široka.',
      'Ose na sloju „Ose“: na krugu `CM` ↵ (krst centra), a u druga dva pogleda `CL` ↵ i klik na dve ivice rupe.',
      PROVERI,
    ],
  },
  V14: {
    uci: 'Valjak koji stoji na ploči, kao konzerva na stolu. Odozgo je krug, a spreda i sa strane pravougaonik.',
    zasto: 'Valjci su delovi svake mašine: osovine, čepovi, nosači. Kad naučiš da je krug odozgo isto što i pravougaonik spreda, čitaš i složene mašinske crteže.',
    kako: [
      'Osnova: pravougaonik postolja i krug valjka. Centar kruga je na pola širine i pola dubine ploče; kucaj ga kao koordinatu ili ga nađi pomoćnim pravama iz sredina ivica.',
      'Prednji i bočni izgled: ploča, a na njoj uspravan pravougaonik valjka, širok koliko je prečnik.',
      'Osa valjka na sloju „Ose“ u sva tri pogleda: `CM` ↵ na krugu, `CL` ↵ između ivica valjka.',
      PROVERI,
    ],
  },
  V15: {
    uci: 'Cev: valjak sa rupom kroz sredinu, kao kolut. Odozgo su to dva kruga sa istim centrom, bez ijedne prave linije.',
    zasto: 'Čaura je jedan od najčešćih mašinskih delova. Valjak i rupa moraju da imaju isti centar i istu osu, inače se deo ne može izraditi.',
    kako: [
      'Osnova: dva kruga iz istog centra. Za drugi krug klikni centar prvog (OSNAP Center).',
      'Prednji i bočni izgled: pravougaonik valjka, a rupa u njemu kao dve isprekidane uspravne linije.',
      'Jedna osa za oba: krst na krugovima i uspravna osa u ostala dva pogleda, na sloju „Ose“.',
      PROVERI,
    ],
  },
  V16: {
    uci: 'Zaobljene uglove (FILLET) i rupe u njihovim centrima. Ploča ima sva četiri ugla zaobljena, a u svakom uglu je rupa, kao za šraf.',
    zasto: 'Zaobljen ugao je jači i bezbedniji od oštrog. Rupa u centru zaobljenja je uobičajena u praksi: šraf je tada svuda jednako udaljen od ivice.',
    kako: [
      'Osnova: `REC` za ploču, pa `F` ↵ (FILLET), `R` ↵ i poluprečnik. Za svaki ugao klikni dve ivice koje se tu sustižu.',
      'Rupe: `C` ↵, a za centar klikni centar luka (OSNAP Center).',
      'Spreda i sa strane zaobljenje nema liniju, jer je prelaz gladak. Rupe su isprekidane, a ose idu na sloj „Ose“.',
      PROVERI,
    ],
  },
  V18: {
    uci: 'Kako se bira više objekata odjednom, okvirom. Smer okvira menja šta se bira. Sleva nadesno (Window, plav) bira samo ono što je celo unutra. Zdesna nalevo (Crossing, zelen) bira i ono što okvir samo dodirne.',
    zasto: 'Pravi crtež ima hiljade linija i niko ih ne bira jednu po jednu. Ko zna oba okvira, za sekund izabere baš ono što treba i ne obriše slučajno nešto drugo.',
    kako: [
      'Crtež je već na platnu. Crveno na slici je višak koji brišeš.',
      'Window (sleva nadesno) uzima samo ono što je celo u okviru. Koristi ga kad okvir mora da preseče nešto što ostaje.',
      'Crossing (zdesna nalevo) uzima i ono što okvir dodirne. Koristi ga kad višak ne možeš da obuhvatiš ceo, a da ne uzmeš i ono što ostaje.',
      'Svaki zadatak rešavaš jednim okvirom, pa `E` ↵ ili Delete. Pogrešio si? ↶ ili dugme „Vrati početni crtež“.',
    ],
  },
  V20: {
    uci: 'Kako se crta zgrada: u centimetrima i u pravoj veličini. Crtaš osnovu male kuće 8 × 5 m, sa zidom, vratima i prozorom.',
    zasto: 'U AutoCAD-u se uvek crta u pravoj veličini. Zid od 8 m kucaš kao 800, jer je jedna jedinica jedan centimetar. Razmera, na primer 1:100, dolazi tek kad crtež ide na papir. Ovo je vežba pred domaći sa vikendicom.',
    kako: [
      'Spoljna ivica zida je pravougaonik 800 × 500. Unutrašnja ivica je 30 unutra, jer je zid debeo 30 cm.',
      'Vrata: dve kratke linije kroz zid, 90 razmaka, pa `TR` ↵ otvori zid između njih. Krilo i luk pokazuju kuda se vrata otvaraju.',
      'Prozor: dve kratke linije kroz zid i linija stakla po sredini zida.',
      PROVERI + ' Kako crtež ide na papir, piše u lekcijama (Razmera i Štampa).',
    ],
  },
});

/** Objašnjenje vežbe ili null. */
const objasnjenjeVezbe = (id) => OBJASNJENJA[String(id || '').toUpperCase()] || null;

module.exports = { OBJASNJENJA, TRI_POGLEDA, objasnjenjeVezbe };
