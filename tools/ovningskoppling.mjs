// Lägger in Haris beslutade övningar (tools/ovningskoppling.json) i banken och kopplar gamla moment till dem. Bara
// övnings-id sätts i passen; rubriker, beskrivningar, bedömningar och inspelningar rörs inte.
//   node tools/ovningskoppling.mjs              visar vad som skulle göras (ändrar inget)
//   node tools/ovningskoppling.mjs --kor        gör det. KÖR ALDRIG mot riktiga pass utan Haris godkännande.
// CAP_API och CAP_LOSEN för testserver. Ångra: POST /admin/ovningsbank/koppla/angra {angraId}.
import fs from 'fs'; import os from 'os'; import path from 'path';
const BAS = process.env.CAP_API || 'https://cap-api.8bitcat.io', KOR = process.argv.includes('--kor');
const las = f => JSON.parse(fs.readFileSync(new URL(f, import.meta.url), 'utf8'));
const losen = process.env.CAP_LOSEN || fs.readFileSync(path.join(os.homedir(), '.secrets', 'cap-admin-losen.txt'), 'utf8').trim();
const anrop = async (m, v, d, tok) => { const r = await fetch(BAS + v, { method: m, headers: { 'content-type': 'application/json', ...(tok ? { authorization: `Bearer ${tok}` } : {}) }, body: d ? JSON.stringify(d) : undefined }); const j = await r.json(); if (!r.ok) throw new Error(`${m} ${v} → ${r.status} ${j.fel || ''}`); return j; };
const tok = (await anrop('POST', '/admin/login', { losen })).token;
const val = las('./ovningskoppling.json').ovningar, grund = las('../data/ovningsbank.json').ovningar;
const norm = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim().replace(/[.\s]+$/, '');
const idFor = new Map(val.flatMap(o => [o.namn, ...o.alias].map(n => [norm(n), o.id])));
const bank = (await anrop('GET', '/admin/ovningsbank', null, tok)).ovningar;
for (const o of val) {
  const fore = bank[o.id] || grund.find(x => x.id === o.id) || { egen: true, kalla: 'Från ett pass' };
  const en = (flera, ett) => fore[flera] || (fore[ett] ? [fore[ett]] : []);
  console.log(`övning ${o.namn} (${o.id})${o.alias.length ? `, även: ${o.alias.join(', ')}` : ''}`);
  if (KOR) await anrop('PUT', `/admin/ovningsbank/${o.id}`, { ...fore, namn: o.namn, alias: o.alias, typer: en('typer', 'typ'), faser: en('faser', 'fas'), nivor: en('nivor', 'niva'), positioner: en('positioner', 'position'), ytor: en('ytor', 'yta') }, tok);
}
const { okopplade } = await anrop('GET', '/admin/ovningsbank/anvandning', null, tok);
const kopplingar = okopplade.flatMap(g => g.moment.map(m => ({ planId: m.planId, blockId: m.blockId, ovningId: idFor.get(norm(g.namn)) }))).filter(k => k.ovningId);
console.log(`moment att koppla: ${kopplingar.length}`);
if (KOR && kopplingar.length) { const r = await anrop('POST', '/admin/ovningsbank/koppla', { kopplingar }, tok); console.log(`kopplade ${r.antal}. Ångra med angraId ${r.angraId}`); }
