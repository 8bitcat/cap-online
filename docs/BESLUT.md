# Beslut – CAP Online

Loggbok över vägval. Nyast överst. Antaganden som Carl eller Haris inte
bekräftat är markerade **(antagande)**.

## 2026-12-26 – kända begränsningar i äldre prov (övningsbanken steg 1)

Haris godkände publicering av delsteg 1 den 26 december. Tretton äldre prov gick inte igenom i samlingskörningen. De gav samma antal ✓/✗
på publicerade 1.4.39 som på den nya koden (`.capai-ut/utred/korning.log`). De flesta stannar tidigt, så resten av
dem säger ingenting om någon av versionerna. De är inte rättade.

| Prov | Stannar vid |
|---|---|
| admin, klient, sms, app-lank | knappen i det gamla inloggningsformuläret för admin hittas inte |
| app | länken till inloggningen på startsidan hittas inte |
| stig | knappen till prototypen Stigen hittas inte |
| haris-1213 | ingen bokningsbar tid visas i testveckan |
| loop | ett element som provet vill trycka på finns inte |
| pott | formuläret för potten visas inte |
| paket, swish | priser, Swish-rutan och pakettexten som provet väntar sig visas inte |
| kategorier | förvalet i ett nytt block är ett annat än provet väntar sig, sedan går en ruta inte att klicka |
| android | testnycklarna för Googles notiser nekas. Android uppdateras inte längre |

Det trettonde, gammal-webb, går igenom (6 ✓) på båda versionerna när den gamla appen startas bredvid (`.capai-ut/utred/g-ny`, `g-pub`).

## 2026-12-24 – köpen i träningsblocken (köpkollen)

- Priset hämtas igen tills App Store svarar. Så länge står det «Hämtar priset…» i stället för ett pris ur koden.
- Ett betalt köp som inte nådde servern skickas in av sig självt vid nästa start. Vid nätfel står det att internet ska kontrolleras.
- 1.4.38 släpptes av misstag utan rättningen (webben är densamma som 1.4.37). Rättningen är ute i 1.4.39.

## 2026-12-19 – datan flyttad från KV till D1

- **Varför** (Carl 19 dec: «kan vi göra flytten till d1?»): Cloudflare mejlade att kontot använt 50 % av KV:s gratistak.
  Taket för list-anrop är 1 000 om dygnet för hela kontot. cap-api stod för 780 av 900 den 17 dec, eftersom nästan varje
  skärm hämtar alla `vecka:`/`plan:` med list plus en läsning per nyckel. Når taket slutar CAP (och kontots andra appar)
  att fungera till 01.00. D1 är också gratis: 5 miljoner lästa och 100 000 skrivna rader om dygnet.
- **Vad:** `server/cap-api/src/d1kv.js` ger D1 samma gränssnitt som KV (get/put/delete/list), så resten av koden är
  orörd. Tabellen `kv(k, v, e)` i databasen `cap-db`. `hamtaAlla`/`hamtaAllaMedId` är nu en fråga i stället för list +
  en get per nyckel.
- **D1:s tak på 50 frågor per anrop:** get i samma varv blir en fråga, allt som läses cachas under anropet, och alla
  skrivningar i ett anrop går in som en transaktion när svaret är klart (index.js väntar in `klar()`; misslyckas den
  svarar API:t 503 i stället för ett ok som inte sparades). Påminnelserna laddar `pam:` och `klient:` i två frågor.
- **Tillbaka:** varje skrivning speglas till KV-namnrymden (bindningen `KV`). `LAGRING = "kv"` under [vars] går tillbaka
  utan att något saknas. `KV_SPEGEL = "0"` stänger av spegeln när D1 gått en tid utan problem.
- **Driftsättning:** nyckeln i `.secrets/cloudflare-workers.txt` saknar D1-behörighet, så `api-deploy.sh` driftsätter
  med wranglers inloggning när nyckeln nekas. Flytten gjordes med `tools/d1-flytt.mjs` (ögonblicksbild, skriv,
  skillnad efter driftsättningen, jämför). Test: `node --no-warnings tools/d1kv-test.mjs` (35 kontroller) och
  Playwright-testerna mot `wrangler dev --local` gav samma resultat med D1 som med KV.

## 2026-12-11 – radera en inspelning direkt efteråt

