#!/usr/bin/env python3
"""Plugins NeonFlare en ligne de commande (spec/plugins/PLAN.md, décision V6).

    scripts/plugins.sh install ID            télécharge ID depuis le catalogue signé (config/market.js)
    scripts/plugins.sh install FICHIER.zip   installe un .zip téléchargé depuis le Marketplace
    scripts/plugins.sh uninstall ID          retire plugins/ID/ et son entrée
    scripts/plugins.sh scan [--prune]        inscrit les dossiers copiés à la main
    scripts/plugins.sh list                  plugins inscrits + état du dossier

Mêmes règles que le Marketplace (assets/script/market.js) :
  - install : signature du catalogue (ECDSA P-256 / SHA-256, clé publique de
    config/market.js) puis taille + SHA-256 de CHAQUE fichier, AVANT toute
    écriture. Échec = rien n'est écrit, la raison est affichée.
  - Le plugin arrive toujours DÉSACTIVÉ (enabled: false) : on l'active dans
    le Marketplace (plus -> Marketplace).
  - Fichiers d'abord, config/plugins.js en dernier (une installation
    interrompue n'est jamais inscrite).
  - scan : un dossier copié à la main (plugins/<id>/manifest.json) est inscrit
    avec "source": "local" -- non vérifié, affiché comme tel dans le Marketplace.
  - Désinstaller ne touche pas aux données du navigateur (Marketplace › Supprimer
    les données).

Python 3.8+ seulement, aucune bibliothèque : la vérification ECDSA est faite
ici (clé publique, pas de secret en jeu)."""

import hashlib
import io
import json
import os
import re
import shutil
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONFIG = os.path.join(ROOT, "config", "plugins.js")
PLUGINS = os.path.join(ROOT, "plugins")

ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,39}$")
VERSION_RE = re.compile(r"^\d{1,4}\.\d{1,4}\.\d{1,4}$")
DIR_RE = re.compile(r"^Plugins/[A-Za-z0-9_-]{1,40}$")
FILE_RE = re.compile(r"^(?!.*\.\.)[A-Za-z0-9_][A-Za-z0-9_./-]{0,150}\.(js|css|svg|png|json|md|txt)$")
# Fichiers « natifs » (outils lancés dans un shell, ex. client NeonRelay) : seulement sous
# client/, scripts/ ou tools/, plus cert.pem, et seulement pour un plugin qui a la permission shell.
# Le navigateur ne les charge jamais (scripts/styles restent .js/.css).
NATIVE_RE = re.compile(r"^(?:(?:client|scripts|tools)/(?!.*\.\.)[A-Za-z0-9_][A-Za-z0-9_./-]{0,150}\.(?:py|sh|cnf|pem|js|css|svg|png|json|md|txt)|cert\.pem)$")
EXEC_RE = re.compile(r"\.(sh|py)$")
KEY_RE = re.compile(r"^[A-Za-z][A-Za-z0-9_-]{0,63}$")
HEX64_RE = re.compile(r"^[0-9a-f]{64}$")
MAX_FILE = 2 * 1024 * 1024
MAX_TOTAL = 5 * 1024 * 1024
MAX_FILES = 200

CONFIG_HEADER = ("/* Plugins installés -- écrit par le Marketplace (project/market.html) ou par\n"
                 "   scripts/plugins.sh. Format et règles : voir plugins/loader.js et\n"
                 "   spec/plugins/PLAN.md. Un plugin installé reste désactivé (enabled: false)\n"
                 "   tant que l'utilisateur ne l'active pas dans le Marketplace. */\n")


class Refused(Exception):
    pass


# ---------------------------------------------------------------- ECDSA P-256

_P = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff
_A = _P - 3
_B = 0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b
_N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551
_G = (0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296,
      0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5)


def _on_curve(pt):
    x, y = pt
    return 0 <= x < _P and 0 <= y < _P and (y * y - (x * x * x + _A * x + _B)) % _P == 0


