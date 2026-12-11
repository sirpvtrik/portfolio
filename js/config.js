/* ---------- Projektek (Patrik listája) ---------- */
// cat: a pillen a cím alatt nagybetűvel; meta: egyelőre nem jelenik meg
// image: hoverre a pill belsejében középről kinyíló kép (focus: a kép melyik pontja kerüljön középre, 0..1)
// A hullámok kattintásra a kép 3 árnyalatára váltanak (automatikusan a képből; palette: [[r,g,b] ×3] kézzel felülírja,
// color: tartalék szín, ha nincs kép; ha egyik sincs, semleges ezüst: a hullám sose maradjon fehér, mert az üresnek / hibásnak hat)
export const PROJECTS = [
  // kategóriánként egymás alatt (Patrik: így nem kell kategória-szűrő, egyben látszik, ami összetartozik)
  { id: 'P01', name: 'Water',           cat: 'Font',  meta: '', image: 'assets/projects/water/cover.webp', focus: [0.52, 0.5],
    // grafit (Patrik): a borító szinte fekete, elmosva hoverre üresnek látszott; „valami sötét kéne, fekete” (a tiszta fekete nem látszik
    // színként), majd „egy nagyon picit sötétebben, és a hullám és a pill is vegye fel a színét”: a hullám és a szétnyitott test is grafit
    palette: [[0.6, 0.64, 0.7], [0.45, 0.48, 0.53], [0.33, 0.35, 0.39]],
    img: { tint: [0.56, 0.6, 0.66], floor: 0.15, black: 0.015, gain: 6 },
    detail: {   // Patrik szövege (a Behance-en ez áll fent; „legyen egyelőre ez a szöveg”)
      label: { hu: 'Betűtípus', en: 'Typeface' },
      intro: { hu: 'Az Everything is type projekt keretében az angol ABC-t alufóliából formáltam meg, amely tökéletesen tükrözi a techno világának csillogó, futurisztikus esztétikáját. A betűkészlet a Water nevet kapta, utalva az alufólia fényjátékára és a techno kultúrában betöltött szerepére, ahol a víz gyakran fontosabb, mint az alkohol. Az alkotásomat a cyber sigilism stílus ihlette, és minden betűt kézzel formáltam meg.',
               en: 'As part of the Everything is type project, I crafted the English alphabet from aluminum foil, reflecting the shimmering, futuristic aesthetics of the techno world. The typeface was named Water, referencing the play of light on the foil and its connection to techno culture, where water often takes precedence over alcohol. My work was inspired by the cyber sigilism style, and each letter was meticulously shaped by hand.' },
      text: '',
      full: [
        // a borító után a második kép (Patrik): a betűk felülről fotózva, szétszórva (külön kép, nem az összehasonlításé)
        { src: 'assets/projects/water/betuk-felulrol.webp', aspect: 1920 / 1285 },
        // előtte / utána (Patrik: a Behance-en csúszkával; itt üvegcsúszka vagy kaparás, lásd drum.js CMP_HEAD): balra a
        // rendszerezett, digitalizált betűk, jobbra az eredeti fotók
        { src: 'assets/projects/water/abc-rendszerezett.webp', compare: 'assets/projects/water/abc-eredeti.webp', aspect: 1920 / 1080,
          labels: [{ hu: 'Rendszerezett', en: 'Arranged' }, { hu: 'Eredeti fotók', en: 'Original photos' }] },
        // az ábécé betűnként (Patrik GIF-je, 26 kocka × 0,15 s, ismétlődő MP4-ként; a poszter az első kockája, az A)
        { src: 'assets/projects/water/abc-a.webp', video: 'assets/projects/water/abc.mp4', loop: true, aspect: 1920 / 1080 },
        // két betű közelről (Patrik: „elsőnek a W, aztán az E”)
        { src: 'assets/projects/water/w.webp', aspect: 2000 / 1339 },
        { src: 'assets/projects/water/e.webp', aspect: 2000 / 1339 },
        // a három plakát egy sorban, egymást bevárva (Patrik: a WATER-es, a fehér, majd az Arzenálos; drum.js: wait)
        { wait: [
          { src: 'assets/projects/water/plakat-water.webp', aspect: 1500 / 2000 },
          { src: 'assets/projects/water/plakat-heartbeat.webp', aspect: 1296 / 1728 },
          { src: 'assets/projects/water/plakat-arzenal.webp', aspect: 1296 / 1728 },
        ] },
      ],
      gallery: [],
    } },
  { id: 'P02', name: 'Kurwa',           cat: 'Font',  meta: '', image: 'assets/projects/kurwa/cover.webp', focus: [0.5, 0.55],
    palette: [[0.84, 0.84, 0.88], [0.62, 0.62, 0.67], [0.47, 0.47, 0.52]],   // ezüst flitter (a kép fekete-fehér)
    detail: {   // Patrik szövege (HU / EN): a leírás a cím alatt (betűközzel szétnyílva jön, görgetésre összecsukódik), utána csak a képek
      // (Patrik: a portfólió-oldalra nem kell nyelvenként 1500 karakter; az elején egy leírás a munkáról)
      label: { hu: 'Display betűtípus', en: 'Display typeface' },
      // a leírás az oldal elején (Patrik: „a projekt elejére akarok egy leírást a munkákról csak”; a képek között már nincs
      // szöveg): a jóváhagyott mondatokból
      intro: { hu: "Szláv space glam és techno-futurizmus egy betűtípusban: a KURWA latin betűi cirillnek hatnak, mégis bárki elolvassa őket. Display betűtípusnak készült, nagy felületekre: plakátokra, címekre, rövid feliratokra. A formái keményen szögletesek, ismerősek, mégis idegenek, mintha egy távoli rendszer jelzéseiről olvasnánk le őket. Plakátokon és egy kísérleti alkalmazás három képernyőjén mutatom meg, mire képes.", en: "Slavic space glam and techno-futurism in one typeface: KURWA's Latin letters look Cyrillic, yet anyone can read them. It was designed as a display typeface for large surfaces: posters, headlines, short labels. The forms are hard and angular, familiar yet foreign, as if read off the signals of a distant system. Posters and three screens of an experimental app show what it can do." },
      text: { hu: "A KURWA display betűtípusnak készült, nagy felületekre: plakátokra, címekre, rövid feliratokra és azonosító jellegű szövegekre. A betűi latin betűk, de úgy terveztem őket, hogy cirillnek hassanak, mégis olvasható maradjon annak is, aki nem tud cirillül olvasni. A formái keményen szögletesek, ismerősek, mégis idegenek, mintha egy távoli rendszer jelzéseiről olvasnánk le őket. A KURWA név eredete a talán legismertebb szláv káromkodás. A betűtípus az Auren átalakításából indult, de a végeredmény nagyrészt újrarajzolt, az eredetiből már csak nyomokban maradt meg valami. A plakátokon a betűk bolygókkal, űrkőzetekkel és űrbeli rave-öltözékekkel találkoznak. Kíváncsi voltam, hogyan működne egy teljes alkalmazás, ha csak ezzel az egy betűtípussal építeném fel. Ezért kísérleteztem három képernyővel egy kozmikus techno eseménysorozathoz: a kezdőképernyő bemutatja a fellépőt, a második listázza a bolygókon tartott bulikat, a harmadik pedig a jegy. A címek, a gombok és a rendszerfeliratok is mind KURWA betűtípussal készültek. A kísérlet megmutatta, hogy a betűtípus nemcsak nagy méretben, hanem UI-elemként is megállja a helyét: címkén, gombon, rendszer-overlayen. A képernyőket animáltam is: a szövegek betűnként, sci-fi módon íródnak ki, mintha a rendszer épp most töltené be őket. A karakterkészlet a nagy- és kisbetűk mellett ékezetes változatokat és számokat is tartalmaz.", en: "KURWA was designed as a display typeface for large surfaces: posters, headlines, short labels and ID-style text. Its letters are Latin, but I designed them to feel Cyrillic while staying readable for anyone who can't read Cyrillic. The forms are hard and angular, familiar yet foreign, as if read off the signals of a distant system. The name KURWA comes from what is perhaps the best-known Slavic swear word. The typeface started as a transformation of Auren, but the final design is largely redrawn, with only traces of the original structure left. In the posters the letters meet planets, space rocks and cosmic rave outfits. I was curious how a complete app would work if it were built with this one typeface only, so I experimented with three screens for a cosmic techno event series: the home screen introduces the performer, the second lists the parties held on different planets, and the third is the ticket. Headlines, buttons and system labels are all set in KURWA. The experiment showed that the typeface holds up not only at large sizes but also as a UI element: on labels, buttons and system overlays. I also animated the screens: the text writes itself out letter by letter, sci-fi style, as if the system were loading it right now. Alongside upper and lower case, the character set includes accented letters and numerals." },   // a képernyőolvasónak (és a régi kártyás nézetnek) egyben
      // a nyitó adatlap sora (a magazin-elrendezéshez: csak fejezetekkel (chapters) látszik; Patriknak a magazin nem jött be)
      meta: [
        { k: { hu: 'Típus', en: 'Type' }, v: { hu: 'Display betűtípus', en: 'Display typeface' } },
        { k: { hu: 'Karakterkészlet', en: 'Character set' }, v: { hu: 'Kis- és nagybetűk, ékezetek, számok', en: 'Upper & lower case, accents, numerals' } },
        { k: { hu: 'Alkalmazás', en: 'Applied to' }, v: { hu: 'Plakátok, app-képernyők', en: 'Posters, app screens' } },
      ],
      // a borító után a nagy képek a javasolt (Patrik által elfogadott) sorrendben: ábécé → pangram → БЖЕТ → catalog →
      // bolygók (Patrik EARTH.gif-je ismétlődő MP4-ként), a saját 16:9-es arányukban; a galériában az app-képernyők
      // a képek egymás után, középen, szöveg nélkül (Patrik: „majd ha görgetünk, szépen hullámosan következnek a projektek”);
      // az előző, szövegekkel tagolt változat (row / stagger / align) a git-előzményekben
      // változatosabb ritmus (Patrik: „nyűgözz le, legyen változatosabb”): ábécé, pangram (nagy képek) → БЖЕТ, catalog,
      // bolygók: vízszintes képsor (a lap megáll, a képek jobbról balra úsznak át). (A pangram belemerülése kikerült: Patrik
      // szerint felesleges, a felnagyított kép pixeles)
      full: [
        { src: 'assets/projects/kurwa/abc.webp', aspect: 1400 / 788 },
        { src: 'assets/projects/kurwa/pangram.webp', aspect: 1400 / 788 },
        // kipróbáló mező (Patrik: „tegyünk egy mezőt, ahol ki lehet próbálni”): a betűk egy előre kirajzolt képből jönnek, a
        // betűfájl nem kerül fel (drum.js testerItem, js/kurwatype.js); a mintaszöveg rövid felszólítás (Patrik: ne az „Árvíztűrő…” legyen)
        { tester: { text: { hu: 'Próbáld ki a fontot!', en: 'Try out the font!' } } },
        { strip: [
          { src: 'assets/projects/kurwa/bzet.webp', aspect: 1400 / 788 },
          { src: 'assets/projects/kurwa/catalog.webp', aspect: 1400 / 788 },
          { src: 'assets/projects/kurwa/mercury.webp', video: 'assets/projects/kurwa/planets.mp4', loop: true, aspect: 1400 / 788 },
        ] },
      ],
      // a Kurwa app három képernyője (Patrik Figma Motion animációi, Figma: LxMYU0FhGSzmjmEcDGi6cu, „Frame 57 / 55 / 56 –
      // animáció”): telefon-arányú videók egy sorban, balról jobbra kicsit egymás után indulnak, és a végükön megállnak
      gallery: [
        { src: 'assets/projects/kurwa/app-1.webp', video: 'assets/projects/kurwa/app-1.mp4', aspect: 692 / 1502, round: 90 / 692, delay: 0 },
        { src: 'assets/projects/kurwa/app-2.webp', video: 'assets/projects/kurwa/app-2.mp4', aspect: 694 / 1502, round: 90 / 694, delay: 0.35 },
        { src: 'assets/projects/kurwa/app-3.webp', video: 'assets/projects/kurwa/app-3.mp4', aspect: 694 / 1502, round: 90 / 694, delay: 0.7 },
      ],
    } },
  { id: 'P03', name: 'Oldalra fújva',   cat: 'Print', meta: 'Zöldkönyv', image: 'assets/projects/oldalra-fujva/cover.webp', focus: [0.5, 0.52], color: [0.24, 0.92, 0.5],
    detail: {   // a projekt-aloldal saját szövege (a többi mező a DETAIL_TEST-ből jön)
      label: { hu: 'Zsebkönyv · Illusztráció', en: 'Pocketbook · Illustration' },
      meta: [                                      // a nyitó adatlap sora (az év még hiányzik: Patriktól)
        { k: { hu: 'Kategória', en: 'Category' }, v: { hu: 'Print · Illusztráció', en: 'Print · Illustration' } },
        { k: { hu: 'Formátum', en: 'Format' }, v: { hu: 'Zsebkönyv', en: 'Pocketbook' } },
        { k: { hu: 'Terjedelem', en: 'Scope' }, v: { hu: '24 illusztráció', en: '24 illustrations' } },
      ],
      // ismertető: a bevezető + a jóváhagyott leírás (a program neve nélkül)
      intro: { hu: '24 kannabiszfajta, 24 fantázianév, 24 illusztráció – egy zsebkönyvben, ami egyszerre informatív(!) és szórakoztató.\n\nEgyetemi feladat volt: 24 illusztráció, mind más stílusban. A keretet én adtam hozzá: minden kép egy kannabiszfajta fantázianevéből indul ki. Az eredmény egy könnyen lapozható kiskiadvány, oldalanként egy illusztrációval és a hozzá tartozó leírással.',
               en: "24 cannabis strains, 24 imaginative names, 24 illustrations – in one pocketbook that's informative(!) and fun at the same time.\n\nA university assignment: 24 illustrations, each in a different style. I added the framework: every image grows out of the imaginative name of a cannabis strain. The result is an easy-to-flip booklet with one illustration and its description on every page." },
      text: '',   // a leírás már az ismertetőben van (a képernyőolvasó ne olvassa kétszer)
      // további nagy képek (henger): a borító után, egyenként, a borítóval azonos méretben (Patrik: a „Használat” oldal)
      // (a belemerülés és a fajtanevek szalagja kikerült: Patrik: „feleslegesnek érzem … nagyon lassan gördül, és amúgy is a
      // képek alá van írva”, „pixeles a felnagyított kép”)
      full: ['assets/projects/zsebkonyv/hasznalat.webp'],
      // galéria: kép, vagy { src, video, loop }: ismétlődő animáció (Patrik MP4-jei, 1052 × 1500), ami lejátszódik, amíg a
      // képernyőn van; a galéria nem áll meg miatta. Soronként egy animáció, mindig a középső (Patrik: „soronként 1
      // animacio legyen”, „legyen mindig a középső animált”): gépen soronként 3 kép. Az Amnesia sima kép
      // (Patrik: „az amnesiashoz nem kell gif ott sima kép lesz”).
      // name: a fajta neve, a kép alatt jelenik meg (Patrik táblája szerint)
      gallery: [
        { src: 'assets/projects/zsebkonyv/poszterek-30.webp', name: 'Deathstar' },
        { src: 'assets/projects/zsebkonyv/poszterek-05.webp', video: 'assets/projects/zsebkonyv/poszterek-05.mp4', loop: true, name: 'Lavender' },   // a RAR 39-ese ugyanez a kép
        { src: 'assets/projects/zsebkonyv/poszterek-15.webp', name: 'Blue Dream' },
        { src: 'assets/projects/zsebkonyv/poszterek-16.webp', name: 'Runtz' },
        { src: 'assets/projects/zsebkonyv/poszterek-08.webp', video: 'assets/projects/zsebkonyv/poszterek-08.mp4', loop: true, name: 'Permanent Marker' },
        { src: 'assets/projects/zsebkonyv/poszterek-17.webp', name: 'AK-47' },
        { src: 'assets/projects/zsebkonyv/poszterek-19.webp', name: 'Amnesia' },
        { src: 'assets/projects/zsebkonyv/poszterek-12.webp', video: 'assets/projects/zsebkonyv/poszterek-12.mp4', loop: true, name: 'Alien Rock Candy' },
        { src: 'assets/projects/zsebkonyv/poszterek-32.webp', name: 'Cat Piss' },
        { src: 'assets/projects/zsebkonyv/poszterek-34.webp', name: 'Guava' },
        { src: 'assets/projects/zsebkonyv/poszterek-purple-dragon.webp', video: 'assets/projects/zsebkonyv/poszterek-purple-dragon.mp4', loop: true, name: 'Purple Dragon' },   // Patrik később küldte: az utolsó sorba
        { src: 'assets/projects/zsebkonyv/poszterek-35.webp', name: 'Sour Diesel' },
      ],
    } },
  { id: 'P04', name: 'Digitális pokol', cat: 'Print', meta: '', image: 'assets/projects/digitalis-pokol/cover.webp', focus: [0.58, 0.48],
    img: { black: 0.06, gain: 4.5, frost: 4.6, tint: [0.78, 0.07, 0.09], floor: 0.55 },   // a borító szinte fekete, vékony piros vonalakkal: elmosva halvány lett, középen piros folttal buggosnak hatott (Patrik), ezért az egész pill piros, a vonalak erősebben izzanak
    palette: [[0.86, 0.18, 0.21], [0.68, 0.09, 0.11], [0.5, 0.06, 0.08]] },    // mély vörös, a borító pirosa (Patrik; a képből számolva rózsaszínes lett)
  { id: 'P05', name: 'Techno Sticker Pack', cat: 'Print', meta: '', image: 'assets/projects/techno-sticker-pack/cover.webp', focus: [0.5, 0.5],
    palette: [[1.0, 0.56, 0.3], [0.74, 0.3, 0.74], [0.2, 0.42, 0.74]] },   // kézzel: a matricák vékony színes vonalai a kicsinyített képből kiszámolva elszürkültek (narancs, magenta, kék)
  { id: 'P06', name: 'Painpoint',       cat: 'App',   meta: '' },
  { id: 'P07', name: 'Daily UI Challenge', cat: 'App', meta: '' },     // telefonos felületek (korábban a helyén a Prototype, Font)
  { id: 'P08', name: 'Ringme',          cat: 'Web',   meta: '' },
  { id: 'P09', name: 'CONCEPT',         cat: 'Photo', meta: '' },     // fotósorozat
  { id: 'P10', name: 'CONCEPT II',      cat: 'Photo', meta: '' },     // fotósorozat
  { id: 'P11', name: 'MDI Backrooms',   cat: 'Video', meta: '' },
  { id: 'P12', name: 'Apória',          cat: 'Video', meta: '', image: 'assets/projects/aporia/cover.webp', focus: [0.55, 0.45],
    palette: [[0.84, 0.8, 0.72], [0.62, 0.59, 0.54], [0.46, 0.44, 0.41]] },   // napfényes szürke (a kép fekete-fehér)
];
export const N = PROJECTS.length;
// induláskor ez a pill áll középen (a többi körülötte, a dob végtelen): az Oldalra fújva, mert ennek van már saját tartalma.
// Páros számú pillnél a korábbi „(N − 1) / 2” két pill közé esett volna.
export const START = Math.max(0, PROJECTS.findIndex(p => p.name === 'Oldalra fújva'));

