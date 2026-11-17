/* Multi-dashboard registry, shared between project/dashboard.html (the
   dashboard switcher) and project/settings.html (one "Sections du
   Dashboard" card per dashboard) -- no backend, everything lives in
   localStorage like the rest of the site's config.

   The "default" dashboard doesn't need an entry in the registry to
   exist (so a fresh localStorage still shows exactly the one dashboard
   that existed before this feature) -- getDashboards() falls back to
   DEFAULT_DASHBOARD's name when there's no "default" entry. Renaming it
   just adds one, same as any other dashboard. Its hidden sections stay
   under the original, unprefixed key so upgrading doesn't reset
   anyone's existing toggles. */

const DASHBOARDS_KEY = "/settings.html/dashboards";
const DEFAULT_DASHBOARD = { id: "default", name: "Dashboard" };

// Single source of truth for which panels/widgets "Sections du Dashboard"
// (Settings) and the in-dashboard "☰ Panneaux" picker (dashboard.html)
// both toggle -- `key` must match the panel's own `id` (or, for
// grcHeaderStatus, the header widget's id) so setDashboardSectionVisible()
// below can add/remove .dash-section-off on the right element either way.
// `label` is the French fallback ; `i18nKey` (added 2026-09-11, same
// sweep as dashboard.html's own panel titles) is preferred via
// dashSectionLabel() below wherever this list is displayed.
const DASHBOARD_SECTIONS = [
  { key: "panelShells", label: "Shells", i18nKey: "dash.panel.shells" },
  { key: "panelFs", label: "Explorateur", i18nKey: "dash.panel.explorer" },
  { key: "panelNetwork", label: "Réseau", i18nKey: "dash.panel.network" },
  { key: "panelTools", label: "Outils", i18nKey: "dash.panel.tools" },
  { key: "panelDevSecOps", label: "DevSecOps", i18nKey: "dash.panel.devsecops" },
  { key: "panelWebsite", label: "Website", i18nKey: "dash.panel.website" },
  { key: "panelLog", label: "System log", i18nKey: "dash.panel.systemLog" },
  { key: "panelGrc", label: "Couverture GRC (panneau)", i18nKey: "dash.panel.grcPanel" },
  { key: "grcHeaderStatus", label: "Couverture GRC (en-tête)", i18nKey: "dash.panel.grcHeader" },
  { key: "panelUpcomingReviews", label: "Prochaines revues", i18nKey: "dash.panel.upcomingReviews" },
  // Les 5 panneaux OSINT sont devenus un plugin le 2026-11-13 (Plus ›
  // Marketplace) : ils s'ajoutent ci-dessous quand le plugin est activé.
];

// Panneaux des plugins ACTIVÉS (plugins/loader.js, chargé avant ce
// fichier) : ajoutés en fin de liste, label { fr, en }. Un plugin
// désactivé n'apporte aucune section (son panneau n'existe pas).
if (typeof window.NeonFlarePlugins === "object" && window.NeonFlarePlugins) {
  window.NeonFlarePlugins.dashboardSections().forEach((s) => {
    if (!DASHBOARD_SECTIONS.some((c) => c.key === s.key)) DASHBOARD_SECTIONS.push(s);
  });
}

// Guarded on `grcT` (dashboards.js is loaded on index.html, dashboard.html
// and settings.html -- all three already load i18n.js too, but this
// keeps the fallback explicit rather than assuming it).
function dashSectionLabel(section) {
  if (section.label && typeof section.label === "object") {
    const lang = typeof getSavedLang === "function" ? getSavedLang() : "fr";
    return section.label[lang] || section.label.fr || section.key;
  }
  return (section.i18nKey && typeof grcT === "function") ? grcT(section.i18nKey) : section.label;
}

function getRawExtraDashboards() {
  try {
    return JSON.parse(localStorage.getItem(DASHBOARDS_KEY) || "[]");
  } catch (e) {
    return [];
  }
}

// Tableau proposé par un plugin installé mais DÉSACTIVÉ : masqué des listes
// (menu latéral, ☰ Dashboards, Paramètres) sans être supprimé -- désactiver
// ne supprime rien ; il revient tel quel à la réactivation. Les écritures
// passent toujours par getRawExtraDashboards(), qui le garde.
function disabledPluginDashboardIds() {
  const P = window.NeonFlarePlugins;
  if (typeof P !== "object" || !P) return [];
  try {
    return P.list().filter((p) => p.dashboard && p.dashboard.id && !p.enabled).map((p) => p.dashboard.id);
  } catch (e) {
    return [];
  }
}

