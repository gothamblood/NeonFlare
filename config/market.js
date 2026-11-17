/* Marketplace des plugins (project/market.html) -- source du catalogue et clé de
   confiance (spec/plugins/PLAN.md, décision V8).

   - catalogBase : dossier public qui contient index.json, index.json.sig et
     les dossiers Plugins/<Nom>/. Lu par raw.githubusercontent.com (CORS *,
     y compris sous file://). Contacté UNIQUEMENT à l'ouverture du Marketplace
     ou sur « Actualiser », jamais au démarrage (Loi 25).
   - publicKey : clé PUBLIQUE ECDSA P-256 (format JWK) de l'auteur du
     catalogue. La clé privée correspondante n'est dans aucun dépôt. Tant
     qu'elle vaut null, le Marketplace ne contacte rien et l'installation depuis
     le catalogue est désactivée : seuls les plugins déjà installés sont
     gérés.

   Remplacer publicKey par une autre clé = faire confiance à un autre
   catalogue : à ne faire que pour votre propre catalogue. */
window.NEONFLARE_MARKET = {
  catalogBase: "https://raw.githubusercontent.com/gothamblood/NeonFlare_Plugins/main/",
  // Clé de l'auteur du catalogue NeonFlare_Plugins (générée le 2026-11-13).
  publicKey: {"kty": "EC", "crv": "P-256", "x": "U5vRoLadf7zMkqCxV9TSRUQzgGaIWpW2_IvR-HSBhVc", "y": "RxEUeky8EdXSi4s_Irs1SBBtPwfWbQo_f2hNMwdrjsM"},
};