def _add(p1, p2):
    if p1 is None:
        return p2
    if p2 is None:
        return p1
    (x1, y1), (x2, y2) = p1, p2
    if x1 == x2 and (y1 + y2) % _P == 0:
        return None
    if p1 == p2:
        lam = (3 * x1 * x1 + _A) * pow(2 * y1, -1, _P) % _P
    else:
        lam = (y2 - y1) * pow(x2 - x1, -1, _P) % _P
    x3 = (lam * lam - x1 - x2) % _P
    return (x3, (lam * (x1 - x3) - y1) % _P)


def _mul(k, pt):
    acc = None
    while k:
        if k & 1:
            acc = _add(acc, pt)
        pt = _add(pt, pt)
        k >>= 1
    return acc


def _b64url(s):
    import base64
    s = str(s)
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def verify_signature(message, sig_b64, jwk):
    """Signature brute r||s (64 octets, base64) comme WebCrypto."""
    import base64
    try:
        if not isinstance(jwk, dict) or jwk.get("kty") != "EC" or jwk.get("crv") != "P-256":
            return False
        q = (int.from_bytes(_b64url(jwk["x"]), "big"), int.from_bytes(_b64url(jwk["y"]), "big"))
        if not _on_curve(q):
            return False
        raw = base64.b64decode(str(sig_b64).strip(), validate=True)
        if len(raw) != 64:
            return False
        r, s = int.from_bytes(raw[:32], "big"), int.from_bytes(raw[32:], "big")
        if not (1 <= r < _N and 1 <= s < _N):
            return False
        e = int.from_bytes(hashlib.sha256(message).digest(), "big")
        w = pow(s, -1, _N)
        pt = _add(_mul(e * w % _N, _G), _mul(r * w % _N, q))
        return pt is not None and pt[0] % _N == r
    except Exception:  # noqa: BLE001 -- toute anomalie = signature refusée
        return False


# ---------------------------------------------------------------- règles

def cmp_version(a, b):
    pa = [int(x) for x in (str(a or "0.0.0").split(".") + ["0", "0"])[:3]]
    pb = [int(x) for x in (str(b or "0.0.0").split(".") + ["0", "0"])[:3]]
    return (pa > pb) - (pa < pb)


def _text(v):
    if isinstance(v, dict):
        return {"fr": str(v.get("fr") or v.get("en") or "")[:400], "en": str(v.get("en") or v.get("fr") or "")[:400]}
    return str(v or "")[:400]


def _strs(v):
    return [x for x in (v if isinstance(v, list) else []) if isinstance(x, str)][:50]


def manifest_from(e, source, available_files):
    """Entrée de config/plugins.js à partir d'un manifeste ou d'une entrée de
    catalogue. available_files = chemins présents (pour scripts/styles/icon)."""
    def bad(why):
        raise Refused("entrée refusée (%s) : %s" % (e.get("id") if isinstance(e, dict) else "?", why))
    if not isinstance(e, dict):
        bad("format")
    if not ID_RE.match(str(e.get("id", ""))):
        bad("id")
    if not VERSION_RE.match(str(e.get("version", ""))):
        bad("version")
    if e.get("minNeonFlare") not in (None, "") and not VERSION_RE.match(str(e["minNeonFlare"])):
        bad("minNeonFlare")
    scripts = e.get("scripts") if isinstance(e.get("scripts"), list) else []
    styles = e.get("styles") if isinstance(e.get("styles"), list) else []
    for s in scripts + styles:
        if not isinstance(s, str) or s not in available_files:
            bad("fichier manquant " + str(s))
    if any(not s.endswith(".js") for s in scripts) or any(not s.endswith(".css") for s in styles):
        bad("scripts/styles")
    icon = e.get("icon")
    if icon is not None and (icon not in available_files or not re.search(r"\.(svg|png)$", icon)):
        bad("icon")
    p = e.get("permissions") if isinstance(e.get("permissions"), dict) else {}
    dash = e.get("dashboard")
    m = {
        "id": e["id"],
        "version": e["version"],
        "minNeonFlare": e.get("minNeonFlare") or "",
        "name": _text(e.get("name") or e["id"]),
        "description": _text(e.get("description")),
        "enabled": False,
        "source": source,
        "permissions": {
            "shell": p.get("shell") is True,
            "network": _strs(p.get("network")),
            "vault": [k for k in _strs(p.get("vault")) if k.startswith("/")],
            "storage": [k for k in _strs(p.get("storage")) if k.startswith("/")],
            "grc": p.get("grc") is True,
        },
        "scripts": scripts,
        "styles": styles,
        "panels": [{"key": x["key"], "label": _text(x.get("label") or x["key"]), "wide": x.get("wide") is True}
                   for x in (e.get("panels") if isinstance(e.get("panels"), list) else [])
                   if isinstance(x, dict) and KEY_RE.match(str(x.get("key", "")))],
        "dashboard": ({"id": dash["id"], "name": str(dash.get("name") or e["id"])[:80], "visible": _strs(dash.get("visible"))}
                      if isinstance(dash, dict) and ID_RE.match(str(dash.get("id", ""))) else None),
    }
    if icon:
        m["icon"] = icon
    leg = e.get("legacySeenKey")
    if isinstance(leg, str) and re.match(r"^/settings\.html/[A-Za-z0-9_./-]{1,80}$", leg):
        m["legacySeenKey"] = leg
    return m


