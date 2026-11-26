#!/usr/bin/env bash
# Installation de NeonFlare en une commande :
#
#   git clone https://github.com/gothamblood/NeonFlare neonflare && cd neonflare && scripts/install.sh
#
# Ce que fait le script, dans l'ordre :
#   1. installe ce qui manque parmi tmux et python3 (apt, dnf, pacman ou zypper) ;
#   2. installe ttyd 1.7.7 dans /usr/local/bin si ttyd est absent ou < 1.7 --
#      binaire officiel pour l'architecture de la machine, SHA-256 vérifié
#      contre les sommes inscrites ci-dessous (un binaire modifié est refusé) ;
#   3. démarre les shells du Dashboard (scripts/ttyd-shells.sh start) ;
#   4. ouvre index.html dans le navigateur.
# Sous WSL, l'étape 3 passe par scripts/wsl/ttyd-shells.sh run (bloquant :
# WSL arrête les shells dès que leur session se termine) et l'étape 4 ouvre
# le navigateur Windows.
#
# Rien n'est installé qui soit déjà présent ; relancer le script est sans
# risque. Options :
#   --no-shells   ne démarre pas les shells
#   --no-open     n'ouvre pas le navigateur
#   -h, --help    cette aide
#
# TTYD_DEST (env) change l'emplacement du binaire ttyd (défaut /usr/local/bin/ttyd).

set -euo pipefail

TTYD_VERSION="1.7.7"
TTYD_DEST="${TTYD_DEST:-/usr/local/bin/ttyd}"
# Sommes publiées avec la release (SHA256SUMS de tsl0922/ttyd 1.7.7).
declare -A TTYD_SHA256=(
  [x86_64]=8a217c968aba172e0dbf3f34447218dc015bc4d5e59bf51db2f2cd12b7be4f55
  [aarch64]=b38acadd89d1d396a0f5649aa52c539edbad07f4bc7348b27b4f4b7219dd4165
  [i686]=93e112e19c9c0dcc717e98bdba0f43fc50f0c74ae1ba5b572772c507654ed19c
  [armhf]=8240c8438b68d3b10b0e1a4e7c914d70fca6a7606b516f40bf40adfa1044d801
  [arm]=05eac1223914f18c65898d72c8d14e76bbb5435f7762c6dc7f16f041994a8109
)

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(dirname "$SCRIPT_DIR")"

START_SHELLS=1
OPEN_BROWSER=1
for arg in "$@"; do
  case "$arg" in
    --no-shells) START_SHELLS=0 ;;
    --no-open) OPEN_BROWSER=0 ;;
    -h|--help) sed -n '2,23p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "option inconnue : $arg (voir --help)" >&2; exit 2 ;;
  esac
done

if [ -t 1 ]; then C='\033[36m'; G='\033[32m'; R='\033[31m'; N='\033[0m'; else C=''; G=''; R=''; N=''; fi
step() { printf "${C}==>${N} %s\n" "$*"; }
ok()   { printf "${G} ✓${N}  %s\n" "$*"; }
die()  { printf "${R} ✗${N}  %s\n" "$*" >&2; exit 1; }

IS_WSL=0
case "$(cat /proc/sys/kernel/osrelease 2>/dev/null || true)" in
  *[Mm]icrosoft*|*WSL*) IS_WSL=1 ;;
esac

if [ "$(id -u)" -eq 0 ]; then
  SUDO=""
elif command -v sudo >/dev/null 2>&1; then
  SUDO="sudo"
else
  die "sudo introuvable : relance ce script en root."
fi

# ---------------------------------------------------------------- 1. paquets
pkg_install() {
  if command -v apt-get >/dev/null 2>&1; then
    $SUDO apt-get update -qq
    $SUDO apt-get install -y -qq "$@"
  elif command -v dnf >/dev/null 2>&1; then
    $SUDO dnf install -y -q "$@"
  elif command -v pacman >/dev/null 2>&1; then
    $SUDO pacman -S --needed --noconfirm "${@/python3/python}"
  elif command -v zypper >/dev/null 2>&1; then
    $SUDO zypper --non-interactive install "$@"
  else
    die "gestionnaire de paquets non reconnu -- installe à la main : $*"
  fi
}

step "Dépendances"
missing=()
for bin in tmux python3; do
  command -v "$bin" >/dev/null 2>&1 || missing+=("$bin")
done
if ! command -v curl >/dev/null 2>&1 && ! command -v wget >/dev/null 2>&1; then
  missing+=(curl)
