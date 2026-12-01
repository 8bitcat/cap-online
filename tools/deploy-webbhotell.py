"""Publicerar webbappen på https://app.completeathletic.se/ (Serverdrift, FTPS), för Android och dator.

    python tools/deploy-webbhotell.py          # laddar upp det som ändrats sedan förra gången
    python tools/deploy-webbhotell.py --alla   # laddar upp allt

Samma filer som GitHub Pages (artifact-dist.py --pages, versionsstämplade med commit), plus en .htaccess.
Inloggningen läses från C:/Users/palss/.secrets/cap-serverdrift.txt (server=, user=, password=), skrivs aldrig ut.
FTP-kontots rotmapp är subdomänens webbmapp.

Servern har en lista över skriptets filer (.cap-filer.json med sha1). Bara ändrade filer laddas upp.
index.html, sw.js, manifest.json och version.json laddas upp sist, så att ingen telefon hämtar en halv version.
Filer som försvunnit ur bygget tas bort. Filer som skriptet inte själv laddat upp (t.ex. .well-known för
certifikatet) rörs aldrig. Körs av release.py vid varje släpp, efter GitHub Pages (Carl 2026-12-01).
"""
import ftplib
import hashlib
import importlib.util
import io
import json
import re
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SECRET = Path("C:/Users/palss/.secrets/cap-serverdrift.txt")
URL = "https://app.completeathletic.se/"
LISTA = ".cap-filer.json"
SIST = ("manifest.json", "sw.js", "index.html", "version.json")

_spec = importlib.util.spec_from_file_location("artifact_dist", Path(__file__).resolve().parent / "artifact-dist.py")
_mod = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_mod)
build = _mod.build

HTACCESS = """# skrivs av tools/deploy-webbhotell.py — ändra där, inte här
DirectoryIndex index.html
Options -Indexes
AddType application/manifest+json .webmanifest
AddType text/javascript .js

RewriteEngine On
RewriteCond %{HTTPS} !=on
RewriteCond %{REQUEST_URI} !^/\\.well-known/
RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]

# sidan, service workern och versionen hämtas alltid färska; js/css är stämplade med ?v=<commit>
<FilesMatch "^(index\\.html|sw\\.js|manifest\\.json|version\\.json)$">
  Header set Cache-Control "no-cache"
</FilesMatch>
<FilesMatch "^\\.cap-filer\\.json$">
  Require all denied
</FilesMatch>
"""


def sh(*cmd):
    r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode:
        sys.exit(f"fel: {' '.join(cmd)}\n{r.stdout}\n{r.stderr}")
    return r.stdout.strip()


def inloggning():
    rader = SECRET.read_text(encoding="utf-8").splitlines()
    c = dict(r.split("=", 1) for r in rader if "=" in r and not r.lstrip().startswith("#"))
    return c["server"].strip(), c["user"].strip(), c["password"].strip()


def ansluta():
    server, user, losen = inloggning()
    for forsok in range(3):
        try:
            f = ftplib.FTP_TLS(server, timeout=60)
            f.login(user, losen)
            f.prot_p()
            return f
        except (ftplib.all_errors) as e:
            if forsok == 2:
                sys.exit(f"kunde inte logga in på {server}: {type(e).__name__}")
            time.sleep(3)


def sha1(p):
    return hashlib.sha1(p.read_bytes()).hexdigest()


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    alla = "--alla" in sys.argv
    version = re.search(r"'([\d.]+)'", (ROOT / "js" / "version.js").read_text(encoding="utf-8")).group(1)
    commit = sh("git", "rev-parse", "--short", "HEAD")
    with tempfile.TemporaryDirectory() as tmp:
        out = build(Path(tmp) / "site", pages=True, stamp=commit)
        (out / "version.json").write_text(json.dumps({"version": version, "commit": commit}), encoding="utf-8")
        (out / ".htaccess").write_text(HTACCESS, encoding="utf-8", newline="\n")
        ny = {x.relative_to(out).as_posix(): sha1(x) for x in sorted(out.rglob("*")) if x.is_file()}

        f = ansluta()
        gammal = {}
        if not alla:
            buf = io.BytesIO()
            try:
                f.retrbinary(f"RETR {LISTA}", buf.write)
                gammal = json.loads(buf.getvalue().decode("utf-8"))
            except ftplib.error_perm:
                gammal = {}
        andrade = [p for p, h in ny.items() if gammal.get(p) != h]
        fore = [p for p in andrade if p not in SIST]
        sist = [p for p in SIST if p in andrade]
        bort = [p for p in gammal if p not in ny]

        mappar = set()
        def mapp(p):
            delar = p.split("/")[:-1]
            for i in range(1, len(delar) + 1):
                d = "/".join(delar[:i])
                if d not in mappar:
                    try:
                        f.mkd(d)
                    except ftplib.error_perm:
                        pass  # finns redan
                    mappar.add(d)

        def upp(p):
            nonlocal f
            mapp(p)
            for forsok in range(3):
                try:
                    with open(out / p, "rb") as fil:
                        f.storbinary(f"STOR {p}", fil)
                    return
                except ftplib.all_errors as e:
                    if forsok == 2:
                        sys.exit(f"uppladdningen av {p} misslyckades: {type(e).__name__}: {e}")
                    try:
                        f.close()
                    except Exception:
                        pass
                    f = ansluta()

        storlek = sum((out / p).stat().st_size for p in andrade)
        print(f"laddar upp {len(andrade)} av {len(ny)} filer ({storlek / 1_000_000:.1f} MB), tar bort {len(bort)}")
        for p in fore + sist:
            upp(p)
        for p in bort:
            try:
                f.delete(p)
            except ftplib.error_perm:
                pass
        f.storbinary(f"STOR {LISTA}", io.BytesIO(json.dumps(ny, indent=0, sort_keys=True).encode("utf-8")))
        f.quit()

    # kontroll: rätt version live
    for _ in range(5):
        try:
            req = urllib.request.Request(URL + f"version.json?t={int(time.time())}", headers={"User-Agent": "cap-release"})
            live = json.loads(urllib.request.urlopen(req, timeout=15).read().decode("utf-8"))
            if live.get("commit") == commit:
                print(f"live: {URL} v{version} ({commit})")
                return
        except Exception:
            pass
        time.sleep(3)
    sys.exit(f"uppladdat, men {URL}version.json visar inte {commit} än")


if __name__ == "__main__":
    main()