def validate_catalog_entry(e):
    """-> (manifest, {path: (sha256, size)}). Mêmes limites que market.js."""
    if not isinstance(e, dict) or not DIR_RE.match(str(e.get("dir", ""))):
        raise Refused("entrée refusée : dir")
    files = e.get("files")
    if not isinstance(files, list) or not files or len(files) > MAX_FILES:
        raise Refused("entrée refusée : files")
    out, total = {}, 0
    for f in files:
        path = f.get("path") if isinstance(f, dict) else None
        if not isinstance(path, str) or not (FILE_RE.match(path) or NATIVE_RE.match(path)) or path in out:
            raise Refused("entrée refusée : fichier %r" % path)
        if not HEX64_RE.match(str(f.get("sha256", ""))) or not isinstance(f.get("size"), int) or not 0 <= f["size"] <= MAX_FILE:
            raise Refused("entrée refusée : fichier %r" % path)
        out[path] = (f["sha256"], f["size"])
        total += f["size"]
    if total > MAX_TOTAL:
        raise Refused("entrée refusée : taille totale")
    manifest = manifest_from(e, "catalog", set(out))
    native = [x for x in out if not FILE_RE.match(x)]
    if native and not manifest["permissions"]["shell"]:
        raise Refused("entrée refusée : fichiers natifs %s sans la permission shell" % ", ".join(sorted(native)))
    return manifest, out


# ---------------------------------------------------------------- config

def read_config(path=CONFIG):
    with open(path, encoding="utf-8") as f:
        text = f.read()
    m = re.search(r"window\.NEONFLARE_PLUGINS\s*=\s*(\[[\s\S]*\])\s*;?\s*$", text)
    if not m:
        raise Refused("config/plugins.js illisible (modifié à la main ?) : rien n'a été écrit.")
    try:
        data = json.loads(m.group(1))
    except ValueError:
        raise Refused("config/plugins.js illisible (modifié à la main ?) : rien n'a été écrit.")
    if not isinstance(data, list):
        raise Refused("config/plugins.js illisible : rien n'a été écrit.")
    return data


def write_config(entries, path=CONFIG):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(CONFIG_HEADER + "window.NEONFLARE_PLUGINS = " + json.dumps(entries, ensure_ascii=False, indent=2) + ";\n")
    os.replace(tmp, path)


def read_public_key():
    with open(os.path.join(ROOT, "config", "market.js"), encoding="utf-8") as f:
        text = f.read()
    m = re.search(r'"?publicKey"?\s*:\s*(null|\{[^{}]*\})', text)
    if not m or m.group(1) == "null":
        return None
    try:
        return json.loads(m.group(1))
    except ValueError:
        return None


