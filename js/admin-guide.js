// Guiden i appen (Carl 2026-11-27: "kan vi lägga in guiden i appen, så att man lätt hittar den och kan välja vad man
// vill göra? lägg den under mer överst"). Samma innehåll som Haris guide-artefakt «På kundens sida». Bilderna ligger i
// assets/guide/ och kommer från testkontot (Sara, Ali, Farmor Eva, Alva och Leo), inga riktiga kunder.
// Nytt ämne: lägg till ett objekt i AMNEN och bilderna i assets/guide/.

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const OPPNA = (text, alt = 'Listan Klienter med Alva Lind markerad') => ({ rubrik: 'Öppna kunden', text, bild: 'h1-klienter.jpg', alt });

const AMNEN = [
  {
    id: 'staende', ikon: '🔁', titel: 'Stående tid', kort: 'Samma tid varje vecka, bokas av sig själv.',
    intro: 'Har en kund samma tid varje vecka, eller varannan? Lägg in den som en stående tid. Då bokas kunden in innan veckan öppnas för andra, så du slipper boka själv och ingen annan hinner ta tiden.',
    steg: [
      OPPNA('Gå till <b>Klienter</b> och tryck på barnet som ska ha tiden <span class="guide-gul">(gul ram)</span>.'),
      { rubrik: 'Välj dag och tid', text: 'Scrolla ner till <b>Stående tider</b>. Välj <b>dag</b> och skriv när passet <b>börjar</b>, precis som tiden står under Tider. Kommer kunden varannan vecka väljer du <b>Udda veckor</b> eller <b>Jämna veckor</b>. Tryck <b>Lägg till stående tid</b>.', bild: 't1-valj.jpg', alt: 'Rutan Stående tider med torsdag, 17:30 och udda veckor ifyllda' },
      { rubrik: 'Se vad som bokades', text: 'Tiden står i listan, till exempel <b>Varje torsdag 17:30</b>. Veckor du redan har lagt ut bokas direkt, och under <b>Bokad</b> ser du vilka. <b>Kunde inte bokas</b> betyder att veckan saknar den tiden eller att någon annan redan har bokat den.', bild: 't2-bokad.jpg', alt: 'Varje torsdag 17:30, bokad två veckor' },
      { rubrik: 'Nya veckor bokas av sig själva', text: 'När du lägger ut eller kopierar tiderna för en ny vecka bokas kunden in direkt, innan du öppnar veckan. Under <b>Tider</b> står passet som <b>Bokad … av Haris</b>.', bild: 't3-ny-vecka.jpg', alt: 'Tider: torsdag 17:30 bokad av Alva, av Haris' },
      { rubrik: 'När föräldern önskar en tid', text: 'Föräldrarna kan också önska en stående tid i appen, under <b>Boka</b>. Du får en notis, och på kundens sida står <b>Föräldern önskar</b>. Tryck <b>Godkänn</b>, så blir det en stående tid och bokas direkt. Tryck <b>Neka</b> om det inte går. Föräldern får en notis i båda fallen.', bild: 't4-onskan.jpg', alt: 'Föräldern önskar: varannan torsdag 17:30, med knapparna Godkänn och Neka' },
    ],
    bra: [
      '<b>Varannan vecka:</b> välj Udda eller Jämna veckor. Veckonumret står under Tider, så du ser direkt vilka veckor kunden bokas in.',
      '<b>Tiden måste finnas i veckan.</b> Kunden bokas bara in om veckan har ett pass som börjar just då. Har du en annan tid den veckan bokas inget.',
      '<b>Betalning:</b> som när du bokar åt kunden. Passet dras ur paketet, annars ur potten, annars betalar föräldern med Swish.',
      '<b>Föräldern får en notis</b>, «Er stående tid är bokad», för varje vecka som bokas.',
      '<b>En vecka de inte kan:</b> avboka passet som vanligt, du eller föräldern. Den veckan bokas inte om, och nästa vecka bokas som vanligt. Listan visar «Avbokad vecka …».',
      '<b>Sluta med tiden:</b> tryck <b>✕</b> och sedan <b>Ta bort?</b>. Pass som redan är bokade ligger kvar, så avboka dem under Tider om de inte ska vara kvar.',
    ],
  },
  {
    id: 'foralder', ikon: '👤', titel: 'Lägg till förälder', kort: 'Mamma och pappa på samma konto.',
    intro: 'När mamma och pappa båda vill följa barnet lägger du till det andra numret. Föräldern får en egen kod och väljer sedan ett eget lösenord. Bra för dem som inte är så tekniska.',
    steg: [
      OPPNA('Gå till <b>Klienter</b> och tryck på barnet <span class="guide-gul">(gul ram)</span>. Har familjen syskon går det bra att välja vilket av barnen som helst.'),
      { rubrik: 'Skriv namn och mobil', text: 'Scrolla ner till <b>Föräldrar på kontot</b>. Skriv förälderns <b>namn</b> och <b>mobilnummer</b> och tryck <b>Lägg till förälder</b>.', bild: 'h2-lagg-till.jpg', alt: 'Föräldrar på kontot med namn och mobil ifyllda' },
      { rubrik: 'Skicka koden', text: 'Nu står förälderns kod i rutan. Tryck <b>Skicka sms från min telefon</b>. Meddelanden öppnas med ett färdigt sms med länken till appen och koden, och du trycker skicka.', bild: 'h3-skicka.jpg', alt: 'Rutan med koden och knappen Skicka sms från min telefon' },
      { rubrik: 'Följ upp', text: 'Under <b>Föräldrar på kontot</b> ser du om föräldern har loggat in och valt lösenord. Har hen tappat bort koden trycker du <b>Ny kod</b>. Med <b>✕</b> tar du bort föräldern från kontot.', bild: 'h4-lista.jpg', alt: 'Listan över föräldrar med status, Ny kod och ta bort' },
    ],
    bra: [
      '<b>Förälderns inloggning:</b> hen skriver sitt eget mobilnummer och koden där det står Lösenord, och väljer sedan ett eget lösenord.',
      '<b>Samma konto:</b> båda ser samma barn, bokningar, betalningar och spelarkort, och båda får notiserna.',
      '<b>Ett nummer, ett konto:</b> ett mobilnummer kan bara finnas på ett konto. Appen säger till om numret redan används.',
      '<b>Föräldrarna kan göra det själva</b> under Inställningar → Föräldrar på kontot. Du får en notis när någon bjuder in.',
    ],
  },
  {
    id: 'syskon', ikon: '👧', titel: 'Lägg till syskon', kort: 'Fler barn på samma konto, till exempel tvillingar.',
    intro: 'Har föräldern fler barn som tränar hos dig, till exempel tvillingar? Lägg till syskonet på samma konto. Föräldern loggar in som vanligt och ser båda barnen, och varje barn får en egen nivå och egna resultat.',
    steg: [
      OPPNA('Gå till <b>Klienter</b> och tryck på barnet som redan finns <span class="guide-gul">(gul ram)</span>.'),
      { rubrik: 'Tryck Lägg till syskon', text: 'Scrolla ner till <b>Syskon</b> och tryck på <b>+ Lägg till syskon</b>.', bild: 's1-syskon.jpg', alt: 'Rutan Syskon med knappen Lägg till syskon' },
      { rubrik: 'Skriv namn och födelseår', text: 'Skriv syskonets <b>förnamn</b>. Efternamnet är redan ifyllt. Välj <b>födelseår</b> och tryck <b>Lägg till syskonet</b>.', bild: 's2-fyll-i.jpg', alt: 'Formuläret med förnamnet Leo ifyllt' },
      { rubrik: 'Klart', text: 'Syskonet står under <b>Syskon</b> och har en egen sida i Klienter. Föräldern behöver inte göra något, hen ser båda barnen nästa gång appen öppnas.', bild: 's3-klart.jpg', alt: 'Rutan Syskon visar nu Leo Lind' },
    ],
    bra: [
      '<b>Samma nummer:</b> skriver du in ett mobilnummer som redan finns under Ny kund föreslår appen att lägga till ett syskon i stället.',
      '<b>Gemensamt:</b> inloggning, bokningar, pris, paket och pott gäller hela familjen. Priset sätter du på det första barnets sida.',
      '<b>Ett pass, flera barn:</b> föräldern kryssar i vilka barn som kommer när hen bokar. Passet kostar samma oavsett hur många barn som kommer.',
      '<b>Föräldrarna kan göra det själva</b> under Inställningar → Barn på kontot. Du får en notis när ett syskon läggs till.',
    ],
  },
];

