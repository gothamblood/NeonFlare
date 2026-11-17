#!/usr/bin/env bash
# Plugins NeonFlare en ligne de commande -- voir scripts/plugins.py.
#
#   scripts/plugins.sh install ID            depuis le catalogue signé (config/market.js)
#   scripts/plugins.sh install FICHIER.zip   .zip téléchargé depuis le Marketplace
#   scripts/plugins.sh uninstall ID
#   scripts/plugins.sh scan [--prune]        inscrit les dossiers copiés à la main
#   scripts/plugins.sh list
#
# Besoin : python3 (aucune bibliothèque). Vérifie la signature du catalogue
# et l'empreinte de chaque fichier avant d'écrire quoi que ce soit ; le
# plugin arrive désactivé (à activer dans Plus -> Marketplace).
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec python3 "$here/plugins.py" "$@"