/* ---------- Kapcsolat (a jobb felső névjegy-blob, js/contact.js) ----------
   Patriktól kell még: a Behance-profil címe, az Instagram címe és a kapcsolati e-mail. Ami üres, az nem kattintható. */
export const CONTACT = { behance: '', instagram: '', email: '' };

/* ---------- Zene a lejátszóban (js/audio.js) ----------
   Lejátszási lista, az első az alap (Patrik saját száma; Patrik: „az egyik zeném legyen az alap zene … lehet lecserélem”).
   src: az assets/music-ban; title / artist: a lejátszó felirata; cover: borítókép (ha nincs, a borító helyén forgó hangjegy);
   dur: a hossza (amíg a böngésző be nem töltötte); bpm / offset: a BPM-szinkronhoz, előre becsülve (ugyanazzal a módszerrel,
   mint a feltöltött fájlnál). Nem saját zenét csak engedéllyel / CC BY licenccel. A feltöltött saját fájl a lista végére kerül. */
export const MUSIC = [
  { src: 'assets/music/1151112.mp3', title: '1151112', artist: 'Madarász Patrik', dur: 284.8, bpm: 140, offset: 0 },
];
export const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- Glass beállítások (Figma alapértékek) ---------- */
export const DEFAULTS = { ang: 24, int: 27, refr: 100, depth: 3, thick: 100, glow: false, rim: 0, disp: 100, frost: 0, splay: 100, spin: reduced ? 10 : 40, react: 42, wlight: 57, wpush: 43, wspeed: reduced ? 12 : 40, surge: 50, wshift: 0, bpmSync: true, wstyle: 2, pjMode: 2, pjTextStill: false, pjLight: false, realGlass: true, pjTint: 11, pjLiquid: true, whug: 40, whugw: 50, cmpMode: 0 };   // Patrik beállításai (Másolás)
// pjMode: a projekt-aloldal formája (0 = üvegkártyák, 1 = függőleges pill-test csigavonallal, 2 = henger: a vízszintes pill
// a teljes képernyőre nyúlik, a tartalom vízszintes tengelyű hengeren gördül fel; js/drum.js)
// realGlass: élethű üveg (teszt, Patrik: fekete előtt műanyagnak hatottak a pillek): éles stúdió-tükröződések Fresnel szerint,
// a peremen átjövő fény; kikapcsolva a régi „stúdió-üveg” (lágy softbox a lapon)
// pjTint: a szétnyitott projekt-testben a pill színének erőssége (%; Glass panel „Pill színe”; Patrik: ő akarja állítani)
// cmpMode: a Water összehasonlító képe (előtte / utána; drum.js CMP_HEAD): 0 = üvegcsúszka, 1 = kaparás (Glass panel)
// pjLight: a henger-oldal teljes képernyős pill-testén legyen-e fény (tükröződés, csíkfény); alapból nincs (Patrik tesztje)
// pjLiquid: teszt a henger-oldalon: a széthúzott szöveg szavai mozgás közben cseppszerűen megnyúlnak, széthúzva hullámzanak (Patrik: „liquiditást nem fix”)
// whug: körbeölelés (teszt, Folyékony hullám): a projekt-oldalon a szalagok a pill-test keretét követik, a sarkon befordulnak és
// a felső / alsó él mentén ennyire futnak tovább (0 = ki, a régi szélen futó hullám; 100 = majdnem összeérnek középen);
// whugw: körbeölelve a szalag vastagsága (100 = az első, vastag változat; Patrik: „lehetne vékonyabb”)
// pjTextStill: teszt a pill-oldalon: a cím és a szöveg nem forog, a test közepén áll (a képek körülötte forognak); alapból ki
// az aktuális beállítások (a Glass panel írja, mindenki más olvassa)
export const S = Object.assign({}, DEFAULTS);