function getDashboards() {
  const raw = getRawExtraDashboards();
  const defaultOverride = raw.find((d) => d.id === "default");
  const off = disabledPluginDashboardIds();
  const others = raw.filter((d) => d.id !== "default" && off.indexOf(d.id) === -1);
  return [defaultOverride ? { id: "default", name: defaultOverride.name } : DEFAULT_DASHBOARD, ...others];
}

function saveExtraDashboards(list) {
  localStorage.setItem(DASHBOARDS_KEY, JSON.stringify(list));
}

// Both dashboard.html (its own "☰ Dashboards" switcher) and settings.html
// (the per-dashboard cards) can add/remove/rename dashboards while
// embedded in index.html's iframe -- the sidebar's own list of
// dashboards only reads this registry on load, so it needs telling
// whenever it changes.
function notifyDashboardsChanged() {
  if (window.top !== window.self) {
    window.top.postMessage({ type: "dashboards-change" }, "*");
  }
}

// Un tableau créé par l'utilisateur (« ☰ Dashboards › + », ou Paramètres)
// part VIDE depuis 2026-11-10 : toutes les sections masquées, on choisit
// ensuite ses panneaux par « ☰ Panneaux ». (Avant : tout affiché, ce qui
// devenait trop chargé avec l'arrivée des panneaux OSINT.) Les tableaux
// préconstruits (NEW_USER_DASHBOARDS, tableau proposé par un plugin)
// gardent leur propre liste.
function addDashboard(name) {
  const id = "dash-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const raw = getRawExtraDashboards();
  raw.push({ id, name });
  saveExtraDashboards(raw);
  localStorage.setItem(hiddenSectionsKey(id), JSON.stringify(DASHBOARD_SECTIONS.map((s) => s.key)));
  notifyDashboardsChanged();
  return id;
}

function removeDashboard(id) {
  if (id === "default") return;
  const raw = getRawExtraDashboards().filter((d) => d.id !== id);
  saveExtraDashboards(raw);
  localStorage.removeItem(hiddenSectionsKey(id));
  notifyDashboardsChanged();
}

function renameDashboard(id, name) {
  const trimmed = (name || "").trim();
  if (!trimmed) return;
  const raw = getRawExtraDashboards().filter((d) => d.id !== id);
  raw.push({ id, name: trimmed });
  saveExtraDashboards(raw);
  notifyDashboardsChanged();
}

function getDashboard(id) {
  return getDashboards().find((d) => d.id === id) || DEFAULT_DASHBOARD;
}

function hiddenSectionsKey(dashboardId) {
  return dashboardId === "default"
    ? "/settings.html/hiddenDashboardSections"
    : "/settings.html/hiddenDashboardSections/" + dashboardId;
}

// A brand-new "default" dashboard (nothing saved yet -- the getItem
// below is genuinely null, not just an empty array) starts with only
// Shells + Tools visible, so a first-time user isn't greeted by every
// panel at once. Shells manages its own show/hide separately (empty vs.
// has an open terminal, see dash-panel-shells.hidden in dashboard.html)
// so it doesn't need listing here -- only the panels that DASHBOARD_
// SECTIONS actually toggles need to start hidden. Any other dashboard
// (created later via Multi-Dashboard) still starts with everything
// visible, same as before. The instant a user touches any toggle for
// "default", this seed is gone for good -- the saved array becomes the
// only source of truth from then on, same lazy-migration pattern as the
// rest of this file.
const DEFAULT_DASHBOARD_HIDDEN_SECTIONS = ["panelFs", "panelNetwork", "panelDevSecOps", "panelWebsite", "panelLog", "panelGrc", "grcHeaderStatus", "panelUpcomingReviews"];

/* Tableaux de bord préconstruits d'un NOUVEL utilisateur (2026-09-23).
   Un nouveau venu reçoit 4 tableaux au lieu d'un seul :
     Dashboard           Réseau + System log              (id "default")
     Système d'attaque   Shells (un Bash déjà ouvert) + Outils
     File Explorer       Explorateur
     GRC & Website       Couverture GRC (panneau, en-tête), Prochaines
                         revues, Website
   (Le tableau « OSINT », ajouté le 2026-11-04, n'est plus créé ici depuis
   que l'OSINT est un plugin, 2026-11-13 : le Marketplace le propose à
   l'activation du plugin. Un tableau « seed-osint » déjà enregistré reste
   en place ; masqué des listes quand le plugin est installé mais désactivé
   (disabledPluginDashboardIds), vide si le plugin n'est pas installé.)
   Tout panneau non cité (ex. DevSecOps) est masqué, et reste activable
   par « ☰ Panneaux » ou Paramètres > Sections du Dashboard.

   « Nouveau » = visite guidée jamais terminée ET aucun tableau ni aucun
   choix de panneaux enregistré : un utilisateur existant garde
   exactement sa configuration (son tableau par défaut garde le seed
   historique DEFAULT_DASHBOARD_HIDDEN_SECTIONS ci-dessus). Les tableaux
   sont ÉCRITS dès le premier chargement (pas calculés à la volée) : ils
   survivent ainsi à la fin de la visite guidée, qui pose
   ONBOARDING_DONE_KEY, et se renomment / suppriment comme les autres. */
