#!/usr/bin/env node
// CAP AI gör administration åt Haris med SAMMA anrop som admin-appens knappar (Carl 15 dec: «när något görs ska alla
// notiser och allt skickas ut som om han hade gjort det via appen»). Servern (cap-api) skickar då notiser, sms-länkar och
// påminnelser precis som när Haris trycker själv. Ändra aldrig data direkt i databasen/KV och skicka inga egna notiser.
//
//   node tools/admin-api.mjs GET  /admin/klienter
//   node tools/admin-api.mjs GET  /admin/veckor
//   node tools/admin-api.mjs POST /admin/klient/<id>/boka '{"v":"2026-W51","slot":"<slot-id>","barnIds":["<id>"]}'
//   node tools/admin-api.mjs POST /admin/klient/<id>/avboka '{"v":"2026-W51","slot":"<slot-id>"}'
//
// Vilket anrop en knapp gör står i js/admin*.js (api.admin.get/post/put/del). Lösenordet läses ur ~/.secrets och skrivs
// aldrig ut. Bara vägar under /admin/ är tillåtna.
import fs from 'fs';
import os from 'os';
import path from 'path';

const BAS = process.env.CAP_API || 'https://cap-api.8bitcat.io';
const [metod = '', vagIn = '', kropp] = process.argv.slice(2);
// Git Bash på Windows gör om «/admin/x» till «C:/Program Files/Git/admin/x»: ta tillbaka API-vägen
const vag = vagIn.includes('/admin/') ? vagIn.slice(vagIn.indexOf('/admin/')) : vagIn;
const M = metod.toUpperCase();
if (!['GET', 'POST', 'PUT', 'DELETE'].includes(M) || !vag.startsWith('/admin/') || vag.includes('..')) {
  console.error('Användning: node tools/admin-api.mjs GET|POST|PUT|DELETE /admin/<väg> [\'<json>\']');
  process.exit(2);
}
if (/^\/admin\/(config\/admins|login)/.test(vag) && M !== 'GET') { console.error('Adminkonton och inloggning ändras inte härifrån.'); process.exit(2); }
let data;
if (kropp) { try { data = JSON.parse(kropp); } catch { console.error('Kroppen är inte giltig JSON.'); process.exit(2); } }

const losen = fs.readFileSync(path.join(os.homedir(), '.secrets', 'cap-admin-losen.txt'), 'utf8').trim();
const inl = await fetch(`${BAS}/admin/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ losen }), signal: AbortSignal.timeout(20000) });
const tok = (await inl.json().catch(() => ({}))).token;
if (!tok) { console.error(`Inloggningen som admin misslyckades (${inl.status}).`); process.exit(1); }

const r = await fetch(BAS + vag, {
  method: M,
  headers: { authorization: `Bearer ${tok}`, ...(data ? { 'content-type': 'application/json' } : {}) },
  body: data ? JSON.stringify(data) : undefined,
  signal: AbortSignal.timeout(30000),
});
const text = await r.text();
console.log(`${M} ${vag} → ${r.status}`);
if (process.env.CAP_UT_FIL) { fs.writeFileSync(process.env.CAP_UT_FIL, text); console.log(`Hela svaret sparat (${text.length} tecken).`); process.exit(r.ok ? 0 : 1); }
console.log(text.length > 20000 ? `${text.slice(0, 20000)}\n… (avkortat, ${text.length} tecken)` : text);
process.exit(r.ok ? 0 : 1);