// Föräldrarnas guide (Carl 2026-11-29: "skriv i guiden" om stående tider, och guiden i appen i stället för länkar).
// Samma uppbyggnad som Haris guide, överst under Mer för föräldrarna. Bilderna: assets/guide/p-*.jpg och f*.jpg.
const FORALDER = [
  {
    id: 'staende', ikon: '🔁', titel: 'Stående tid', kort: 'Samma tid varje vecka eller varannan.',
    intro: 'Tränar ni samma tid varje vecka, eller varannan? Önska en stående tid. När Haris har godkänt den bokas tiden åt er av sig själv, innan veckan öppnas för andra.',
    steg: [
      { rubrik: 'Önska tiden', text: 'Tryck på <b>Med Haris</b> och scrolla ner till <b>Stående tid</b>. Välj <b>dag</b>, <b>tid</b> och om det gäller <b>varje vecka</b> eller <b>udda</b> eller <b>jämna veckor</b>. Tryck <b>Skicka önskemålet till Haris</b>.', bild: 'f1-onska.jpg', alt: 'Önska en stående tid: torsdag 17:30, jämna veckor' },
      { rubrik: 'Vänta på Haris', text: 'Önskemålet står i listan med <b>Väntar på att Haris godkänner</b>. Haris får en notis, och du får en notis när han har svarat. Ångrar du dig trycker du <b>Ta tillbaka</b>.', bild: 'f2-vantar.jpg', alt: 'Varannan torsdag 17:30, väntar på att Haris godkänner' },
      { rubrik: 'Klart', text: 'När Haris har godkänt står det <b>Bokas åt er av sig själv</b>. Tiden bokas varje vecka den finns, och du får en notis för varje bokning. Passen syns under <b>Mina bokningar</b>.', bild: 'f3-godkand.jpg', alt: 'Varannan torsdag 17:30, bokas åt er av sig själv' },
    ],
    bra: [
      '<b>Udda och jämna veckor</b> följer veckonumret, som står vid varje vecka under Med Haris.',
      '<b>En vecka ni inte kan:</b> avboka passet som vanligt under Mina bokningar. Den veckan bokas inte om, och nästa vecka bokas som vanligt.',
      '<b>Betalning:</b> som när ni bokar själva. Passet dras ur paketet eller potten, annars betalar ni med Swish.',
      '<b>Sluta med tiden</b> eller byta tid: säg till Haris.',
    ],
  },
  {
    id: 'syskon', ikon: '👧', titel: 'Lägg till syskon', kort: 'Fler barn på samma konto.',
    intro: 'Tränar fler av era barn hos Haris? Lägg till syskonet på ert konto. Ni loggar in som vanligt och ser alla barnen, och varje barn får en egen nivå och egna resultat.',
    steg: [
      { rubrik: 'Öppna Inställningar', text: 'Tryck på <b>Mer</b> och sedan <b>Inställningar</b>. Scrolla ner till <b>Barn på kontot</b> och tryck <b>➕ Lägg till syskon</b>.', bild: 'p-s1-syskon.jpg', alt: 'Barn på kontot med formuläret Lägg till syskon' },
      { rubrik: 'Skriv namn och födelseår', text: 'Skriv syskonets <b>förnamn</b>, välj <b>födelseår</b> och tryck <b>Lägg till</b>. Haris får en notis.', bild: 'p-s2-klart.jpg', alt: 'Barn på kontot visar nu Alva och Leo' },
    ],
    bra: [
      '<b>När ni bokar</b> kryssar ni i vilka barn som kommer. Passet kostar samma oavsett hur många barn som kommer.',
      '<b>Gemensamt:</b> inloggning, bokningar, paket och pott gäller hela familjen.',
      '<b>Fel namn eller år?</b> Säg till Haris, så rättar han det.',
    ],
  },
  {
    id: 'foralder', ikon: '👤', titel: 'Två föräldrar', kort: 'Bjud in den andra föräldern.',
    intro: 'Vill båda föräldrarna följa barnet? Bjud in den andra föräldern. Hen får en egen inloggning och ser samma bokningar, pass och spelarkort som du.',
    steg: [
      { rubrik: 'Bjud in', text: 'Tryck på <b>Mer</b> och sedan <b>Inställningar</b>. Scrolla ner till <b>Föräldrar på kontot</b> och tryck <b>➕ Bjud in en förälder</b>. Skriv <b>namn</b> och <b>mobilnummer</b> och tryck <b>Bjud in</b>.', bild: 'p-f1-bjud.jpg', alt: 'Bjud in en förälder med namn och mobilnummer ifyllda' },
      { rubrik: 'Skicka inbjudan', text: 'Tryck <b>Skicka inbjudan</b>. Meddelanden öppnas med ett färdigt sms med länken till appen och en kod, och du trycker skicka. Den andra föräldern loggar in med sitt eget nummer och koden och väljer sedan ett eget lösenord.', bild: 'p-f2-skicka.jpg', alt: 'Ali är inbjuden, med knappen Skicka inbjudan' },
    ],
    bra: [
      '<b>Båda får notiserna</b> från Haris och ser samma bokningar och pass.',
      '<b>Glömt lösenordet?</b> Tryck Glömt lösenordet? när du loggar in, så får du en ny kod.',
      '<b>Ta bort en förälder</b> med ✕ vid namnet under Föräldrar på kontot.',
    ],
  },
  // Haris 2026-11-30: "hur gör vi med android telefoner som vill ha notiser?" CAP finns inte i Google Play, men
  // webbappen läggs på startskärmen och får notiser via Chrome. Bilderna a1–a3 visar Chromes meny ritad ovanpå
  // CAP (Chrome går inte att ta skärmbild av), a4 är den riktiga sidan Notiser. Öppen utan inloggning: #/guide/android.
  {
    id: 'android', ikon: '🤖', titel: 'Android: CAP på hemskärmen', kort: 'Appen och notiserna på en Android-telefon.',
    intro: 'CAP finns inte i Google Play, men på en Android-telefon lägger du den på startskärmen från Chrome. Då öppnas den som en app, och du får notiser från Haris precis som på iPhone.',
    steg: [
      { rubrik: 'Öppna CAP i Chrome', text: 'Öppna länken i sms:et från Haris i <b>Chrome</b>, eller gå till <b>app.completeathletic.se</b>, och logga in. Tryck sedan på <b>⋮</b> uppe till höger.', bild: 'a1-chrome.jpg', alt: 'CAP öppet i Chrome, med de tre prickarna uppe till höger markerade' },
      { rubrik: 'Lägg till på startskärmen', text: 'Välj <b>Lägg till på startskärmen</b>. Står det <b>Installera app</b> väljer du den.', bild: 'a2-meny.jpg', alt: 'Chromes meny med Lägg till på startskärmen markerad' },
      { rubrik: 'Installera', text: 'Tryck <b>Installera</b>. CAP hamnar på startskärmen bland dina andra appar. Öppna CAP därifrån, du är redan inloggad.', bild: 'a3-installera.jpg', alt: 'Rutan Installera app med CAP och knappen Installera markerad' },
      { rubrik: 'Slå på notiserna', text: 'I CAP trycker du <b>Mer</b> och sedan <b>Notiser</b>. Slå på <b>Notiser från Haris</b> och tryck <b>Tillåt</b> när telefonen frågar.', bild: 'a4-notiser.jpg', alt: 'Sidan Notiser med Notiser från Haris och telefonens fråga med Tillåt markerad' },
    ],
    bra: [
      '<b>Notiserna:</b> 24 timmar och en timme före varje pass, när Haris öppnar nya tider, när han bokar åt er och när han skickar ett meddelande till alla.',
      '<b>Samsung Internet:</b> tryck ≡ → Lägg till sida i → Startskärm. Notiserna fungerar bäst om du använder Chrome.',
      '<b>Tryckte du Blockera?</b> Håll fingret på CAP-ikonen, tryck Appinfo → Aviseringar och slå på dem.',
      '<b>Påminnelserna om att träna själva</b> på träningsdagarna finns bara i iPhone-appen än så länge.',
    ],
  },
];

