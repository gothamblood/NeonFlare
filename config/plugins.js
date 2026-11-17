/* Plugins installés dans cette copie de NeonFlare (spec/plugins/PLAN.md).

   Sous file://, une page ne peut pas lister un dossier : ce fichier est la
   SEULE source de vérité sur les plugins présents dans plugins/<id>/.
   Il est écrit par le Marketplace (Chrome/Edge/Brave, accès au dossier) ou par
   scripts/plugins.sh install <fichier.zip> : on ne l'édite pas à la main
   en temps normal.

   Loi 25 : un plugin listé ici reste DÉSACTIVÉ (enabled: false) tant que
   l'utilisateur ne l'active pas dans le Marketplace. Désactivé = aucun de ses
   fichiers n'est chargé. Le choix de l'utilisateur est gardé dans le
   navigateur (/settings.html/plugins) et l'emporte sur `enabled`.

   Une entrée (= le manifeste du plugin, recopié à l'installation) :
   {
     id: "osint",                         // [a-z0-9-], = nom du dossier plugins/<id>/
     version: "1.0.0",
     minNeonFlare: "2.0.0",
     name: { fr: "OSINT", en: "OSINT" },
     description: { fr: "…", en: "…" },
     enabled: false,                      // défaut ; toujours false à l'installation
     permissions: {
       shell: false,                      // accès aux shells (TtydCapture)
       network: [],                       // domaines contactés, sur action de l'utilisateur seulement
       vault: [],                         // clés de données chiffrées par le coffre
       grc: false,                        // ajout d'actifs / findings GRC
     },
     scripts: ["main.js"],                // relatifs à plugins/<id>/, chargés dans cet ordre
     styles: ["plugin.css"],
     panels: [                            // panneaux du Dashboard (clé = id du panneau)
       { key: "panelExemple", label: { fr: "Exemple", en: "Example" }, wide: false },
     ],
     dashboard: { id: "seed-exemple", name: "Exemple", visible: ["panelExemple"] }, // proposé à l'activation
   }
*/
window.NEONFLARE_PLUGINS = [];