/* ---------- Pill méretek ---------- */
export const PW = 3.8, PH = 1.416;  // egy pill szélessége / magassága (Figma: 440 × 164)
export const SP = 1.5;              // a pillek távolsága a toronyban
export const VIEW_N = 7;            // a kamera ennyi pill magasságához igazodik (a pillek mérete ettől nem függ a projektek számától; a többi görgetéssel jön)
export const TOWER_Y = -0.45;       // a torony függőleges eltolása (negatív = lejjebb; alul már nincs felirat)

/* ---------- MP logó útvonalai ---------- */
export const LOGO_PATHS = [
  'M 253.86 0.00 L 58.83 0.00 C 56.47 0.00 53.97 0.83 51.32 2.48 C 48.67 4.13 46.70 6.13 45.40 8.48 L 1.24 84.80 C 0.41 86.33 0.00 87.75 0.00 89.04 C 0.00 91.87 1.65 93.28 4.95 93.28 L 47.34 93.28 C 49.58 93.28 52.03 92.46 54.68 90.81 C 57.33 89.16 59.30 87.16 60.59 84.80 L 99.81 16.96 C 101.23 14.61 103.23 12.61 105.82 10.96 C 108.41 9.31 110.88 8.48 113.24 8.48 C 116.42 8.48 118.01 9.90 118.01 12.72 C 118.01 14.01 117.59 15.42 116.76 16.95 L 77.54 84.79 C 76.72 86.33 76.32 87.74 76.32 89.04 C 76.32 91.87 77.97 93.28 81.27 93.28 L 123.77 93.28 C 126.01 93.28 128.46 92.47 131.12 90.83 C 133.77 89.20 135.75 87.22 137.05 84.88 L 176.16 16.98 C 177.57 14.62 179.57 12.61 182.15 10.96 C 184.74 9.31 187.21 8.48 189.56 8.48 C 192.74 8.48 194.33 9.90 194.33 12.72 C 194.33 14.02 193.91 15.43 193.09 16.96 L 144.86 100.70 C 143.45 103.06 142.74 105.71 142.74 108.65 C 142.74 110.65 143.10 112.30 143.80 113.60 L 167.30 153.35 C 167.89 154.52 168.71 155.11 169.77 155.11 C 171.77 155.11 173.66 153.58 175.42 150.52 L 257.40 8.48 C 258.22 6.95 258.63 5.54 258.63 4.24 C 258.63 1.42 257.04 0.00 253.86 0.00 Z',
  'M 330.16 0.00 L 211.44 0.00 C 209.09 0.00 206.61 0.83 204.02 2.48 C 201.43 4.13 199.43 6.13 198.02 8.48 L 144.84 100.70 C 143.43 103.06 142.72 105.71 142.72 108.65 C 142.72 110.65 143.08 112.30 143.78 113.60 L 167.28 153.35 C 167.87 154.52 168.75 155.11 169.93 155.11 C 171.69 155.11 173.41 153.77 175.08 151.08 L 203.52 101.77 L 252.43 16.96 C 253.84 14.61 255.84 12.61 258.43 10.96 C 261.03 9.31 263.50 8.48 265.86 8.48 C 269.15 8.48 270.80 9.89 270.80 12.71 C 270.80 13.74 270.50 14.85 269.89 16.02 C 269.73 16.33 269.56 16.64 269.36 16.95 L 235.12 76.32 L 234.61 77.19 L 229.49 86.07 C 227.64 89.27 229.95 93.28 233.65 93.28 L 276.28 93.28 C 278.63 93.28 281.11 92.46 283.70 90.81 C 286.29 89.16 288.29 87.16 289.71 84.80 L 333.69 8.48 C 334.64 6.95 335.11 5.54 335.11 4.24 C 335.11 1.42 333.46 0.00 330.16 0.00 Z',
];