const NEW_USER_DASHBOARDS = [
  { id: "default", name: "Dashboard", visible: ["panelNetwork", "panelLog"] },
  { id: "seed-attaque", name: "Système d’attaque", visible: ["panelShells", "panelTools"] },
  { id: "seed-explorer", name: "File Explorer", visible: ["panelFs"] },
  { id: "seed-grc-website", name: "GRC & Website", visible: ["panelGrc", "grcHeaderStatus", "panelUpcomingReviews", "panelWebsite"] },
];
const _NEW_USER_ONBOARDING_KEY = "/settings.html/onboardingDone";
const NEW_USER_OPEN_SHELLS_KEY = "/index.html/openShells"; // = shells-host.js OPEN_SHELLS_STORAGE_KEY

function isNewDashboardUser() {
  try {
    return localStorage.getItem(_NEW_USER_ONBOARDING_KEY) === null &&
      localStorage.getItem(DASHBOARDS_KEY) === null &&
      localStorage.getItem(hiddenSectionsKey("default")) === null;
  } catch (e) {
    return false;
  }
}

function seedNewUserDashboards() {
  if (!isNewDashboardUser()) return false;
  const all = DASHBOARD_SECTIONS.map((s) => s.key);
  try {
    NEW_USER_DASHBOARDS.forEach((d) => {
      const hidden = all.filter((k) => d.visible.indexOf(k) === -1);
      localStorage.setItem(hiddenSectionsKey(d.id), JSON.stringify(hidden));
    });
    // Le tableau "default" garde son nom intégré (traduit dans la barre
    // latérale) : seuls les trois autres entrent dans le registre.
    saveExtraDashboards(NEW_USER_DASHBOARDS.filter((d) => d.id !== "default").map((d) => ({ id: d.id, name: d.name })));
    // Un Bash déjà ouvert (slot 1) : shells-host.js le restaure au
    // chargement (restoreOpenShells) et il s'affiche dans « Système
    // d'attaque », le seul tableau qui montre Shells. Si ttyd n'est pas
    // lancé, shells-host.js affiche un avertissement temporaire.
    if (localStorage.getItem(NEW_USER_OPEN_SHELLS_KEY) === null) {
      localStorage.setItem(NEW_USER_OPEN_SHELLS_KEY, JSON.stringify([{ type: "bash", slot: 1, title: "" }]));
    }
  } catch (e) {
    return false; // stockage bloqué : on reste sur le tableau unique historique
  }
  return true;
}

function getHiddenDashboardSections(dashboardId) {
  try {
    const raw = localStorage.getItem(hiddenSectionsKey(dashboardId));
    if (raw === null) return dashboardId === "default" ? DEFAULT_DASHBOARD_HIDDEN_SECTIONS : [];
    return JSON.parse(raw);
  } catch (e) {
    return [];
  }
}

function setDashboardSectionVisible(dashboardId, key, visible) {
  let hidden = getHiddenDashboardSections(dashboardId);
  hidden = hidden.filter((k) => k !== key);
  if (!visible) hidden.push(key);
  localStorage.setItem(hiddenSectionsKey(dashboardId), JSON.stringify(hidden));
}

/* Ancienne migration du tableau « OSINT » (migrateOsintDashboard /
   osintMigrationAfterImport, 2026-11-04) : retirée le 2026-11-13 avec le
   passage de l'OSINT en plugin. La migration générique ci-dessous la
   remplace ; elle reprend /settings.html/osintPanelsMigrated (legacySeenKey
   du manifeste OSINT) pour garder les choix d'affichage existants. */

/* Panneaux des plugins (spec/plugins/PLAN.md). Même problème que l'OSINT
   ci-dessus : un tableau enregistré ne liste que ses sections MASQUÉES,
   donc le panneau d'un plugin qu'on vient d'activer s'afficherait sur
   chaque tableau. La première fois qu'un panneau de plugin activé est vu
   (PLUGIN_PANELS_SEEN_KEY = { "<plugin>": ["panelX", …] }), il est masqué
   partout, sauf sur le tableau proposé par ce plugin s'il existe déjà.
   Désactiver puis réactiver ne le re-masque pas : il est déjà « vu ». */