// vem: 'haris' (Admin → Mer) eller 'foralder' (Mer)
const VARIANT = {
  haris: { amnen: AMNEN, bas: '#/admin/guide', mer: '#/admin/mer', under: 'Allt gör du på kundens sida under Klienter.' },
  foralder: { amnen: FORALDER, bas: '#/guide', mer: '#/mer', under: '' },
};

// Rutan överst under Mer: välj vad du vill göra
export function guidePanel(vem = 'haris', { lank = true } = {}) {
  const g = VARIANT[vem];
  return `<section class="panel guide-val">
    <div class="section-head"><h3>📖 Hur gör jag?</h3>${lank ? `<a class="small" href="${g.bas}">Guiden ›</a>` : ''}</div>
    <p class="small muted" style="margin:0 0 10px">Välj vad du vill göra, så visar guiden steg för steg med bilder.</p>
    <ul class="list">${g.amnen.map(a => `<li><a class="row guide-rad" href="${g.bas}/${a.id}"><span class="guide-ikon" aria-hidden="true">${a.ikon}</span><span class="grow"><b>${esc(a.titel)}</b><div class="small muted">${esc(a.kort)}</div></span><span class="muted" aria-hidden="true">›</span></a></li>`).join('')}</ul>
  </section>`;
}

export function guideView(id, vem = 'haris') {
  const g = VARIANT[vem];
  const a = g.amnen.find(x => x.id === id);
  const flikar = `<div class="chips">${g.amnen.map(x => `<a class="chip ${a && x.id === a.id ? 'brand on' : ''}" href="${g.bas}/${x.id}">${x.ikon} ${esc(x.titel)}</a>`).join('')}</div>`;
  const topp = `<section>
    <a class="back" href="${g.mer}">‹ Mer</a>
    <div class="eyebrow">Guide</div><h1 style="margin:0">${a ? esc(a.titel) : 'Hur gör jag?'}</h1>
    <p class="small muted">${a ? g.under : 'Välj vad du vill göra.'}</p>
    ${flikar}
  </section>`;
  if (!a) return topp + guidePanel(vem, { lank: false });
  return `${topp}
  <p class="muted" style="margin:0 0 6px">${esc(a.intro)}</p>
  <ol class="guide-steg">${a.steg.map(s => `<li>
    <div class="guide-text"><h3>${esc(s.rubrik)}</h3><p>${s.text}</p></div>
    <img src="assets/guide/${s.bild}" alt="${esc(s.alt)}" width="390" height="664" loading="lazy">
  </li>`).join('')}</ol>
  <section class="panel"><h3>Bra att veta</h3><ul class="small guide-bra">${a.bra.map(t => `<li>${t}</li>`).join('')}</ul></section>
  <p class="small muted" style="text-align:center">Bilderna kommer från ett testkonto.${vem === 'haris' ? ' Frågor om appen till Carl.' : ' Frågor? Hör av dig till Haris.'}</p>`;
}