/* ---------- Projekt-aloldal (teszt) ----------
   Egyelőre minden pill ezt nyitja meg. gallery: képek útvonalai (pl. 'assets/projects/water/01.jpg');
   üres lista → helyőrző kártyák. */
export const DETAIL_TEST = {
  label: 'Introduction ipsum',
  intro: 'Ez az alufóliából készült víz témájú portfólióm bemutató szövege. / This is the showcase text for my water-themed portfolio made from aluminum foil.',
  text: 'Ez az alufóliából készült víz témájú portfólióm bemutató szövege. / This is the showcase text for my water-themed portfolio made from aluminum foil.',
  gallery: [   // Zsebkönyv illusztrációk (Patrik posztersorozata, a RAR-jában lévő 12 kép; a 39 = a 05)
    'assets/projects/zsebkonyv/poszterek-05.webp',
    'assets/projects/zsebkonyv/poszterek-08.webp',
    'assets/projects/zsebkonyv/poszterek-12.webp',
    'assets/projects/zsebkonyv/poszterek-15.webp',
    'assets/projects/zsebkonyv/poszterek-16.webp',
    'assets/projects/zsebkonyv/poszterek-17.webp',
    'assets/projects/zsebkonyv/poszterek-19.webp',
    'assets/projects/zsebkonyv/poszterek-30.webp',
    'assets/projects/zsebkonyv/poszterek-32.webp',
    'assets/projects/zsebkonyv/poszterek-34.webp',
    'assets/projects/zsebkonyv/poszterek-35.webp',
  ],
};
