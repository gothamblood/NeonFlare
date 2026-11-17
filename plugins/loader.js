/* Socle des plugins (spec/plugins/PLAN.md §3-4) -- expose window.NeonFlarePlugins.

   Inclus juste après config/plugins.js, AVANT dashboards.js, sur
   index.html, settings.html et dashboard.html :

     <script src="../config/plugins.js"></script>
     <script src="../plugins/loader.js" data-plugins="load"></script>

   - Sans data-plugins="load" (index, settings) : seulement les
     métadonnées de config/plugins.js (sections du Dashboard, clés du
     coffre, état). AUCUN fichier de plugin n'est demandé.
   - Avec data-plugins="load" (dashboard.html) : pour chaque plugin
     ACTIVÉ, ses styles puis ses scripts sont insérés ici même par
     document.write, donc chargés et exécutés de façon SYNCHRONE, dans
     l'ordre, avant la suite de la page. Le cœur (sections, menu
     « ☰ Panneaux », aide « ? », disposition) lit ainsi des listes déjà
     complètes, sans attendre de promesse. document.write est réservé à
     ce chargement pendant l'analyse de la page (jamais après) ; la CSP
     reste script-src 'self' : seuls des fichiers locaux de plugins/<id>/.
   - NeonFlarePlugins.ready est quand même fourni (promesse résolue au
     DOMContentLoaded) pour le code qui préfère attendre.

   Loi 25 (R0) : rien ici ne fait de requête réseau ; un plugin désactivé
   n'est même pas chargé. Un plugin activé ne doit rien envoyer avant une
   action de l'utilisateur (règle du contrat, vérifiée par ses tests).

   Contrat d'un fichier de plugin : au chargement, il ne fait QUE
   NeonFlarePlugins.register({...}) (le reste du cœur n'est pas encore
   chargé à ce moment-là) ; tout le travail se fait dans mount(), appelé
   plus tard avec l'API ci-dessous. */

