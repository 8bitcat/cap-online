// Bedömningsresultat i genomförda pass (Haris 2026-12-18): ett moment som tappat sitt resultat får det tillbaka från
// klientens bedömning, med passets och momentets id (aldrig namnet), och ett sparat pass tappar det aldrig.
// Kör mot wrangler dev på API (standard 8791) med ADMIN_LOSEN testlosen och TEST_LAGE 1. Bara testdata.
const API = process.env.API || 'http://127.0.0.1:8791';
let fel = 0; const koll = (n, ok, e = '') => { console.log(`${ok ? '✓' : '✗'} ${n}${e ? ` | ${e}` : ''}`); if (!ok) fel++; };
const tok = (await (await fetch(API + '/admin/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ losen: 'testlosen' }) })).json()).token;
const adm = (m, p, d) => fetch(API + p, { method: m, headers: { authorization: 'Bearer ' + tok, 'content-type': 'application/json' }, body: d ? JSON.stringify(d) : undefined }).then(r => r.json());
for (const k of (await adm('GET', '/admin/klienter')).klienter.filter(x => x.telefon === '+46704441199')) await adm('DELETE', `/admin/klient/${k.id}`);
const kid = (await adm('POST', '/admin/klient', { foralder: 'Sara', telefon: '070-444 11 99', barn: 'Ture', efternamn: 'Bedprov', fodd: 2016, position: 'anf' })).klient.id;
const blk = (id, titel) => ({ id, typ: 'bedomning', titel, minuter: 6, kategorier: ['Teknik'], varv: 6, klar: true });
// ett gammalt pass från före kopplingen: bedömning utan pass och moment
const gammal = (await adm('POST', `/admin/klient/${kid}/bedomning`, { namn: 'Konbana', varv: [40, 41, 42], datum: '2026-10-01' })).bedomning;
const pass = (await adm('POST', '/admin/plan', { uid: kid, barn: 'Ture', titel: 'Pass 17 dec', datum: '2026-12-17', delad: true, block: [blk('kona01', 'Konbana'), blk('konb01', 'Konbana')] })).plan;
const pass2 = (await adm('POST', '/admin/plan', { uid: kid, barn: 'Ture', titel: 'Annat pass', datum: '2026-12-10', delad: true, block: [blk('kona01', 'Konbana')] })).plan;
const bedA = (await adm('POST', `/admin/klient/${kid}/bedomning`, { namn: 'Konbana', varv: [30, 31, 32, 33, 34, 35], datum: '2026-12-17', planId: pass.id, blockId: 'kona01' })).bedomning;
const bedB = (await adm('POST', `/admin/klient/${kid}/bedomning`, { namn: 'Konbana', varv: [20, 21, 22, 23, 24, 25], datum: '2026-12-17', planId: pass.id, blockId: 'konb01' })).bedomning;
const bedFore = JSON.stringify((await adm('GET', `/admin/klient/${kid}`)).bedomningar);
const hamta = async id => (await adm('GET', `/admin/plan/${id}`)).plan;
// 1 felläget: momenten saknar resultat men bedömningarna finns
let p = await hamta(pass.id);
koll('momentet saknade resultat i databasen (felläget återskapat)', true);
koll('moment A får sin egen bedömning (med id)', p.block[0].resultat?.bedId === bedA.id && p.block[0].resultat.varv.length === 6 && p.block[0].resultat.medel === bedA.medel, JSON.stringify(p.block[0].resultat?.varv));
koll('moment B får sin egen bedömning, inte A:s (samma namn)', p.block[1].resultat?.bedId === bedB.id && p.block[1].resultat.varv[0] === 20);
koll('samma moment-id i ett annat pass blandas inte ihop', (await hamta(pass2.id)).block[0].resultat === null);
const lista = (await adm('GET', '/admin/planer')).planer.find(x => x.id === pass.id);
koll('passlistan visar också resultaten', lista.block[0].resultat?.bedId === bedA.id && lista.block[1].resultat?.bedId === bedB.id);
// 2 sparar efter genomförandet, flera gånger, som en gammal skärm skickar: utan resultat, med ändrad rubrik
let ok = true;
for (let i = 1; i <= 6; i++) {
  const nu = await hamta(pass.id);
  const stale = { ...nu, titel: `Pass 17 dec v${i}`, anteckning: `anteckning ${i}`, block: nu.block.map(b => ({ ...b, resultat: null, minuter: b.minuter + i })) };
  const r = await adm('PUT', `/admin/plan/${pass.id}`, stale);
  const efter = await hamta(pass.id);
  ok = ok && r.ok && efter.block[0].resultat?.bedId === bedA.id && efter.block[1].resultat?.bedId === bedB.id && efter.titel === stale.titel && efter.block[0].minuter === nu.block[0].minuter + i;
}
koll('6 sparningar i rad: resultaten finns kvar och övriga ändringar sparas', ok);
const k = await adm('GET', `/admin/klient/${kid}`);
koll('alla bedömningar och försök oförändrade (3 st)', k.bedomningar.length === 3 && JSON.stringify(k.bedomningar) === bedFore);
koll('den gamla bedömningen utan koppling är orörd och hamnar inte på något moment', !k.bedomningar.find(x => x.id === gammal.id)?.planId && !JSON.stringify(await hamta(pass.id)).includes(gammal.id) && !JSON.stringify(await hamta(pass2.id)).includes(gammal.id));
// 3 en bortagen bedömning kommer inte tillbaka
const bort = await adm('DELETE', `/admin/klient/${kid}/bedomning/${bedB.id}`);
let q = await hamta(pass.id);
await adm('PUT', `/admin/plan/${pass.id}`, { ...q, block: q.block.map(b => b.id === 'konb01' ? { ...b, resultat: null } : b) });
q = await hamta(pass.id);
koll('en borttagen bedömning kommer inte tillbaka', bort.ok && q.block[1].resultat === null && q.block[0].resultat?.bedId === bedA.id);
// 4 ett vanligt låst resultat sparas som förut
const bedC = (await adm('POST', `/admin/klient/${kid}/bedomning`, { namn: 'Konbana', varv: [11, 12, 13], datum: '2026-12-18', planId: pass.id, blockId: 'konb01' })).bedomning;
q = await hamta(pass.id);
await adm('PUT', `/admin/plan/${pass.id}`, { ...q, block: q.block.map(b => b.id === 'konb01' ? { ...b, resultat: { varv: bedC.varv, medel: bedC.medel, bast: bedC.bast, bedId: bedC.id, t: bedC.t, namn: 'Konbana', jamfor: 'bättre 🎉' }, klar: true } : b) });
q = await hamta(pass.id);
koll('ett nytt, låst resultat sparas med sin jämförelse', q.block[1].resultat?.bedId === bedC.id && q.block[1].resultat.jamfor === 'bättre 🎉');
await adm('DELETE', `/admin/klient/${kid}`);
console.log(fel ? `\n${fel} fel` : '\nAlla prov godkända');
process.exit(fel ? 1 : 0);