def read_catalog_base():
    """catalogBase de config/market.js : https seulement (http accepté pour 127.0.0.1 / localhost,
    utilisé par les tests)."""
    with open(os.path.join(ROOT, "config", "market.js"), encoding="utf-8") as f:
        m = re.search(r'"?catalogBase"?\s*:\s*"([^"]*)"', f.read())
    base = m.group(1) if m else ""
    u = urllib.parse.urlsplit(base)
    if not (u.scheme == "https" or (u.scheme == "http" and u.hostname in ("127.0.0.1", "localhost"))) or not u.netloc:
        return None
    return base if base.endswith("/") else base + "/"


def _fetch(url, limit):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "NeonFlare-plugins"}), timeout=30) as r:
            b = r.read(limit + 1)
    except (urllib.error.URLError, OSError, ValueError) as e:
        raise Refused("Téléchargement impossible (%s) : %s" % (url, getattr(e, "reason", e)))
    if len(b) > limit:
        raise Refused("Réponse trop grosse : %s" % url)
    return b


def fetch_from_catalog(plugin_id):
    """Télécharge le catalogue signé puis les fichiers du plugin et renvoie une archive .zip en
    mémoire, au même format que celle du Marketplace : install() refait TOUTES les vérifications
    (signature, entrée, tailles, SHA-256) avant d'écrire quoi que ce soit."""
    if not ID_RE.match(plugin_id):
        raise Refused("Identifiant de plugin invalide : %r" % plugin_id)
    base = read_catalog_base()
    if not base:
        raise Refused("Aucun catalogue https dans config/market.js (catalogBase).")
    jwk = read_public_key()
    if not jwk:
        raise Refused("Aucune clé publique dans config/market.js : impossible de vérifier un plugin.")
    raw = _fetch(base + "index.json", MAX_FILE)
    sig = _fetch(base + "index.json.sig", 4096)
    if not verify_signature(raw, sig.decode("ascii", "replace"), jwk):
        raise Refused("Signature du catalogue invalide : rien n'a été installé.")
    try:
        catalog = json.loads(raw.decode("utf-8"))
    except ValueError:
        raise Refused("Catalogue illisible.")
    entry = next((e for e in catalog.get("plugins", []) if isinstance(e, dict) and e.get("id") == plugin_id), None)
    if not entry:
        raise Refused("%r n'est pas dans le catalogue." % plugin_id)
    manifest, files = validate_catalog_entry(entry)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_STORED) as z:
        z.writestr("plugin.json", json.dumps({"id": manifest["id"], "version": manifest["version"]}))
        z.writestr("catalog/index.json", raw)
        z.writestr("catalog/index.json.sig", sig)
        for path, (sha, size) in files.items():
            b = _fetch(base + entry["dir"] + "/" + urllib.parse.quote(path), MAX_FILE)
            if len(b) != size or hashlib.sha256(b).hexdigest() != sha:
                raise Refused("Empreinte incorrecte pour %s : rien n'a été écrit." % path)
            z.writestr("plugins/%s/%s" % (manifest["id"], path), b)
    buf.seek(0)
    return buf


def core_version():
    try:
        with open(os.path.join(ROOT, "config", "version.js"), encoding="utf-8") as f:
            m = re.search(r'NEONFLARE_VERSION\s*=\s*"([0-9.]+)"', f.read())
        return m.group(1) if m else "0.0.0"
    except OSError:
        return "0.0.0"


# ---------------------------------------------------------------- commandes

def _safe_zip_name(name):
    return (name and not name.startswith("/") and "\\" not in name and ".." not in name.split("/")
            and not re.match(r"^[A-Za-z]:", name))


