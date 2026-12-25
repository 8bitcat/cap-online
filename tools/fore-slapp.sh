#!/usr/bin/env bash
# Säkerhetskopia och återställningspunkt. KÖRS FÖRE VARJE PUBLICERING av övningsbanken (Haris 2026-12-25).
# Läser bara. Stannar med fel om något inte kan sparas, och då publiceras ingenting.
#   bash tools/fore-slapp.sh
set -euo pipefail
cd "$(dirname "$0")/.."
ROT="$PWD"; STAMP="$(date +%Y%m%d-%H%M)"; UT="$ROT/.capai-ut/fore-slapp-$STAMP"; mkdir -p "$UT"
cd server/cap-api
W() { env -u CLOUDFLARE_API_TOKEN npx wrangler "$@"; }
# 1. hela databasen, och en fil som lägger tillbaka den
W d1 execute cap-db --remote --json --command "SELECT k, v, e FROM kv ORDER BY k" > "$UT/kv.json"
# 2. databasens egen återställningspunkt (Cloudflare sparar 30 dagar)
W d1 time-travel info cap-db > "$UT/databaspunkt.txt"
# 3. serverprogrammet som är publicerat just nu
W deployments list > "$UT/server-version.txt"
cd "$ROT"
# 4. webbappen som är publicerad just nu, märkt i historiken
curl -fsS https://8bitcat.github.io/cap-online/version.json > "$UT/webb-version.json"
C="$(python -c 'import json,sys; print(json.load(open(sys.argv[1]))["commit"])' "$UT/webb-version.json")"
git tag "aterstallning-$STAMP" "$C"
node -e '
const fs=require("fs"),d=process.argv[1];
const r=JSON.parse(fs.readFileSync(d+"/kv.json"))[0].results, q=s=>"\x27"+String(s).replace(/\x27/g,"\x27\x27")+"\x27";
if(!r.length) throw new Error("databaskopian är tom");
fs.writeFileSync(d+"/aterstall.sql",["CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL, e INTEGER) WITHOUT ROWID;","DELETE FROM kv;",...r.map(x=>`INSERT INTO kv (k,v,e) VALUES (${q(x.k)},${q(x.v)},${x.e??"NULL"});`)].join("\n")+"\n");
console.log("databas: "+r.length+" poster");
' "$UT"
grep -qi bookmark "$UT/databaspunkt.txt"
echo "webbapp: $(cat "$UT/webb-version.json")"
echo "KLART: $UT och taggen aterstallning-$STAMP"