fi
if [ ${#missing[@]} -gt 0 ]; then
  pkg_install "${missing[@]}"
  ok "installé : ${missing[*]}"
else
  ok "tmux et python3 déjà présents"
fi

# ------------------------------------------------------------------ 2. ttyd
ttyd_ok() {
  local bin="$1" ver
  [ -x "$bin" ] || bin="$(command -v "$bin" 2>/dev/null || true)"
  [ -n "$bin" ] && [ -x "$bin" ] || return 1
  ver="$("$bin" --version 2>/dev/null | grep -oE '[0-9]+\.[0-9]+' | head -n1 || true)"
  case "$ver" in
    ''|0.*|1.[0-6]) return 1 ;;
  esac
  printf '%s' "$ver"
}

step "ttyd"
if ver="$(ttyd_ok "$TTYD_DEST")" || { [ "$TTYD_DEST" = /usr/local/bin/ttyd ] && ver="$(ttyd_ok ttyd)"; }; then
  ok "ttyd $ver déjà présent"
else
  case "$(uname -m)" in
    x86_64|amd64)  arch=x86_64 ;;
    aarch64|arm64) arch=aarch64 ;;
    i?86)          arch=i686 ;;
    armv7*)        arch=armhf ;;
    armv6*)        arch=arm ;;
    *) die "architecture $(uname -m) non prise en charge -- installe ttyd ≥ 1.7 depuis https://github.com/tsl0922/ttyd/releases" ;;
  esac
  url="https://github.com/tsl0922/ttyd/releases/download/$TTYD_VERSION/ttyd.$arch"
  tmp="$(mktemp)"
  trap 'rm -f "$tmp"' EXIT
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL -o "$tmp" "$url" || die "téléchargement impossible : $url"
  else
    wget -qO "$tmp" "$url" || die "téléchargement impossible : $url"
  fi
  sum="$(sha256sum "$tmp" | cut -d' ' -f1)"
  [ "$sum" = "${TTYD_SHA256[$arch]}" ] || die "empreinte SHA-256 inattendue pour ttyd.$arch -- binaire refusé, rien n'a été installé."
  $SUDO install -m 0755 "$tmp" "$TTYD_DEST"
  ok "ttyd $TTYD_VERSION ($arch) installé dans $TTYD_DEST -- empreinte vérifiée"
fi

# ---------------------------------------------------------- 3-4. lancement
open_site() {
  [ "$OPEN_BROWSER" -eq 1 ] || return 0
  if [ "$IS_WSL" -eq 1 ] && command -v explorer.exe >/dev/null 2>&1; then
    explorer.exe "$(wslpath -w "$REPO_ROOT/index.html")" >/dev/null 2>&1 || true
  elif command -v xdg-open >/dev/null 2>&1 && [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
    xdg-open "$REPO_ROOT/index.html" >/dev/null 2>&1 &
  else
    ok "ouvre dans ton navigateur : $REPO_ROOT/index.html"
    return 0
  fi
  ok "NeonFlare ouvert dans le navigateur"
}

printf "\n${G}NeonFlare est installé.${N}\n\n"

# Chemin du dépôt tel que l'utilisateur le tape depuis son dossier courant.
REL="$(realpath --relative-to="$PWD" "$REPO_ROOT" 2>/dev/null || printf '%s' "$REPO_ROOT")"
case "$REL" in ../*) REL="$REPO_ROOT" ;; esac

if [ "$START_SHELLS" -eq 0 ]; then
  open_site
  if [ "$IS_WSL" -eq 1 ]; then
    echo "Démarrer les shells plus tard : scripts\\wsl\\start-shells.cmd (depuis Windows) ou $REL/scripts/wsl/ttyd-shells.sh run"
  else
    echo "Démarrer les shells plus tard : $REL/scripts/ttyd-shells.sh start"
  fi
  exit 0
fi

if [ "$IS_WSL" -eq 1 ]; then
  step "Shells (WSL) -- garde ce terminal ouvert, Ctrl+C pour arrêter"
  open_site
  exec "$SCRIPT_DIR/wsl/ttyd-shells.sh" run
fi

step "Shells"
"$SCRIPT_DIR/ttyd-shells.sh" start
open_site
cat <<EOF

Gérer les shells :
  $REL/scripts/ttyd-shells.sh start
  $REL/scripts/ttyd-shells.sh status
  $REL/scripts/ttyd-shells.sh stop
EOF
