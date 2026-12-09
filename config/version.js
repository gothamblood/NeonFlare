/* Single source of truth for the app version shown in Settings
   (project/settings.html, near the "Config About" card) --
   TODOFinition.txt #4. Plain <script src>, no build step, so it works
   under file:// same as everywhere else -- bump by hand on release. */
window.NEONFLARE_VERSION = "2.3.0"; // 2.3 : assistants « Command builder » pas-à-pas sur les pages d'outils (~25 outils, wizard rendu au-dessus de toute l'app via relais vers le top window) (2026-12-09) ; 2.2 : épinglage (pin) des panneaux du dashboard + pages d'outils rendues depuis config/tools (data-driven, tools-render.js) (2026-12-07) ; 2.1 : plugins avec outils de shell (fichiers natifs, remise sur signal) pour NeonRelay ; 2.0 : plugins + Marketplace, OSINT en plugin (2026-11-13)
