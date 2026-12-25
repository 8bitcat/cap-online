// Tar bort de fyra testpassen Haris pekat ut (2026-12-23). Säkerhetskopierar alltid först.
//   node tools/radera-testpass.mjs              visar vad som skulle tas bort (ändrar inget)
//   node tools/radera-testpass.mjs --kor        tar bort passen. KÖR ALDRIG mot riktiga uppgifter utan Haris godkännande.
//   --testkonto                                 tar även bort klienten Testbarn, dess testbokningar och bedömningar
// Elsas bokning 28 oktober rörs inte: Haris behöver först bekräfta att den är ett test.
// CAP_API och CAP_LOSEN för testserver.
import fs from 'fs'; import os from 'os'; import path from 'path';
const BAS = process.env.CAP_API || 'https://cap-api.8bitcat.io';
const KOR = process.argv.includes('--kor'), KONTO = process.argv.includes('--testkonto');
const PASS = ['pmvl40ggalzpj', 'pmvl3wpsecyzu', 'pmvl3s3pqejx3', 'pmvjldwxagxcw'];
const TESTKLIENT = 'kmvl3zrwq3hw9';
const losen = process.env.CAP_LOSEN || fs.readFileSync(path.join(os.homedir(), '.secrets', 'cap-admin-losen.txt'), 'utf8').trim();
const anrop = async (m, v, d, tok) => { const r = await fetch(BAS + v, { method: m, headers: { 'content-type': 'application/json', ...(tok ? { authorization: `Bearer ${tok}` } : {}) }, body: d ? JSON.stringify(d) : undefined }); const j = await r.json(); if (!r.ok) throw new Error(`${m} ${v} → ${r.status} ${j.fel || ''}`); return j; };
const tok = (await anrop('POST', '/admin/login', { losen })).token;
const get = v => anrop('GET', v, null, tok);

const { planer } = await get('/admin/planer');
const bort = planer.filter(p => PASS.includes(p.id));
// stopp om något inte längre ser ut som ett test: annat barnnamn, bokat pass eller en uppladdad fil
for (const p of bort) {
  const filer = [...(p.media || []), ...p.block.flatMap(b => b.media || [])].filter(m => m.url);
  if (!['Testbarn', 'Elsa'].includes(p.barn) || p.bokning || filer.length) throw new Error(`${p.id} ser inte ut som ett testpass, inget är borttaget`);
}
const { klienter } = await get('/admin/klienter');
const testklient = klienter.find(k => k.id === TESTKLIENT);
if (testklient && testklient.barn !== 'Testbarn') throw new Error('klienten heter inte Testbarn längre, inget är borttaget');
const detalj = testklient ? await get(`/admin/klient/${TESTKLIENT}`) : null;
for (const p of bort) console.log(`pass ${p.datum} ${p.barn} (${p.id}), ${p.block.length} moment`);
if (KONTO && detalj) console.log(`klient Testbarn: ${detalj.bokningar.length} bokningar, ${detalj.bedomningar.length} bedömningar`);
if (!KOR) { console.log('Inget är ändrat. Lägg till --kor för att ta bort.'); process.exit(0); }

const mapp = path.join('.capai-ut', `sakerhetskopia-radering-${new Date().toISOString().replace(/[:.]/g, '-')}`);
fs.mkdirSync(mapp, { recursive: true });
const spara = (n, d) => fs.writeFileSync(path.join(mapp, n), JSON.stringify(d, null, 1));
spara('alla-pass.json', planer); spara('klienter.json', klienter); spara('statistik.json', await get('/admin/statistik'));
if (detalj) spara('testklient.json', detalj);
console.log(`säkerhetskopia: ${mapp}`);

for (const p of bort) await anrop('DELETE', `/admin/plan/${p.id}`, null, tok);
if (KONTO && detalj) {
  // gamla bokningar släpps inte av sig själva när en klient tas bort, så de avbokas först
  for (const b of detalj.bokningar) await anrop('POST', `/admin/klient/${TESTKLIENT}/avboka`, { v: b.v, slot: b.id, alla: true }, tok);
  await anrop('DELETE', `/admin/klient/${TESTKLIENT}`, null, tok);
}
const efter = await get('/admin/planer');
console.log(`klart: ${bort.length} pass borttagna, ${efter.planer.length} kvar (före ${planer.length})`);