const PLUGIN_PANELS_SEEN_KEY = "/settings.html/pluginPanelsSeen";

function _readPluginPanelsSeen() {
  try {
    const s = JSON.parse(localStorage.getItem(PLUGIN_PANELS_SEEN_KEY) || "{}");
    return s && typeof s === "object" && !Array.isArray(s) ? s : {};
  } catch (e) {
    return {};
  }
}

function migratePluginPanels(justSeeded) {
  if (typeof window.NeonFlarePlugins !== "object" || !window.NeonFlarePlugins) return;
  try {
    const seen = _readPluginPanelsSeen();
    let changed = false;
    window.NeonFlarePlugins.list().filter((p) => p.enabled).forEach((p) => {
      let done = Array.isArray(seen[p.id]) ? seen[p.id] : null;
      // Panneaux qui existaient déjà dans le cœur avant de devenir un plugin
      // (manifeste : legacySeenKey) : déjà « vus », les choix de l'utilisateur
      // sur chaque tableau sont gardés tels quels.
      if (!done && p.legacySeenKey) {
        try {
          const legacy = JSON.parse(localStorage.getItem(p.legacySeenKey) || "null");
          if (Array.isArray(legacy)) done = legacy.filter((k) => typeof k === "string");
        } catch (e) { /* illisible : comme jamais vu */ }
      }
      if (!done) done = [];
      const fresh = p.panels.map((x) => x.key).filter((k) => done.indexOf(k) === -1);
      if (!fresh.length) return;
      if (!justSeeded) {
        const own = p.dashboard ? p.dashboard.id : null;
        getDashboards().forEach((d) => {
          fresh.forEach((k) => {
            const hidden = getHiddenDashboardSections(d.id).indexOf(k) !== -1;
            const show = d.id === own && p.dashboard.visible.indexOf(k) !== -1;
            if (show && hidden) setDashboardSectionVisible(d.id, k, true);
            else if (!show && !hidden) setDashboardSectionVisible(d.id, k, false);
          });
        });
      }
      seen[p.id] = done.concat(fresh);
      changed = true;
    });
    if (changed) localStorage.setItem(PLUGIN_PANELS_SEEN_KEY, JSON.stringify(seen));
  } catch (e) {
    // stockage bloqué : rien à migrer
  }
}

// V4 : à l'activation, le Marketplace PROPOSE de créer le tableau du plugin.
// Renvoie l'id du tableau (existant ou créé), ou null si le plugin n'en
// propose pas / n'est pas activé.
function createPluginDashboard(pluginId) {
  if (typeof window.NeonFlarePlugins !== "object" || !window.NeonFlarePlugins) return null;
  const p = window.NeonFlarePlugins.get(pluginId);
  if (!p || !p.dashboard || !window.NeonFlarePlugins.isEnabled(pluginId)) return null;
  const raw = getRawExtraDashboards();
  if (!raw.some((d) => d.id === p.dashboard.id)) {
    const all = DASHBOARD_SECTIONS.map((s) => s.key);
    p.panels.forEach((x) => { if (all.indexOf(x.key) === -1) all.push(x.key); });
    localStorage.setItem(hiddenSectionsKey(p.dashboard.id),
      JSON.stringify(all.filter((k) => p.dashboard.visible.indexOf(k) === -1)));
    raw.push({ id: p.dashboard.id, name: p.dashboard.name });
    saveExtraDashboards(raw);
    notifyDashboardsChanged();
  }
  return p.dashboard.id;
}

// Après l'import d'une sauvegarde (settings.js) : un panneau de plugin que la sauvegarde ne
// mentionne nulle part redevient « jamais vu », donc masqué partout au
// prochain chargement au lieu de s'afficher sur chaque tableau.
function pluginPanelsAfterImport(dashboardsData) {
  if (typeof window.NeonFlarePlugins !== "object" || !window.NeonFlarePlugins) return;
  try {
    const lists = Object.keys(dashboardsData)
      .filter((k) => k.indexOf("/settings.html/hiddenDashboardSections") === 0)
      .map((k) => String(dashboardsData[k]));
    const seen = {};
    window.NeonFlarePlugins.list().forEach((p) => {
      seen[p.id] = p.panels.map((x) => x.key).filter((k) => lists.some((l) => l.indexOf('"' + k + '"') !== -1));
    });
    localStorage.setItem(PLUGIN_PANELS_SEEN_KEY, JSON.stringify(seen));
  } catch (e) {
    // stockage bloqué
  }
}

// Chargé par index.html, dashboard.html et settings.html : le premier
// chargement d'un nouvel utilisateur crée ses tableaux préconstruits.
(function () {
  migratePluginPanels(seedNewUserDashboards());
})();