(function () {
  "use strict";

  const STATE_KEY = "/settings.html/plugins"; // { "<id>": true|false } -- choix de l'utilisateur
  const ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
  const PATH_RE = /^(?!.*\.\.)[A-Za-z0-9_][A-Za-z0-9_./-]*\.(js|css)$/;
  const KEY_RE = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/; // id d'un panneau = id d'élément du DOM

  const self = document.currentScript;
  const loadCode = !!(self && self.getAttribute("data-plugins") === "load");
  // Dossier plugins/ vu depuis la page (../plugins/ ou ./plugins/).
  const base = self ? self.getAttribute("src").replace(/loader\.js(\?.*)?$/, "") : "plugins/";

  function lang() {
    try { return localStorage.getItem("/settings.html/lang") === "en" ? "en" : "fr"; } catch (e) { return "fr"; }
  }

  function pick(v) {
    if (v && typeof v === "object") return v[lang()] || v.fr || v.en || "";
    return v == null ? "" : String(v);
  }

  function arr(v) { return Array.isArray(v) ? v : []; }

  // Une entrée de config/plugins.js mal formée est ignorée (avec un
  // avertissement) plutôt que de casser toutes les pages.
  function normalize(raw) {
    if (!raw || typeof raw !== "object" || !ID_RE.test(String(raw.id || ""))) return null;
    const p = raw.permissions && typeof raw.permissions === "object" ? raw.permissions : {};
    const keys = (list) => arr(list).filter((k) => typeof k === "string" && k.charAt(0) === "/");
    return {
      id: raw.id,
      version: String(raw.version || "0.0.0"),
      minNeonFlare: String(raw.minNeonFlare || ""),
      name: raw.name || raw.id,
      description: raw.description || "",
      // Image affichée par le Marketplace (plugins/<id>/<icon>), jamais exécutée.
      // "local" = inscrit par scripts/plugins.sh scan (copié à la main, non vérifié).
      source: raw.source === "local" ? "local" : "catalog",
      // Clé où le cœur notait déjà les panneaux de ce plugin quand ils étaient
      // intégrés (ex. OSINT avant 2026-11-13) : reprise par migratePluginPanels().
      legacySeenKey: typeof raw.legacySeenKey === "string" && /^\/settings\.html\/[A-Za-z0-9_./-]{1,80}$/.test(raw.legacySeenKey) ? raw.legacySeenKey : null,
      icon: typeof raw.icon === "string" && /^(?!.*\.\.)[A-Za-z0-9_][A-Za-z0-9_./-]*\.(svg|png)$/.test(raw.icon) ? raw.icon : null,
      enabledByDefault: raw.enabled === true,
      permissions: {
        shell: p.shell === true,
        grc: p.grc === true,
        network: arr(p.network).filter((d) => typeof d === "string"),
        vault: keys(p.vault),       // clés existantes chiffrées par le coffre
        storage: keys(p.storage),   // clés existantes en clair (hors /plugins/<id>/)
      },
      scripts: arr(raw.scripts).filter((s) => typeof s === "string" && PATH_RE.test(s) && /\.js$/.test(s)),
      styles: arr(raw.styles).filter((s) => typeof s === "string" && PATH_RE.test(s) && /\.css$/.test(s)),
      panels: arr(raw.panels).filter((x) => x && KEY_RE.test(String(x.key || "")))
        .map((x) => ({ key: x.key, label: x.label || x.key, wide: x.wide === true })),
      dashboard: raw.dashboard && ID_RE.test(String(raw.dashboard.id || "").replace(/^seed-/, ""))
        ? { id: raw.dashboard.id, name: String(raw.dashboard.name || raw.id), visible: arr(raw.dashboard.visible) }
        : null,
    };
  }

  const installed = [];
  const seenIds = {};
  arr(window.NEONFLARE_PLUGINS).forEach((raw) => {
    const p = normalize(raw);
    if (!p || seenIds[p.id]) {
      if (window.console) console.warn("[plugins] entrée ignorée dans config/plugins.js", raw);
      return;
    }
    seenIds[p.id] = true;
    installed.push(p);
  });

  function readState() {
    try {
      const s = JSON.parse(localStorage.getItem(STATE_KEY) || "{}");
      return s && typeof s === "object" && !Array.isArray(s) ? s : {};
    } catch (e) {
      return {};
    }
  }

  function get(id) { return installed.find((p) => p.id === id) || null; }

  function isEnabled(id) {
    const p = get(id);
    if (!p) return false;
    const s = readState();
    return typeof s[id] === "boolean" ? s[id] : p.enabledByDefault;
  }

  // Appelé par le Marketplace seulement (V3). Prend effet au prochain
  // chargement des pages (un plugin n'est jamais « déchargé » à chaud).
  function setEnabled(id, on) {
    if (!get(id)) return false;
    const s = readState();
    s[id] = !!on;
    try { localStorage.setItem(STATE_KEY, JSON.stringify(s)); } catch (e) { return false; }
    return true;
  }

  // Le choix enregistré pour un plugin désinstallé ne sert plus à rien.
  function forget(id) {
    const s = readState();
    if (!(id in s)) return;
    delete s[id];
    try { localStorage.setItem(STATE_KEY, JSON.stringify(s)); } catch (e) { /* stockage bloqué */ }
  }

  const enabled = installed.filter((p) => isEnabled(p.id));

  /* ---------- Enregistrement (fichiers des plugins activés) ---------- */

  const registered = {}; // id -> définition passée à register()
  const helpById = {};   // id de panneau -> { fr: {...}, en: {...} }

  function mergeI18n(dict) {
    if (!dict || typeof dict !== "object" || typeof I18N_DICT === "undefined") return;
    Object.keys(dict).forEach((k) => {
      // Un plugin ajoute des clés, il n'écrase jamais celles du cœur.
      if (Object.prototype.hasOwnProperty.call(I18N_DICT, k)) return;
      const e = dict[k];
      if (e && typeof e === "object" && (typeof e.fr === "string" || typeof e.en === "string")) I18N_DICT[k] = e;
    });
  }

  function register(def) {
    if (!def || typeof def !== "object") return false;
    const meta = get(def.id);
    if (!meta || !isEnabled(def.id) || registered[def.id]) {
      if (window.console) console.warn("[plugins] register() refusé pour", def && def.id);
      return false;
    }
    registered[def.id] = def;
    mergeI18n(def.i18n);
    // Aide « ? » : seulement pour les panneaux déclarés par CE plugin.
    arr(def.panels).forEach((panel) => {
      if (panel && panel.help && meta.panels.some((x) => x.key === panel.key)) helpById[panel.key] = panel.help;
    });
    return true;
  }

  /* ---------- API donnée à un plugin (R2 : selon ses permissions) ---------- */

  function makeApi(meta) {
    const prefix = "/plugins/" + meta.id + "/";
    const plainKey = (name) => {
      name = String(name);
      if (name.charAt(0) === "/") {
        if (meta.permissions.storage.indexOf(name) !== -1) return name;
        throw new Error("[plugins] clé non déclarée : " + name);
      }
      return prefix + name;
    };
    const api = {
      id: meta.id,
      lang: lang,
      t: (key) => (typeof grcT === "function" ? grcT(key) : key),
      log: (text, level) => {
        if (window.systemLog && typeof window.systemLog.push === "function") {
          window.systemLog.push({ source: pick(meta.name), text: String(text), level: level || "info" });
        }
      },
      help: { open: (key) => window.DashboardHelp && window.DashboardHelp.open(key) },
      // Une clé non déclarée LÈVE une erreur (bogue du plugin) ; un
      // stockage bloqué par le navigateur, lui, est silencieux.
      storage: {
        get: (name) => { const k = plainKey(name); try { return localStorage.getItem(k); } catch (e) { return null; } },
        set: (name, value) => { const k = plainKey(name); try { localStorage.setItem(k, String(value)); return true; } catch (e) { return false; } },
        remove: (name) => { const k = plainKey(name); try { localStorage.removeItem(k); } catch (e) { /* bloqué */ } },
      },
    };
    if (meta.permissions.vault.length) {
      // Données chiffrées : seulement les clés déclarées, ou
      // /plugins/<id>/secure/… (protégées par vault.js, voir plus bas).
      const secureKey = (name) => {
        name = String(name);
        if (name.charAt(0) === "/") {
          if (meta.permissions.vault.indexOf(name) !== -1) return name;
          throw new Error("[plugins] clé de coffre non déclarée : " + name);
        }
        return prefix + "secure/" + name;
      };
      api.vault = {
        getItem: (name) => (typeof vaultGetItem === "function" ? vaultGetItem(secureKey(name)) : null),
        setItem: (name, value) => (typeof vaultSetItem === "function" ? vaultSetItem(secureKey(name), value) : undefined),
        removeItem: (name) => (typeof vaultRemoveItem === "function" ? vaultRemoveItem(secureKey(name)) : undefined),
        // true = le coffre est verrouillé et un formulaire de déverrouillage
        // a été dessiné dans container (onUnlock rappelé après).
        gate: (container, onUnlock) => (typeof vaultGateOr === "function" ? vaultGateOr(container, onUnlock) : false),
      };
    }
    if (meta.permissions.shell && window.TtydCapture) api.shell = window.TtydCapture;
    if (meta.permissions.grc) {
      api.grc = {
        addAsset: typeof addGrcAsset === "function" ? addGrcAsset : null,
        openQuickFinding: typeof openQuickFindingModal === "function" ? openQuickFindingModal : null,
      };
    }
    return Object.freeze(api);
  }

  /* ---------- Panneaux du Dashboard ---------- */

  // Construit .dash-panel (même structure que les panneaux du cœur dans
  // dashboard.html) pour chaque panneau des plugins activés, dans une
  // rangée par plugin placée avant le System log, puis appelle mount().
  // Appelé par assets/script/inline/dashboard-plugins.js, AVANT le
  // masquage des sections, l'aide « ? » et la disposition libre.
  function mountDashboardPanels() {
    const anchor = document.getElementById("panelLog");
    const parent = anchor ? anchor.parentNode : document.querySelector(".network-shell");
    if (!parent) return;
    enabled.forEach((meta) => {
      const def = registered[meta.id];
      if (!meta.panels.length) return;
      const row = document.createElement("div");
      row.className = "dash-row-plugin";
      row.setAttribute("data-plugin", meta.id);
      meta.panels.forEach((p) => {
        if (document.getElementById(p.key)) return; // collision d'id : on ne remplace rien
        const panel = document.createElement("div");
        panel.className = "dash-panel dash-panel-plugin" + (p.wide ? " dash-panel-plugin-wide" : "");
        panel.id = p.key;
        const header = document.createElement("div");
        header.className = "dash-panel-header";
        const title = document.createElement("span");
        title.className = "dash-panel-title";
        title.textContent = pick(p.label);
        const collapse = document.createElement("button");
        collapse.className = "dash-collapse-btn";
        collapse.type = "button";
        collapse.setAttribute("data-target", p.key);
        collapse.textContent = "–";
        // Les « – » du cœur sont câblés par initDashboardPanels()
        // (dashboard-shells.js), qui a déjà tourné à ce moment-là.
        collapse.addEventListener("click", () => {
          if (typeof togglePanel === "function") togglePanel(p.key);
        });
        header.append(title, collapse);
        const body = document.createElement("div");
        body.className = "dash-panel-body";
        const grip = document.createElement("div");
        grip.className = "dash-resize-handle";
        grip.setAttribute("data-target", p.key);
        panel.append(header, body, grip);
        row.appendChild(panel);

        const impl = def && arr(def.panels).find((x) => x && x.key === p.key);
        if (!impl || typeof impl.mount !== "function") {
          body.textContent = lang() === "en" ? "Plugin not loaded." : "Plugin non chargé.";
          return;
        }
        try {
          impl.mount(body, makeApi(meta));
        } catch (e) {
          // Un plugin en panne ne casse pas le Dashboard.
          body.textContent = (lang() === "en" ? "Plugin error: " : "Erreur du plugin : ") + (e && e.message);
          if (window.console) console.error("[plugins]", meta.id, e);
        }
      });
      if (row.children.length) parent.insertBefore(row, anchor || null);
    });
  }

  /* ---------- Chargement des fichiers (dashboard.html seulement) ---------- */

  if (loadCode && document.readyState === "loading") {
    enabled.forEach((meta) => {
      const dir = base + meta.id + "/";
      // Chemins déjà filtrés par PATH_RE (pas de "..", pas de schéma, pas
      // de guillemet) : sûrs dans un attribut.
      meta.styles.forEach((s) => document.write('<link rel="stylesheet" href="' + dir + s + '">'));
      meta.scripts.forEach((s) => document.write('<script src="' + dir + s + '"><\/script>'));
    });
  }

  const ready = new Promise((resolve) => {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => resolve(), { once: true });
    else resolve();
  });

  window.NeonFlarePlugins = Object.freeze({
    STATE_KEY: STATE_KEY,
    ready: ready,
    register: register,
    // Plugins installés (config/plugins.js), avec leur état actuel.
    list: () => installed.map((p) => Object.assign({}, p, { enabled: isEnabled(p.id), loaded: !!registered[p.id] })),
    get: get,
    isEnabled: isEnabled,
    setEnabled: setEnabled,
    forget: forget,
    label: pick,
    // Sections du Dashboard ajoutées par les plugins activés (dashboards.js).
    dashboardSections: () => {
      const out = [];
      enabled.forEach((p) => p.panels.forEach((x) => out.push({ key: x.key, label: x.label, plugin: p.id })));
      return out;
    },
    // Tableau proposé par chaque plugin activé (V4).
    dashboards: () => enabled.filter((p) => p.dashboard).map((p) => Object.assign({ plugin: p.id }, p.dashboard)),
    // Clés chiffrées par le coffre pour TOUS les plugins installés, même
    // désactivés : désactiver ne doit pas laisser des données en clair (R5).
    vaultKeys: () => {
      const out = [];
      installed.forEach((p) => p.permissions.vault.forEach((k) => { if (out.indexOf(k) === -1) out.push(k); }));
      return out;
    },
    help: () => Object.assign({}, helpById),
    mountDashboardPanels: mountDashboardPanels,
  });
})();