def install(zip_path, root=ROOT):
    global CONFIG, PLUGINS
    jwk = read_public_key()
    if not jwk:
        raise Refused("Aucune clé publique dans config/market.js : impossible de vérifier un plugin.")
    try:
        z = zipfile.ZipFile(zip_path)
    except (OSError, zipfile.BadZipFile) as e:
        raise Refused("Archive illisible : %s" % e)
    with z:
        members = {}
        total = 0
        for info in z.infolist():
            if info.is_dir():
                continue
            if not _safe_zip_name(info.filename):
                raise Refused("Chemin interdit dans l'archive : %r" % info.filename)
            if (info.external_attr >> 16) & 0o170000 == 0o120000:
                raise Refused("Lien symbolique interdit dans l'archive : %r" % info.filename)
            total += info.file_size
            if info.file_size > MAX_FILE + 1024 * 1024 or total > MAX_TOTAL + 2 * 1024 * 1024:
                raise Refused("Archive trop grosse.")
            members[info.filename] = info
        for need in ("plugin.json", "catalog/index.json", "catalog/index.json.sig"):
            if need not in members:
                raise Refused("Archive incomplète : %s manquant." % need)
        raw = z.read("catalog/index.json")
        sig = z.read("catalog/index.json.sig").decode("ascii", "replace")
        if not verify_signature(raw, sig, jwk):
            raise Refused("Signature du catalogue invalide : rien n'a été installé.")
        try:
            want = json.loads(z.read("plugin.json").decode("utf-8"))
            catalog = json.loads(raw.decode("utf-8"))
        except ValueError:
            raise Refused("plugin.json ou catalogue illisible.")
        entry = next((e for e in catalog.get("plugins", []) if isinstance(e, dict) and e.get("id") == want.get("id")), None)
        if not entry or entry.get("version") != want.get("version"):
            raise Refused("Le plugin %r %r n'est pas dans le catalogue signé." % (want.get("id"), want.get("version")))
        manifest, files = validate_catalog_entry(entry)
        if cmp_version(core_version(), manifest["minNeonFlare"] or "0.0.0") < 0:
            raise Refused("Requiert NeonFlare %s (installé : %s)." % (manifest["minNeonFlare"], core_version()))
        prefix = "plugins/%s/" % manifest["id"]
        extra = [n for n in members if n.startswith("plugins/") and n[len(prefix):] not in files]
        extra += [n for n in members if not n.startswith(("plugins/", "catalog/")) and n != "plugin.json"]
        if extra:
            raise Refused("Fichiers hors catalogue dans l'archive : %s" % ", ".join(sorted(extra)))
        data = {}
        for path, (sha, size) in files.items():
            name = prefix + path
            if name not in members:
                raise Refused("Fichier manquant dans l'archive : %s" % path)
            b = z.read(name)
            if len(b) != size or hashlib.sha256(b).hexdigest() != sha:
                raise Refused("Empreinte incorrecte pour %s : rien n'a été écrit." % path)
            data[path] = b

    config_path = os.path.join(root, "config", "plugins.js")
    plugins_dir = os.path.join(root, "plugins")
    entries = read_config(config_path)  # avant toute écriture : refus si illisible
    tmp = tempfile.mkdtemp(prefix="." + manifest["id"] + "-", dir=plugins_dir)
    try:
        for path, b in data.items():
            dst = os.path.join(tmp, *path.split("/"))
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            with open(dst, "wb") as f:
                f.write(b)
            os.chmod(dst, 0o755 if EXEC_RE.search(path) else 0o644)
            d = os.path.dirname(dst)
            while d != tmp:  # sous-dossiers (client/, tools/base/…)
                os.chmod(d, 0o755)
                d = os.path.dirname(d)
        os.chmod(tmp, 0o755)
        final = os.path.join(plugins_dir, manifest["id"])
        if os.path.isdir(final):
            shutil.rmtree(final)
        os.replace(tmp, final)
    except BaseException:
        shutil.rmtree(tmp, ignore_errors=True)
        raise
    idx = next((i for i, e in enumerate(entries) if isinstance(e, dict) and e.get("id") == manifest["id"]), None)
    if idx is None:
        entries.append(manifest)
    else:
        entries[idx] = manifest
    write_config(entries, config_path)
    return manifest


def uninstall(plugin_id, root=ROOT):
    if not ID_RE.match(plugin_id or ""):
        raise Refused("Identifiant invalide : %r" % plugin_id)
    config_path = os.path.join(root, "config", "plugins.js")
    entries = read_config(config_path)
    kept = [e for e in entries if not (isinstance(e, dict) and e.get("id") == plugin_id)]
    folder = os.path.join(root, "plugins", plugin_id)
    if len(kept) == len(entries) and not os.path.isdir(folder):
        raise Refused("Plugin %r inconnu." % plugin_id)
    write_config(kept, config_path)
    if os.path.isdir(folder):
        shutil.rmtree(folder)