- **Varför** (Haris i WhatsApp 11 dec: "Vill kunna radera inspelningar direkt efteråt om jag inte är nöjd eller om jag
  råkar spela in något"). Det gick bara att ta bort filmer i Filmbanken, och då låg raden kvar i passet.
- **Vad:** «Ta bort» bredvid Spela, både i «Känslan från passet» och på momenten i Kör-läget. Ett tryck ger «Tryck igen»
  (röd), ett andra inom fyra sekunder raderar, samma mönster som «Ta bort passet». Ingen confirm()-ruta.
- **Servern:** `DELETE /admin/plan/<id>/media/<mid>` tar bort raden ur passet och klientens filmlista (`med:<uid>`) och
  filen ur R2. En PUT av passet räcker inte, eftersom skyddet från 9 dec (`behallMedia`) lägger tillbaka det som
  saknas. Filmbankens Ta bort tar nu också bort raden ur passet.
- **Filen ligger kvar** om en film i Träna själv eller en övning i övningsbanken använder den (samma `/media/<key>`).
- **Test:** `tools/passfilm-test.js`.

## 2026-12-09 – övningsbanken från datorn

- **Varför** (Carl till Haris 8 dec: "övningsbanken in i appen och att du kan arbeta med den via datorn och lägga till
  filmer och allting som hör till en övning", Carl 9 dec: "bra arbeta med den"). Att ändra övningar fanns sedan 25 nov,
  men på datorn tog filmen hela skärmen och fälten låg långt nedanför.
- **Vad:** på bred skärm står filmen till vänster och ligger kvar medan Haris skrollar i fälten till höger. Listan har
  sök och filtret "Saknar film". Filmen kan också vara en av Haris inspelningar från passen, och en film från datorn kan
  dras till filmrutan. Menyn visar Övningar i stället för Klienter. **Test:** `tools/ovbank-dator-test.js`.
- **(antagande)** När en inspelning från ett pass blir övningens film visas en varning om vilket barn som syns, eftersom
  andra familjer ser filmen om övningen ligger i stigen eller biblioteket. Haris frågar föräldern; appen stoppar inget.

## 2026-12-09 – pass-saldo: Haris fyller på, ett pass dras när passet körts

- **Varför** (Haris: "jag bara fyller på med pass och för varje gång en träning har tagit plats går ett pass bort…
  resten med summa osv kan tas bort"). Paket, pott, Swish och priser var för krångligt för hur han faktiskt jobbar.
- **Vad:** varje familj har ett saldo. Haris fyller på under klientens sida, "Pass kvar": +10, +20, +1, −1 eller
  "Ändra saldot till". Föräldern får en notis när pass fylls på. Ett pass dras när passets sluttid har passerat.
  Blev passet inte av trycker Haris "Blev inte av" under Idag eller på klientens sida, och passet räknas inte.
  Föräldern ser saldot på startsidan, spelarkortet, bokningssidan och Mina pass (bokade + historik).
- **Sen avbokning** (mindre än 24 timmar före, regeln från 24 nov): tiden blir ledig, men ett pass dras ändå, som en
  rad "Sen avbokning …" i saldot. Ångrar man inom 15 minuter efter bokningen dras inget.
- **Startvärde:** det som var kvar i paketen den 9 dec 00:00. Ett tidigare köpt paket blir alltså saldo.
- **(antagande)** Dragningen sker automatiskt när passet körts, inte när Haris trycker något. Det är det Haris
  beskrev, och "Blev inte av" täcker undantagen.
- **(antagande)** Föräldern kan boka även vid 0. Saldot blir då negativt och visas som "N pass att fylla på", så
  Haris ser vad familjen är skyldig. Att stoppa bokningen vid 0 är en rad om Haris hellre vill det.
- **(antagande)** Swish, priser, paket och potten döljs för föräldrar och i Haris klientsida (`SALDO_LAGE` i servern).
  Koden ligger kvar och slås på igen med flaggan. Statistiken visar "pass påfyllda" i stället för intäkter.
- **Test:** `tools/saldo-test.js` (ersätter `passkvar-test.js`). `paket-`, `swish-`, `pott-` och `block-test` testar
  den gamla betalmodellen och går inte igenom med saldot påslaget.

## 2026-12-09 – filmerna i mappar: "datum – tema"

- **Varför** (Haris ville ha filmerna som "dagens datum - tema"). Klientens sida och Filmbanken visar nu en mapp per
  pass, till exempel "tis 8 dec – Dagens moment. Avslut", med filmerna grupperade per moment och numrerade.
  Temat är passets namn, eller det moment som filmats mest om passet heter något allmänt ("Pass 8 dec").
  Filmbanken har kvar listan bakom knappen "Alla filmer". **Test:** `tools/filmupp-test.js`.

## 2026-12-09 – passet tappar aldrig sina inspelningar

- **Problem:** Hektors pass stod utan filmer fast de låg uppladdade. Ett pass sparat från en gammal kopia i appen
  skrev över inspelningarna, och ett block fick bara ha 12 filmer.
- **Vad:** servern slår ihop inspelningarna i stället för att skriva över dem, fyller på passet ur klientens filmlista
  när det läses, och tar 80 filmer per block och 20 per pass. Commit `a7c64fe`.

## 2026-12-08 – statistik för Haris

- **Varför** (Carl: "en statistiksida för haris.. bara på hans del där han kan se dagar veckor måander, nya kunder
  bokade pass osv").
- **Vad:** Admin → Statistik (fliken överst och ett kort under Mer). Dag, vecka eller månad, bläddra bakåt och
  framåt (framåt = bokade pass). Fyra rutor jämförda med perioden före: pass, nya kunder, intäkter och hur stor del av
  de öppna tiderna som är bokade. Staplar med pass per period (tryck för att välja), en sammanfattning (betalsätt,
  vilka de nya kunderna är, avbokningar, körda pass som inte är markerade som betalda) och en tabell.
- **Intäkter** **(antagande)**: Swish-pass räknas på passdagen, paket köpta i appen på köpdagen och Haris insättningar i
  potten på insättningsdagen. Pass ur paket och pott räknas inte igen, och paket betalda utanför appen saknar belopp.
- **Server:** `GET /admin/statistik` ger råa händelser med datum; appen räknar ihop. **Test:** `tools/statistik-test.js`.

## 2026-12-08 – filmer som ligger kvar i appen: Ladda upp direkt i passet

- Filmerna som Haris filmade innan R2 var på stod som "på den här telefonen" och Spela gav "Hittar inte inspelningen".
  Nu står det "väntar på uppladdning" med en knapp **Ladda upp** per film i passet. "Ladda upp väntande" på klientens
  sida skriver nu också in adressen i passet (servern), förut fick bara klientens filmlista den. **Test:** `tools/filmupp-test.js`.

## 2026-12-08 – filmlagringen (R2) påslagen, spärr vid 9 GB

- **Varför** (Haris: "går inte att spela upp videon i efterhand"). R2 hade aldrig slagits på, så inga filmer laddades
  upp; de låg kvar i appen på Haris telefon. Carl slog på R2 och gav token Workers R2 Storage: Edit. Bucket `cap-media`.
- **Spärr** (Carl: "kan vi lägga in en spärr så vid 9gb"): uppladdningar stoppas vid 9 GB i stället för 9,5 GB,
  så det finns 1 GB marginal till gratisgränsen 10 GB även om summan i KV är upp till 10 minuter gammal.

## 2026-12-08 – pass kvar hos Haris på startsidan, "egna träningar"

- **Varför** (Haris: en klient kunde inte se i appen hur många pass han hade kvar, och Haris hittade det inte heller.
  De läste "0 pass loggade" på spelarkortet, som räknar egna träningar). Antalet stod bara under Med Haris och Mina pass.
- **Vad:** en ruta på startsidan och spelarkortet, "N pass kvar hos Haris" (paket + pott), eller "Inga pass kvar hos
  Haris" i gult när det är slut. Rutan leder till Mina pass och står "Köp nya" bara om Haris har paket att köpa i appen.
  Familjer utan paket eller pott ser ingen ruta. "pass loggade" heter nu "egna träningar" och
  "planerade pass" heter "egna planer" (Carl: "ja döp om den"), eftersom båda bara räknar egen träning.
- **Test:** `tools/passkvar-test.js` (nu `saldo-test.js`).

## 2026-12-07 – klockan: olästa notiser, listan, siffran på appikonen

- **Varför** (Haris: "en röd prick när jag har skickat meddelande … när man läst infon så går pricken bort". Carl: "klockan ska visa ett nummer med alla notiser, en röd badge på appen om man har olästa notiser … trycker man på notisen … ska man hamna direkt där").
- **Klockan:** visar en röd siffra med familjens olästa notiser (`js/notismeny.js`). Ett tryck öppnar en lista med de 20 senaste. Varje notis leder till sin sida:
  - Meddelanden från Haris leder till `#/notis/<id>`, med hela texten.
  - Nya tider leder till `#/boka/<vecka>`.
  - Påminnelser leder till bokningssidan för veckan.
  - Pass och betalning leder till Mina pass.
- **Telefonens notis** leder till samma sida, i iPhone-appen och på webben.
- **Läst:** familjen har en tidpunkt `notisSett` på huvudklienten, och allt efter den är oläst. Tidpunkten flyttas fram när föräldern öppnar listan, sidan Notiser eller en notis, eller trycker på en notis i telefonen (`POST /mina/notiser/sett`). Familjer som aldrig öppnat räknar från 2026-12-07, så att gamla notiser inte blir olästa.
- **Siffran på appikonen:** cap-api skickar familjens antal olästa med varje push (`antal: {klientId: n}`), och cap-push lägger den i `aps.badge`. När föräldern läst går en tyst push med `badge: 0` (`/badge`). Det kräver inget nytt App Store-bygge. I en installerad webbapp sätter sidan och service workern siffran med `navigator.setAppBadge`, där webbläsaren stöder det.
- **Alla notiser räknas:** nya tider och påminnelserna sparas nu också i listan. Nya tider ligger i KV `meddelanden` tillsammans med Haris meddelanden. Påminnelserna sparas på klienten.
- **Läst gäller allt på en gång, inte en notis i taget** **(antagande)**. Det är enklare, och det är så de flesta appar gör med en klocka.

## 2026-12-01 – webbappen på app.completeathletic.se (Android)

- **Varför** (Carl: "här ska vi lägga webappen så androidanvändare kan ha den"): CAP finns inte i Google Play, så Android-föräldrar installerar webbappen från Chrome. Den ska ligga på CAP:s egen adress, inte på 8bitcat.github.io.
- **Var:** Serverdrift (LiteSpeed), FTP-kontot landar i subdomänens webbmapp. Inloggningen ligger i `.secrets/cap-serverdrift.txt`.
- **Hur:** `tools/deploy-webbhotell.py` laddar upp samma bygge som GitHub Pages via FTPS. Den laddar bara upp ändrade filer och lägger sidan och service workern sist. Den skriver också `.htaccess`, som tvingar https och sätter no-cache på sidan.
- **Vid varje släpp:** `release.py` kör den direkt efter GitHub Pages, så båda adresserna har samma version.
- **Länkarna:** `APP_BASE` i cap-api pekar på app.completeathletic.se. Inloggningslänkar som öppnas utanför iPhone, «Fortsätt i webbläsaren» och `/app` på Android hamnar där.
- **iPhone-appen** laddar fortfarande 8bitcat.github.io/cap-online. Byter vi adress där loggas alla iPhone-användare ut, så den ligger kvar **(antagande)**.
- **Samma app på två adresser:** inloggning, installation och webbnotiser följer adressen. Den som installerat från github.io måste installera från den nya adressen och slå på notiserna igen.

## 2026-11-24 – påminnelser 24 h + dags att åka, sen avbokning, syskon, zoom, Haris ser bokningar direkt

- **Påminnelser** (Carl: "en notis kommer 24h innan, och att man får en notis när det är dags att åka"):
  - **Tider:** 24 timmar före och passets start minus familjens restid. Restiden är 45 min från början och väljs under Inställningar (`installningar.restid`).
  - **Kalendern i appen (1.4):** två larm (`larm: [1440, restid]`), och platsen får koordinater via CLGeocoder.
  - **Kalenderfilen:** två VALARM.
  - **Notiserna:** samma tider. De skickas inte när larmen ligger i kalendern (`installningar.kalender`, som sätts av appen när tillägget svarar `larm: true`).
- **Sen avbokning** (Carl: "man får inte pengarna tillbaka om man avbokar om det är mindre än 24 timmar kvar, men passet kan fortfarande bli öppet"):
  - Tiden blir ledig, men passet räknas. Paketet tappar passet (`tidigare` + 1) och potten dras.
  - Swish betalas inte tillbaka. Är passet obetalt hamnar det i `klient.senAvbokat`.
  - **(antagande)** Den som ångrar en bokning inom 15 minuter går fri. Haris egna avbokningar ger fortfarande alltid pengarna tillbaka.
- **Syskon:** föräldern lägger till ett syskon själv under Inställningar → Barn på kontot (`POST /mina/syskon`). Haris får en notis. Haris rapporterade att en förälder inte kunde koppla ett syskon.
- **Zoom:** rutorna är minst 16 px på pekskärm, och sidan har `maximum-scale=1`. iPhone zoomade in i rutor på 14 px och fastnade.
- **Haris ser nya bokningar direkt:** Idag, Tider och Klienter hämtar på nytt när en notis kommer, när appen kommer tillbaka och var 20:e sekund. Sidan ritas bara om vid en ändring och när Haris inte rört skärmen på 10 s (`js/lugnt.js`), så att inget han fyller i försvinner.

## 2026-11-24 – 1.4: passen med film (Idag, filmbank, kommentarer, komprimering)

Carl: Haris ska planera pass utifrån bokningen, filma moment så att appen vet
barn och dag, mäta tid (konbana) och jämföra med första passet, dela med
föräldern med kommentarer, spela in en «känsla» och få material till
marknadsföringen.

- **Admin → Idag** är Haris startsida: bokningarna från i förrgår till om en
  vecka. Varje bokat barn får ett eget pass med `plan.bokning {v, slot}`
  («Planera» eller «Kör direkt» med standardpasset). Syskon på samma tid får
  ett pass var.
- **Komprimering i appen (1.4):** tillägget `CapFilm` i `CapKalender.swift`
  filmar eller tar en film ur biblioteket, gör om den till 720p H.264
  1,8 Mbit/s + AAC 96 kbit/s (~14 MB/min mot ~50 MB/min) och laddar upp den i
  delar själv. Webben laddas från GitHub Pages och kan inte läsa appens filer.
  Äldre appar och webben laddar upp okomprimerat.
- **Tak i R2:** gratis upp till 10 GB. `/admin/upload/start` nekar (507) om
  summan + filen går över 9,5 GB (9 GB sedan 2026-12-08). Summan räknas genom att lista bucketen,
  med cache i KV `r2:anvant` i 10 minuter.
- **Filmbanken** (Admin → Filmbank): alla filmer och allt ljud från passen,
  med mätaren, ⭐ för marknadsföring (`media.marknad`), nedladdning,
  jämförelse och borttagning. **Samtycke** till marknadsföring sköter Haris
  själv med föräldrarna (Carl 2026-11-24), så det finns ingen ruta i appen.
- **Tiden ovanpå filmen** och **första mot senaste** bredvid varandra
  (`js/passfilm.js`). Filmen kopplas till bedömningen genom
  planId + blockId.
- **Kommentarer per moment** (`plan.svar`, Carl valde «per moment»).
  Föräldern skriver via `/mina/plan/<id>/svar` och Haris via
  `/admin/plan/<id>/svar`. Båda får en notis. Svaren skrivs aldrig över när
  passet sparas.
- **Känslan från passet:** ljud på hela passet (`plan.media`), överst hos
  föräldern.
- En film från ett pass ger ingen egen notis längre. Föräldern får en notis
  när passet delas.

## 2026-11-16 – v1.1.0: ny första sida med inloggning, lösenord, Haris loggar in med e-post

- **Inloggning krävs.** Carl: "för att komma in krävs ett login, det ska vara en snygg login-skärm". Första sidan
  "Vem är du?" och "Prova utan konto" är borta. En inloggningssida för alla: Mobilnummer + Lösenord.
- **Mobilnumret är användarnamnet, koden ur sms:et är första lösenordet.** Carl: "Haris skapar användaren när han
  gör sitt sms, och den koden man får är ens login. Det första som ska hända när man loggar in via koden är att man
  sätter ett lösenord." Koden är nu sex siffror (lättare att skriva på telefonen). Efter inloggning med koden
  kommer "Välj ditt lösenord" (minst sex tecken), och inget annat går innan det är gjort. När lösenordet är valt
  slutar koden och länken gälla.
- **Ett sms i stället för två:** länken till appen, mobilnumret och koden. Länken /k/KOD fungerar fortfarande.
- **Haris loggar in med sin e-post** och adminlösenordet och får adminvyn. Adresserna står i Admin → Mer → "Inloggning
  för Haris" (config:admins). Haris.skenderovic@outlook.com är inlagd **(antagande: den adress Carl gav som Haris
  Apple-ID)**. Alla som loggar in med mobilnummer är föräldrar. ⇄ syns bara på en telefon som är inloggad både som
  Haris och som förälder.
- **Glömt lösenordet:** föräldern ber om en ny kod, Haris får en notis och ser "Föräldern har glömt lösenordet" på
  klientsidan med en ny kod att skicka. Gamla egna koder (4–6 siffror) fungerar som lösenord tills man byter.
- Test: `tools/login-test.js` (hela flödet med Jennifer och Elijah), och pott-, paket-, swish- och övningstesterna
  är anpassade.

## 2026-11-13 – v1.0.0: pott med pengar, notiser till rätt telefon, redo för App Store

- **Pott (eget avtal).** Carl: "lägga in en pott. Först lägger man en pott med pengar, sen ska det dras av ifrån
  den varje gång ett pass körs. Det ska finnas historik hos klienten och Haris." Haris sätter in och drar av belopp
  på klientsidan (panelen Pott). En bokning kan betalas ur potten (`bokad.pott`, priset låst vid bokningen).
  Beloppet dras när passet har körts (sluttiden passerad, svensk tid) och är reserverat dessförinnan. Det dras inte
  vid bokningen.
- **Pass kvar = det lediga beloppet delat med barnets pris just nu.** Carl: "om ett pass är 500 kr och man satt in
  20 000 kr … när vi är på 15 500 kr och ändrar priset uppåt ska det visas att det blir färre pass kvar." Redan
  bokade pass behåller sitt pris **(antagande)**. Testat exakt så i `tools/pott-test.js`: 9 × 500 ger 15 500 kr,
  och 600 kr ger 25 pass.
- **Ordning vid bokning:** paketet först, sedan potten, sist Swish. Föräldern väljer själv när fler än ett sätt
  finns. Potten får inte gå under ett pass vid bokning. Haris kan ändå dra av så att den går under noll
  **(antagande)**.
- **En insättning tar över kommande obetalda bokningar**, samma regel som paketen **(antagande)**. Ett nytt paket tar
  inte över bokningar som redan betalas ur potten.
- **Historik med saldo efter varje rad.** Ett pass räknas som draget när det har körts, eller när Haris lagt in ett
  redan kört pass i efterhand, beroende på vad som kom sist. Felskrivna rader kan tas bort (✕).
- **Notiser till rätt telefon.** Carl: "vi har olika login på telefonerna" + "skicka notiser när Haris gör olika
  saker". Telefonen kopplas till kontot som är inloggat (cap-api `/mina/push` → cap-push med `kid`) och till Haris
  om adminvyn är inloggad (`admin`). Appen frågar om lov en gång efter inloggningen. Ett byte av konto kopplar om
  telefonen, och en utloggning kopplar loss den. Det går notiser när Haris öppnar en vecka (till alla föräldrar,
  inte Haris), bokar eller avbokar åt barnet, lägger in pass, paket eller pengar, ändrar priset, tar emot en
  betalning eller lägger upp en bedömning, film eller ett delat pass. Haris får en notis när en förälder bokar,
  avbokar, swishar, köper paket eller raderar sitt konto. Varje typ kan stängas av under Admin → Mer → Notiser.
  Notiserna sparas också på kontot och syns under 🔔, även när push är av.
- **Skicka notis om lediga tider igen:** en knapp på en öppen vecka under Tider (förut gick notisen bara ut en gång).
  En stängd vecka utan tider tas bort helt och räknas som ny.
- **App Store-förberedelser:** "Radera mitt konto" under Mer (riktlinje 5.1.1(v)), integritet.html och support.html,
  appen bara för iPhone (inga iPad-bilder), Codemagic-flödet `ios-appstore`, texterna i `docs/APPSTORE.md` och
  skärmbilder i 6,9 tum med påhittad demodata (`tools/skarmbilder.js` → `docs/appstore/`, utanför git).
  Testknapparna på notissidan visas bara för Haris. Kontaktmejl och organisationsnummer saknas än: sidorna säger
  "hör av er till Haris direkt" tills Carl ger dem.
- **Rättat på vägen:** klientsidans och bokningssidans bakgrundshämtningar kunde skriva över en ändring som nyss
  gjorts. Nu kastas svaret om något ändrades under tiden. Notispanelen under Mer ritar bara om sig själv, så att
  prisrutan inte töms medan Haris skriver.

## 2026-10-28 – pass på barnet: utanför appen, eget pris, val vid bokning, historik

- **⇄ syns alltid** (Haris var bara inloggad som Haris i Chrome och hittade
  ingen växling i appen). Utan Haris inloggning leder den till lösenordet.
- **Ny kund: bara mobilnumret** är obligatoriskt, resten under "Mer om spelaren
  och föräldern (valfritt)".
- **Pass betalda utanför appen** (Carl: "två rutor hur många från början och hur
  många som är använda"): ett paket per barn märkt `utanfor` med `antal` och
  `tidigare`; saldot = antal − tidigare − bokningar. PUT …/utanfor.
- **Eget pris per barn** ("olika barn ska kunna ha deals"): `klient.pris`, tomt =
  standardpriset. Gäller styckbokningar och Swish-knappen för det barnet.
- **Val vid bokning** ("använd dina köpta pass eller swisha för nytt"): har barnet
  pass kvar visar rutan för platsen Använd ett av dina pass och Swisha … i stället.
  `/boka/bekrafta {betalning: 'paket'|'swish'}`; äldre appar utan val dras från paketet.
- **Historik** ("en logg på alla pass … med datum"): `klient.passLogg` med inlagda
  och borttagna pass, köp, bokningar, avbokningar, flyttar och prisändringar
  (antal = +/− på saldot, 0 för en styckbokning). Föräldern ser den under
  Med Haris → Mina pass och under Mer; Haris under Pass och pris på barnet.

## 2026-10-28 – priser och paket

- **Priserna** (Carl): 850 kr per pass, 10 pass 6 900 kr (690 kr/pass), 20 pass
  12 900 kr (645 kr/pass). Carl skrev "129000" och rättade till 12 900. Satta
  live i `config:betalning` (`paket: [{id, namn, antal, pris}]`), syns för
  Haris under Admin → Mer → Priser och Swish där han kan ändra dem.
- **Ingen öppen vecka utan pris** (Carl: "man ska inte kunna öppna en vecka om
  inte pris är satt"). Servern svarar 409, och rutan för en stängd vecka i Tider
  har fältet Pris per pass och knappen Spara priset och öppna veckan.
- **Paket på barnet** (Carl 2026-10-27: "en person köper ett paket, alltså 10
  pass, så man kan lägga det på barnet"). Paketet ligger på klienten
  (`klient.paket`), en bokning som dras från det har `bokad.paket`, och använda
  pass räknas ur bokningarna. Föräldern köper under Med Haris (två tryck) och
  får en Swish-knapp med "CAP Ida Berg paket 10 pass"; Haris lägger på paket på
  klientens sida (mall eller eget pris, "Redan betalt") och bockar av betalningen
  där. "Dra från paketet" och "Betala styckvis i stället" flyttar en tid.
- **Reglerna från provet** (artefakten CbBWc8ss9oc48nVZjWXoSp) gäller, alla
  på, **(antagande)** eftersom Carl gav priserna utan att välja: föräldern kan
  köpa själv; passen går att boka innan paketet är betalt (som enstaka pass);
  kommande obetalda bokningar flyttas in i ett nytt paket; en avbokning ger
  tillbaka passet. Ett obetalt köp i taget, och ett köp kan ångras tills det är
  swishat. Ingen giltighetstid.

## 2026-10-28 – notis till föräldrarna när en vecka öppnas

- **Notisen** (Carl: "en notis i appen som går ut när man öppnar veckan för
  bokning, så det går ut till alla föräldrar"). När Haris trycker Öppna veckan
  för bokning skickar API:t en pushnotis via cap-push: "Nya tider hos Haris –
  12 lediga tider vecka 45 (2 nov – 8 nov). Tryck här för att boka." Ett tryck
  öppnar appen på den veckans bokning (`hash` i notisen, `pushLyssna()` i appen).
- **En gång per vecka** (`vecka.notis`). Stängs och öppnas veckan igen går ingen
  ny notis, så ett misstag skickar inte två. Rutan "Skicka en notis till alla
  föräldrar med appen" är ikryssad och kan kryssas ur, t.ex. när Haris öppnar
  flera veckor på en gång. Ingen notis för veckor som har varit eller när inga
  lediga tider finns kvar.
- **Når bara telefoner med notiser på.** Föräldern slår på dem på bokningssidan
  (ny ruta "Få en notis när Haris öppnar nya tider", bara i appen) eller under
  🔔. Notiser kräver iOS-appen; webben får inga.

## 2026-10-28 – ⇄ förälder/Haris, inga prototyper, övningsbanken i admin

- **⇄ uppe vid klockan** (Carl: "en pil som betyder växla … menyn där nere ska
  ändras till Haris meny"). Knappen syns för den som är inloggad som Haris på
  telefonen, och alltid i admin. Den byter till Haris vy (adminmenyn längst ner)
  eller tillbaka till föräldravyn, och varje sida minns var man var. En förälder
  utan admin ser ingen växling. Första gången: Mer → Admin (för Haris).
- **Prototyperna är borta** (Carl: "det som är nu är så det ska vara, det sätter
  vi nu som föräldravyn"). Valet av spår, PROTOTYP-märket och "byt prototyp" är
  borttagna; gamla `#/prototyper` går till Mer. De gamla startsidorna är
  raderade, sidorna som appen fortfarande länkar till (bibliotek, guide,
  spelarkort) är kvar.
- **Övningsbanken i admin** (Carl: "så att Haris kan se den i appen och planera
  upp ett pass"). Ny flik Övningar: samma 59 övningar som Excel-filen
  (`python tools/ovningsbank.py --json` → `data/ovningsbank.json`), sök,
  filter (fas, typ, nivå, med film) och filmklippet ur Haris film. Haris väljer
  övningar → Planera pass åt en klient → passet får samtal före, övningarna och
  samtal efter. Från ett pass: "+ Ur övningsbanken" lägger till i det passet.
  Blocket minns övningen (`ovningId`) och kör-läget visar filmklippet.
  **(antagande)** Tidtagningar blir tidtagningsblock och konbanan
  bedömningsblock. Egna övningar i appen finns inte än, de läggs i Excel-filen.
- **Bakgrundshämtningar ritar bara om sidan man är kvar på** (`kvar()` i
  app.js). Annars kunde ett svar som kom efter ⇄ tömma förälderns formulär.

## 2026-10-28 – appen heter CAP

- **Bara "CAP"** (Haris via Carl: "det ska bara stå CAP i stället för CAP
  Online"). Bytt i allt föräldrar och Haris ser: titel, hemskärmsnamn
  (manifest, apple-mobile-web-app-title, iOS CFBundleDisplayName och
  Capacitor appName), texter i appen, sms:en, inloggningssidan bakom länken
  och notisernas rubrik.
- **Kvar som förut**: adresser och tekniska namn (8bitcat.github.io/cap-online,
  bundle-id se.completeathletic.caponline, länkschemat caponline://,
  lagringsnycklarna caponline.v3). Carl bytte namnet i App Store Connect till
  "CAP" samma dag (App Information → Name, svenska).
- **Hemskärmsnamnet i iPhone-appen** byts först med nästa bygge i Codemagic
  (bygge 3). Webben och texterna i appen byts direkt.

## 2026-10-27 – betala med Swish (förifylld länk)

- **Swish Företag med förifylld länk** (Carl: "här är hans swish går det att
  göra en länk så att allt är förifyllt? priset för passet och numret").
  Haris har Swish Företag 123 285 27 62. Det finns inget API för Swish
  Företag, så appen kan inte se vem som betalat. Swish Handel (automatisk
  bekräftelse) kostar bankavgifter och certifikat och väntar tills Haris vill.
- **Länkformatet är Swish eget** (developer.swish.nu → Guides → Generate QR
  codes): `https://app.swish.nu/1/p/sw/?sw=<nr>&amt=<belopp>&msg=<text>`.
  Beloppet har decimalpunkt, meddelandet är URL-kodat med %20 och får bara
  innehålla a–ö, A–Ö, 0–9, mellanslag och `!?(),.-:;` (högst 50 tecken).
  Ingen `cur`, inget `edit`, så belopp och meddelande är låsta. app.swish.nu
  är en universell länk som öppnar Swish-appen direkt. `js/swish.js`.
- **Meddelandet är bokningen**: "CAP Alva Lind 2 nov kl 16.00". Haris ser
  det i sin Swish och vet vilket pass betalningen gäller.
- **Nummer och pris i Admin → Mer → Betalning med Swish** (KV
  `config:betalning`). Swish-knappen visas för föräldrarna först när båda
  finns. Priset låses på bokningen när den görs. **Priset är inte satt**:
  Carl eller Haris skriver det i admin.
- **Föräldern**: priset står på bokningssidan och när platsen hålls. Efter
  bokningen kommer panelen "Tiden är bokad" med **Betala 300 kr med Swish**,
  och samma knapp finns under Mina bokningar. "Jag har swishat" sätter
  `swishad` så att Haris vet att han ska titta.
- **Haris** bockar av med **Markera betald** under Tider eller på klientens
  sida (`betald`), och kan ångra. Föräldern ser då Betald ✓ i stället för
  knappen. Obetalda tidigare pass listas på klientens sida.
- Test: `tools/swish-test.js` mot wrangler dev (24 kontroller).
- **Inte provat på en riktig telefon** att Swish öppnas med beloppet ifyllt.
  Formatet är Swish dokumenterade, och "Prova länken på mobilen" i admin
  gör det enkelt att kolla.

## 2026-10-26 – Övningsbanken (Excel till Haris)

- **En Excel-fil med alla övningar i appen** (Carl: "skapa en excelfil som vi
  kallar övningsbanken … haris ska få filen så han kan fylla på … kolumner så
  vi kan tagga alla videos … planera pass … så läser vi in den sen").
  `docs/Övningsbanken.xlsx` byggs av `tools/ovningsbank.py` ur content.json,
  taggar.json och passmallen i admin. Kolumnnycklarna i `KOLUMNER` är kontraktet
  för den kommande importen: matcha på ID, rader utan ID är nya övningar.
- **Rullistor i stället för fritext** för Typ, Fas, Område, Nivå, Yta, Film och
  Finns film; kryss (x) för utrustning och sällskap; Färdighet, Erfarenhet,
  Position och Plats får flera värden med kommatecken (rullista utan spärr).
  Listorna ligger på fliken Taggar så Haris kan utöka dem.
- **Nivå 1–5 = klientregistrets nivåer** (Bollkompis … Matchvinnare), lägsta
  nivå övningen passar. Befintliga raders färdighet, nivå, sällskap och yta är
  **(antagande)** – Carls/Claudes tolkning av filmerna, Haris granskar.
- Fliken Planera pass räknar ihop tiden mot ett riktmärke (55 min) med
  INDEX/MATCH mot Övningar; formlerna räknas av Excel vid öppning (ingen
  LibreOffice lokalt för förräkning).

## 2026-10-27 – kortare start, resten på spelarkortet

- **Efter inloggningen bara barnets förnamn, efternamn och födelseår** (Carl:
  "sen kan man gå vidare. vill man fylla i mer får man gå till
  spelarkortet"). Knappen heter "Kom igång" och leder till startsidan.
  Position, fot, erfarenhet, drömspelare, svårigheter, mål och frekvens fylls
  i under Spelarkortet → "Fyll i mer" (två steg). Tills dess används
  standardvärden (position "Vet inte än", erfarenhet "Spelat 1–2 år", två
  pass i veckan) och startsidan visar "Fyll i mer om X på spelarkortet".
  `profile.mer` håller reda på om det är gjort.

## 2026-10-26 – två sms: hämta appen, logga in i appen

- **Ingen 46elks** (Carl: "jag vill inte använda 46elks"). Sms:en skickas
  från Haris telefon via "Skicka från min telefon" (Meddelanden öppnas
  ifyllt). Det kostar inget och kräver inget konto. Serverns sms-kod finns
  kvar men är avstängd. Gratisvägen för automatiska sms är en Android-telefon
  med SMS Gateway for Android (avsändaren blir då telefonens nummer); den är
  inte byggd, Carl får välja.
- **Två sms** (Carl: "ingen förälder kommer ha appen, så vi behöver skapa
  ett sms för att hämta appen och ett som man sedan trycker på för att logga
  in när appen är inne i telefonen"). Sms 1: `cap.8bitcat.io/app`. Sms 2:
  `cap.8bitcat.io/k/KOD` och koden i klartext. Båda skickas samtidigt;
  föräldern installerar appen och trycker sedan på länken i sms 2.
- **Länken till appen = eget länkschema** `caponline://` i stället för
  Universal Links, eftersom Associated Domains kräver en ändring på App ID:t
  hos Apple och en ny profil; utan dem skulle bygget fallera. Safari-sidan
  bakom länken har knappen "Öppna CAP Online". Associated Domains är
  förberett på servern och tar bort Safari-sidan när Carl slår på det.
- **Länken fungerar flera gånger** (tidigare engångs med sms): föräldern kan
  råka trycka innan appen är installerad, och ska ändå kunna logga in i
  appen efteråt. Ny länk från Haris gör den gamla ogiltig.
- **Ingen tvingad egen kod** efter länken. Det första föräldern gör är
  barnets namn och födelseår. Egen kod är valfri under Mer.
- **Haris ser var föräldern loggat in** (`inloggad.app`/`inloggad.webb` på
  klienten): "I appen ✓" i listan, annars "Inte i appen än".
- **Hämta appen-länken** pekar på `APP_LANK_IOS` för iPhone. Den är tom tills
  Carl skapar en publik TestFlight-länk (extern testgrupp, Apples
  betagranskning) eller appen finns i App Store. Tills dess visas webbappens
  instruktion för hemskärmen.

## 2026-10-25 – sms-inloggning, CapSwe, barnets namn först

- **Inloggning med mobilnummer och sms-kod** (Carl: "sms-inloggning via
  telefonnummer … skriver man sitt mobilnummer för att logga in och får en
  kod"). Sex siffror, gäller 10 minuter, fem försök, ny kod tidigast efter
  45 s och högst fem i timmen per nummer, 20 per timme per IP. Kod skickas
  bara till nummer som finns i Haris register. När sms-tjänsten är av gäller
  den egna koden (4–6 siffror) som förut, så inget slutar fungera.
- **Haris skickar länken från admin** (Carl: "viktigt är att haris kan skicka
  länken via admin"): Ny kund → "Skicka länken som sms direkt" (ikryssad),
  och på klientsidan "Skicka länken igen". Länken används en gång när sms är
  på; sedan loggar man in med nummer + sms-kod. "Från min telefon" finns kvar
  som gratis reserv. Leveransstatus från 46elks visas per kund.
- **Avsändare CapSwe, tak 25 sms per dygn** (Carl). Taket räknas i svensk tid
  och gäller alla sms (länkar, koder, test). När det är nått får föräldern
  beskedet att försöka i morgon eller be Haris skicka en länk från sin
  telefon.
- **Ingen gratis sms-tjänst kan skicka som "CapSwe"** till svenska nummer
  (sökt 2026-10-25). Gratisalternativen (Textbelt, textbee/Android-gateway)
  skickar från ett vanligt nummer eller bara till USA. **46elks** valdes:
  svenskt, 52 öre per sms-del, ingen månadsavgift, egen avsändartext.
  Välkomst-sms:et hålls till två delar. Ny kostnad → Carl öppnar kontot.
- **Länken leder till "Hämta appen"**: instruktion för hemskärmen i Safari
  och Chrome tills det finns en publik TestFlight-länk eller App Store-länk.
  Den läggs i `APP_LANK_IOS` (wrangler.toml) och kommer då med i sms:et.
- **Man förblir inloggad:** sessionen gäller 400 dagar och förlängs vid varje
  användning. Kallstart med en sparad session går direkt till startsidan i
  stället för "Vem är du?". iOS-appen rensar bara cachen vid start, aldrig
  inloggningen.
- **Det första föräldern gör** (Carl): barnets förnamn, efternamn och
  födelseår (steg 1 i startguiden). Åldern räknas ut ur året. Uppgifterna
  sparas på klienten hos Haris (`PUT /mina/barn`), så Haris kan lägga in en
  kund med bara förälder och nummer.

## 2026-10-23 – kundregister, mobilnummer, bedömningar över tid

- **Inloggning med mobilnummer** (Carl: "vi börjar med att man loggar in med
  telefonnummer … sms med länken … glömt lösenord skickar man bara till
  telefonnumret"). Ny kund läggs in av Haris med mobilnummer; länken `#/k/KOD`
  loggar in och leder till "välj en kod" (4–6 siffror, PBKDF2 i KV). Sedan
  nummer + kod. Glömt → ny länk. Svenska nummer normaliseras till +46.
- **Sms via 46elks är förberett men inte påslaget (antagande, ny kostnad):**
  utan hemligheterna SMS_USER/SMS_PASS öppnar appen Meddelanden på Haris
  telefon med texten ifylld (`sms:`-länk), och "Glömt koden" blir en ⚠-flagga
  i registret i stället för ett automatiskt sms. 46elks valdes för att det är
  svenskt, enkelt (basic auth, ett anrop) och tillåter avsändaren "CAP".
- **Klientregistret** ersätter e-postinbjudningarna som admins startflik:
  barn, född år, position, lag, nivå 1–5 (namnen lånas från appens XP-nivåer:
  Bollkompis … Matchvinnare), förälder, nummer, e-post, anteckning, status.
  Haris bokar åt befintliga kunder både från klientsidan och från Tider-fliken;
  bokade tider är röda i kalendern för alla. Raderad klient släpper sina tider.
- **Bedömningar** = blocktypen "Bedömning med tid" i passet: flera försök med
  stoppuret, medeltiden sparas på spelaren (`bed:<klientId>`) med datum, och
  jämförs direkt med förra gången av samma typ ("4,4 s bättre 🎉"). Typen
  slug:as av namnet så "Konbana" hamnar i samma kurva varje gång. Diagrammet
  är ren SVG utan bibliotek. Går också att lägga in manuellt på klientsidan.
- **Kamera och mikrofon i kör-läget** på varje block. Filer sparas först i
  telefonens IndexedDB, laddas upp till R2 (`klient/<id>/…`) när det är på och
  registreras på klienten (`med:<klientId>`), annars väntar de och laddas upp
  från klientsidan senare. Föräldern ser dem under Utveckling och i passet.
  iOS-appen behöver NSCamera/NSMicrophoneUsageDescription (Info.plist, bygge 3).
- **Antaganden att stämma av med Haris:** nivåskalan 1–5 och dess namn, tre
  försök per bedömning som standard, att filmer från pass delas med föräldern
  så fort passet är delat, att gamla e-postkonton får leva kvar.

## 2026-10-22 kväll – appen får sitt riktiga flöde

- **Första sidan: Förälder eller Admin** (Carl). Förälder → kod (eller gäst) →
  startguiden → startsidan med två val: **Träna själv** (= Träningsstigen,
  prototyp 4) och **Träna med Haris** (kalender). De fyra prototyperna finns
  kvar under Mer → Prototyperna. Standardläget heter `app` i store.proto.
- **Kalendern:** veckovy från denna vecka och framåt, aldrig bakåt. Bara veckor
  Haris öppnat syns. Bokning som på bio: tryck håller platsen i 60 s (servern
  sätter `hall.tills`), bekräfta inom tiden, annars släpps den. Passerade
  dagar är avstängda. Föräldern ser aldrig andras namn, bara "Upptagen".
- **Admin har egen meny längst ner:** Tider (autosätt timmespass per dag och
  tidsspann, justera, öppna/stäng vecka, duplicera till nästa vecka, avboka),
  Pass (ett pass per spelare med block: samtal på film före/efter, filma
  momentet, tidtagning med låst resultat, övning, anteckning; kör-läge med
  stora knappar; dela med föräldern; film → utkast i biblioteket), Filmer,
  Stigen (drömspelare och stegen per etapp, sparas på servern), Mer
  (inbjudningar, nyhet, logga ut).
- **Stigen fylls av biblioteket:** ett tomt block med en färdighetstagg blir
  ett filmsteg när en publicerad film har samma tagg och passar positionen.
  Det är så Haris filmer "används för träna själv".
- **Antaganden att stämma av:** 60 s hållning (kan ändras), passlängd 60 min
  som standard, samtal-före/efter som fasta block i mallen, att filmer från
  pass sparas som utkast tills Haris taggat dem.

## 2026-10-22 – admin, taggar, inloggning, prototyp 4

- **Inloggning med kod** (Carl: "en inloggning på första sidan … länk … kod"):
  Haris skapar en inbjudan i admin, föräldern får en 6-teckenskod (och en länk
  `#/k/KOD`). Koden skapar kontot på mejladressen och ger en enhetssession
  (180 dagar). Ingen extra PIN: telefonens egen låsning räcker, som i andra
  appar. Ingen mejlutskickning än, Haris skickar koden själv (sms/WhatsApp).
  "Prova utan konto" finns kvar för demon och kan tas bort.
- **Taggar** (`data/taggar.json`): ålder (7–8/9–10/11–12/13–14), nivå, position,
  område, färdighet (14 st), typ, fas i passet, svårighet (= nivåerna),
  utrustning, yta, sällskap, plats. Flera per dimension, "Alla" på ålder, nivå,
  position, svårighet och plats. Träningstid är ett tal, filmlängd läses ur
  filen. Filmer filtreras på barnets ålder, position och nivå i appen.
- **Backend = Cloudflare Worker + KV** (`server/cap-api`), samma konto som
  pushservern. R2 för filmfiler är inte påslaget på kontot (kräver aktivering
  i dashboarden + R2-rättighet på token). Koden är redo: uppladdning i delar,
  omslag ur filmen i webbläsaren. Cloudflare Stream (transkodning, HLS) är
  nästa steg om telefonfilmerna blir för tunga; det är en ny kostnad och tas
  med Carl.
- **Prototyp 4 Träningsstigen** (Carl: "gamifierad … följer en träningsstig …
  nivåer, stopp och gränser, assessments … frågetecken … ta tid … skicka film
  till Haris"): `stig` i content.json, 5 etapper, 35 steg (filtrerade på
  position). Stegtyper: film (klar när passet loggats), frågetecken (text eller
  quiz), tid (stoppur, låst resultat med tidsstämpel, bästa tid, mål ger ⭐),
  block (film kommer, markeras klar i prototypen), grind (film till Haris
  öppnar nästa etapp direkt, Haris godkänner i efterhand). Drömspelare väljs i
  startguiden. Allt låses upp i ordning. XP: fråga 30, tid 50 (+20 vid mål),
  block 20, film-till-Haris 60, grind 100.

## 2026-10-21 – appen uppdaterar sig själv, notiser

- **Appen laddar webben** (Carl: "uppdatera appen härifrån så den alltid hämtar
  det nyaste"): `server.url = https://8bitcat.github.io/cap-online/` i
  capacitor.config.json, `error.html` när nätet saknas. Valdes före Capgo-
  uppdateraren (Pixelcitys lösning) eftersom det är noll extra rörliga delar
  och prototypen ändå behöver nätet för filmerna. Nackdel: inget offline, och
  Apple kan ifrågasätta rena webbskal vid App Store-granskning. Omprövas inför
  riktigt släpp. Paketet innehåller en reservkopia utan filmer (2 MB).
- **Notiser** (Carl: "gör också så vi kan ha notiser"): två slag. Påminnelser
  om träningsdagar = lokala notiser kl 17 (dagar ur profilens frekvens: 1 →
  onsdag, 2 → tisdag/torsdag, 3+ → måndag/onsdag/fredag). Nyheter från Haris =
  push via `server/cap-push` (Cloudflare Worker, KV, Apples teamnyckel
  LSUKCX663J, domän cap-push.8bitcat.io). Servern sparar bara pushkoder.
  Push kräver aps-environment i appen (App.entitlements) och en profil skapad
  efter att Push Notifications kryssats i på App ID:t. Testknappar i appen
  (🔔): lokal testnotis om 5 s, testpush till egen telefon (högst en per minut).
- **Haris Apple-ID** för TestFlight är Haris.skenderovic@outlook.com; appen har
  Apple ID 6825529179 i App Store Connect.

## 2026-10-16 – Haris ska kunna köra den hos sig

- **GitHub Pages** på https://8bitcat.github.io/cap-online/ (repo 8bitcat/cap-online,
  publikt eftersom Pages kräver det på gratiskontot). Valdes före artefakten
  eftersom claude.ai-länken inte gick att öppna oinloggad i test. De små
  filmerna (480 px, ca 40 MB) ligger med på sidan. Pages svarar med
  Accept-Ranges, så ▶ per moment fungerar.
- **TestFlight** (Carl: "kan vi göra detta till en app han får prova via
  testflight?"): `app/` = Capacitor 8 med prototypen inbyggd, `codemagic.yaml`
  som Pixelcity. App ID **se.completeathletic.caponline** (antagande, varje led
  börjar med bokstav), appnamn "CAP Online", stående läge på iPhone, svenska,
  ITSAppUsesNonExemptEncryption=false. Byggs under Carls Apple-konto (8bitcat,
  Team GYTVJ3CTBJ) tills Haris har ett eget. Filmerna hämtas i molnbygget från
  gh-pages eftersom media/ inte ligger i git. Haris bjuds enklast in som intern
  testare (App Store Connect-användare), då krävs ingen betagranskning.

## 2026-10-16 – filmerna knutna till momenten (v0.2.1)

- **De fem filmerna är fem delar av ETT pass.** Titelskyltarna i filmerna
  säger det själva: "Uppvärmning med boll (10 min)", "Passningar (10 min)",
  "Dribblingar (15 min)", "Koordination (10 min)". Första touch saknar skylt
  och antas vara 10 min. Summa 55 min = konceptets "kompletta pass på 50–60
  minuter". Appen har därför **CAP-passet** (`program` i content.json) med
  delarna i filmernas ordning, och delarna var för sig under "Träna något
  specifikt". Antagandet om 50 min per del är borttaget.
- **Varje moment har ett klipp** (`steps[].clip`, sekunder i delens film).
  ▶-knappen hoppar dit och upprepar klippet tills man byter (🔁 går att
  stänga av). Tiderna är satta från bildrutor en gång per sekund
  (`tools/frames.py`), inte från att ha sett filmerna, så Haris bör
  finjustera sekunderna och namnen på momenten.
- Planeraren plockar moment via id (`ub1`, `ft2` …) så klippen följer med.
  Hela passet loggat ger 50 XP per del.

## 2026-10-15 kväll – v0.2.0: tre spår att välja mellan

- **Förstasidan väljer spår** (Carl: "en första sida där man väljer vilken
  prototyp man vill köra"). Tre prototyper delar innehåll och sparad data:
  1 Träna mitt barn (v0.1-biblioteket), 2 Spelarkortet (startguide, planera
  dagens pass, XP/nivåer/märken), 3 Utbildningsvägen (fem nivåer, allmänt +
  position, kunskapsquiz, nivåprov). Knappen "PROTOTYP n" uppe till höger
  byter spår.
- **Startguiden** frågar namn, ålder, position (MV/Back/Mitt/Anf/Vet inte än),
  bästa fot, erfarenhet, svårigheter, mål och frekvens. Positionen styr
  planerarens moment och utbildningsvägens specifika spår.
- **Passplaneraren** sätter ihop uppvärmning (20 %), huvuddel (65 %) och
  avslut (15 %) ur Haris befintliga moment. Fokus: automatiskt (svårigheter →
  pelare, annars lägsta betyget), en pelare, eller positionen. Varje moment
  länkar till filmen det kommer ur. **Antagande:** momenten går att plocka
  fritt mellan passen – Haris får säga om vissa alltid hör ihop.
- **Gamifiering:** XP (pass 50, avbockat moment 5, träningsmodul 40,
  kunskapsmodul 30, nivåprov 100), fem nivåer (Bollkompis 0, Touchmästare 200,
  Dribblare 500, Spelmotor 1000, Matchvinnare 2000), elva märken, svit i
  veckor med minst två pass, spelarkort med betyg BOL/TEK/KOO som börjar på
  erfarenhetsnivån (42/50/58) och växer +3 per pass och +4 per modul. Allt
  härleds ur sparad data, inget XP-saldo lagras.
- **Utbildningsvägen:** nivå n låses upp när alla moduler i nivå n−1 (allmänt +
  barnets position) är klara. Träningsmoduler med film blir klara när passet
  loggats, kunskapsmoduler via quiz (minst 2 av 3 rätt), nivåprov via
  "skicka film" + simulerat godkännande. Moduler utan film/text är
  **fejkade rutor** märkta "Film kommer från Haris" med knappen "Markera klar
  (prototyp)". Förhandsvisningsknapparna (Verklig / Nivå 1 klar / Halvvägs)
  finns bara för demon.
- **Innehållet i nivå 2–5 är mitt förslag** på kursplan, skrivet för att visa
  strukturen. Haris äger kursplanen.

## 2026-10-15 – start av prototypen

- **Webbapp först.** Carl 2026-10-15: "webbappen först, så bestämmer vi
  betalsätt senare". Ingen App Store, inget köpflöde i V0.1. Knappen
  "Lägg till i mitt bibliotek" låser upp lokalt utan betalning.
- **Vanilla HTML/CSS/JS, inget byggsteg** (antagande). Billigast att ändra:
  innehållsmodellen (`data/content.json`) och stilen (`css/app.css`) följer med
  till vilken stack som helst om vi byter senare. Samma mönster som Carls
  övriga webbprojekt.
- **Innehållet = Haris fem filmer** från Drive-mappen "CAP pass till
  prototyopen" (delad 2026-09-25): Uppvärmning + bollkontroll, Första touch,
  Passningar, Dribblingar, Koordination. Originalen (.mov, ca 1,4 GB) laddas ner
  till `media/raw/` med `tools/drive-download.py` och ligger utanför git.
- **Filmerna är korta stående klipp**, inte timmeslånga pass: 32–66 sekunder,
  2160×3840 HEVC 60 fps från telefon, med CAP-vattenstämpel. Ett barn (nr 7) och
  Haris på konstgräs. Appen visar därför filmlängden ("Film 1 min") separat
  från träningstiden. **Träningstid ca 50 min per pass är ett antagande** från
  konceptet ("kompletta pass på cirka 50–60 minuter"). Haris får bekräfta om
  klippen är hela passet eller en smakbit.
- **Video i prototypen:** lokal mp4 (720×1280, H.264, max 3,5 Mbit/s) i
  `media/` när den finns, annars Google Drive-förhandsvisning (iframe) för den
  som har tillgång till filerna. Riktig videohosting (Cloudflare Stream eller
  Vimeo) bestäms med betalsättet.
- **Grafisk profil = completeathletic.se:** mörkt tema, teal `#00d4cb`
  (hover `#09bcb4`, djup `#009992`), text `#FDFDFD`/`#969696`, DM Sans.
  Loggan (teal→cyan-gradient) och fotbollsikonen hämtade från sajten.
- **Spelarens data** (loggade pass, bibliotek, formulärsvar) sparas i
  `localStorage` i prototypen. Backend (Firebase eller .NET) väljs när
  betalsättet är valt.
- **Haris adminvy** finns inte i V0.1 – innehållet redigeras i
  `data/content.json`.