def _folder_files(folder):
    out = set()
    for d, dirs, names in os.walk(folder):
        dirs[:] = [x for x in dirs if not x.startswith(".")]
        for n in names:
            out.add(os.path.relpath(os.path.join(d, n), folder).replace(os.sep, "/"))
    return out


def scan(prune=False, root=ROOT):
    """-> (ajoutés, manquants). Les dossiers déjà inscrits ne sont pas touchés."""
    config_path = os.path.join(root, "config", "plugins.js")
    plugins_dir = os.path.join(root, "plugins")
    entries = read_config(config_path)
    known = {e.get("id") for e in entries if isinstance(e, dict)}
    added, problems = [], []
    for name in sorted(os.listdir(plugins_dir)):
        folder = os.path.join(plugins_dir, name)
        if name.startswith(".") or not os.path.isdir(folder) or name in known:
            continue
        mpath = os.path.join(folder, "manifest.json")
        try:
            with open(mpath, encoding="utf-8") as f:
                raw = json.load(f)
            if raw.get("id") != name:
                raise Refused("l'id du manifeste (%r) doit être le nom du dossier" % raw.get("id"))
            entries.append(manifest_from(raw, "local", _folder_files(folder)))
            added.append(name)
        except (OSError, ValueError, Refused, AttributeError) as e:
            problems.append("%s : %s" % (name, e))
    missing = [e.get("id") for e in entries if isinstance(e, dict) and not os.path.isdir(os.path.join(plugins_dir, str(e.get("id"))))]
    if prune:
        entries = [e for e in entries if not (isinstance(e, dict) and e.get("id") in missing)]
    if added or (prune and missing):
        write_config(entries, config_path)
    return added, missing, problems


def main(argv):
    if len(argv) < 2 or argv[1] in ("-h", "--help", "help"):
        print(__doc__.split("\n\n")[0] + "\n\n" + __doc__.split("\n\n")[1])
        return 0
    cmd = argv[1]
    try:
        if cmd == "install" and len(argv) == 3:
            src = argv[2]
            if not os.path.isfile(src) and ID_RE.match(src):
                print("Téléchargement de %s depuis le catalogue signé…" % src)
                src = fetch_from_catalog(src)
            m = install(src)
            print("Installé : %s %s (désactivé). Activez-le dans NeonFlare : Plus -> Marketplace." % (m["id"], m["version"]))
        elif cmd == "uninstall" and len(argv) == 3:
            uninstall(argv[2])
            print("Désinstallé : %s. Ses données dans le navigateur sont conservées (Marketplace -> Supprimer les données)." % argv[2])
        elif cmd == "scan" and len(argv) in (2, 3) and (len(argv) == 2 or argv[2] == "--prune"):
            added, missing, problems = scan(prune=len(argv) == 3)
            for a in added:
                print("Inscrit (non vérifié, désactivé) : %s" % a)
            for m in missing:
                print(("Retiré de config/plugins.js (dossier absent) : %s" if len(argv) == 3 else
                       "Dossier manquant : %s (scan --prune pour retirer l'entrée)") % m)
            for p in problems:
                print("Ignoré : %s" % p, file=sys.stderr)
            if not (added or missing or problems):
                print("Rien à faire.")
        elif cmd == "list" and len(argv) == 2:
            entries = read_config()
            if not entries:
                print("Aucun plugin installé.")
            for e in entries:
                ok = os.path.isdir(os.path.join(PLUGINS, str(e.get("id"))))
                print("%-20s %-10s %-8s %s" % (e.get("id"), e.get("version"), e.get("source", "catalog"),
                                              "ok" if ok else "DOSSIER MANQUANT"))
        else:
            print("Usage : scripts/plugins.sh install ID|FICHIER.zip | uninstall ID | scan [--prune] | list", file=sys.stderr)
            return 2
    except Refused as e:
        print("Refusé : %s" % e, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
