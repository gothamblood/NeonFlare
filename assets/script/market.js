/* Marketplace des plugins (project/market.html) -- spec/plugins/PLAN.md § Marketplace.

   - Plugins INSTALLÉS (config/plugins.js, via plugins/loader.js) : toujours
     affichés, sans aucun appel réseau. Activer / Désactiver (V3 : ici
     seulement), proposer le tableau du plugin à l'activation (V4),
     Supprimer les données (R5, action séparée et confirmée), Désinstaller.
   - CATALOGUE (config/market.js) : contacté seulement à l'ouverture de
     cette page ou sur « Actualiser » (Loi 25), et seulement si une clé
     publique est configurée. index.json est vérifié (signature ECDSA P-256
     / SHA-256, WebCrypto) AVANT d'être lu ; chaque fichier téléchargé est
     vérifié (taille + SHA-256) avant d'être mis dans un .zip.
   - Installation / mise à jour / désinstallation : une page ne peut pas
     écrire sur le disque sans que l'utilisateur choisisse le dossier (et
     Chrome l'interdit dans le cadre en file://). Le Marketplace affiche donc
     la COMMANDE à coller dans un terminal, avec le chemin du projet déduit de
     l'adresse de la page en file:// :
         bash '<dossier>/scripts/plugins.sh' install <id>
     Le script télécharge le catalogue signé, refait toutes les vérifications
     et écrit plugins/<id>/ puis config/plugins.js ; le plugin arrive
     DÉSACTIVÉ. Hors ligne : bouton .zip + plugins.sh install <fichier.zip>.
   - Tout le texte est rendu avec textContent : rien du catalogue ne
     devient du HTML. */

(function () {
  "use strict";

  const L = (typeof getSavedLang === "function" && getSavedLang() === "en") ? "en" : "fr";
  const T = {
    fr: {
      title: "Marketplace",
      intro: "Plugins optionnels de NeonFlare. Un plugin installé reste désactivé tant que vous ne l'activez pas ; désactivé, aucun de ses fichiers n'est chargé.",
      installed: "Installés", catalog: "Catalogue", plugins: "Plugins",
      noneInstalled: "Aucun plugin installé.",
      catalogOff: "Catalogue non configuré (aucune clé publique dans config/market.js) : rien n'est contacté. Les plugins déjà installés restent gérables ici.",
      catalogLoading: "Lecture du catalogue…",
      catalogPrivacy: "Le catalogue (GitHub) n'est contacté qu'à l'ouverture de cette page ou sur « Actualiser ».",
      catalogEmpty: "Le catalogue ne propose aucun plugin.",
      refresh: "↻ Actualiser",
      stNot: "Non installé", stOff: "Installé, désactivé", stOn: "Activé",
      update: "Mise à jour disponible : ", needs: "Requiert NeonFlare ",
      perms: "Permissions", permNone: "Aucune permission particulière",
      permShell: "Accès aux shells (commandes collées dans un terminal, jamais exécutées seules)",
      permNet: "Réseau, sur action de votre part : ", permVault: "Données chiffrées par le coffre",
      permGrc: "GRC : ajout d'actifs et de findings",
      btnInstall: "Installer", btnZip: "⬇ .zip", btnEnable: "Activer", btnDisable: "Désactiver",
      btnUpdate: "Mettre à jour", btnUninstall: "Désinstaller", btnWipe: "Supprimer les données",
      btnReload: "Recharger", btnCopy: "Copier", copied: "Copié ✓", btnClose: "Fermer",
      cmdInstall: "Installer « {name} » : collez cette commande dans un terminal",
      cmdUpdate: "Mettre à jour « {name} » : collez cette commande dans un terminal",
      cmdUninstall: "Désinstaller « {name} » : collez cette commande dans un terminal",
      cmdAfterInstall: "Le script télécharge le catalogue signé et vérifie la signature et l'empreinte de chaque fichier avant d'écrire dans plugins/. Le plugin arrive désactivé : rechargez ensuite cette page, puis « Activer ».",
      cmdAfterUninstall: "Retire plugins/{id}/ et son entrée dans config/plugins.js. Ses données dans le navigateur sont conservées (« Supprimer les données »). Rechargez ensuite cette page.",
      cmdPath: "Remplacez {path} par le dossier de NeonFlare (celui qui contient index.html).",
      ffWarn: "Firefox en file:// : chaque page garde son propre stockage, le choix fait ici n'atteindra pas le Dashboard. Servez NeonFlare en http (voir README) pour activer un plugin.",
      enabledReload: "Activé. Rechargez le Dashboard pour voir ses panneaux.",
      disabledReload: "Désactivé. Ses données sont conservées.",
      proposeDash: "Créer le tableau « {name} » avec les panneaux de ce plugin ?",
      dashCreated: "Tableau « {name} » créé.",
      confirmWipe: "Supprimer toutes les données de « {name} » dans ce navigateur ? Cette action est irréversible.",
      wiped: "{n} donnée(s) supprimée(s).",
      working: "Téléchargement et vérification…",
      zipOk: "Archive téléchargée. Installez-la avec : scripts/plugins.sh install {file}",
      errSig: "Signature du catalogue invalide : rien n'a été installé.",
      errFetch: "Catalogue injoignable : ",
      errHash: "Empreinte incorrecte pour {file} : rien n'a été écrit.",
      errEntry: "Entrée de catalogue refusée : ",
      errConfig: "config/plugins.js a été modifié à la main et n'est plus lisible : rien n'a été écrit.",
      errWrite: "Écriture impossible : ",
      errVersion: "Version de NeonFlare trop ancienne.",
      local: "Non vérifié : copié à la main (scripts/plugins.sh scan), pas installé depuis le catalogue signé.",
      missing: "Dossier manquant : plugins/{id}/ est introuvable. Réinstallez-le, ou désinstallez-le (scripts/plugins.sh scan --prune).",
    },
    en: {
      title: "Marketplace",
      intro: "Optional NeonFlare plugins. An installed plugin stays disabled until you enable it; while disabled, none of its files is loaded.",
      installed: "Installed", catalog: "Catalog", plugins: "Plugins",
      noneInstalled: "No plugin installed.",
      catalogOff: "Catalog not configured (no public key in config/market.js): nothing is contacted. Plugins already installed can still be managed here.",
      catalogLoading: "Reading the catalog…",
      catalogPrivacy: "The catalog (GitHub) is only contacted when this page opens or on \"Refresh\".",
      catalogEmpty: "The catalog offers no plugin.",
      refresh: "↻ Refresh",
      stNot: "Not installed", stOff: "Installed, disabled", stOn: "Enabled",
      update: "Update available: ", needs: "Requires NeonFlare ",
      perms: "Permissions", permNone: "No special permission",
      permShell: "Shell access (commands pasted into a terminal, never run on their own)",
      permNet: "Network, on your action: ", permVault: "Data encrypted by the vault",
      permGrc: "GRC: adds assets and findings",
      btnInstall: "Install", btnZip: "⬇ .zip", btnEnable: "Enable", btnDisable: "Disable",
      btnUpdate: "Update", btnUninstall: "Uninstall", btnWipe: "Delete data",
      btnReload: "Reload", btnCopy: "Copy", copied: "Copied ✓", btnClose: "Close",
      cmdInstall: "Install \"{name}\": paste this command into a terminal",
      cmdUpdate: "Update \"{name}\": paste this command into a terminal",
      cmdUninstall: "Uninstall \"{name}\": paste this command into a terminal",
      cmdAfterInstall: "The script downloads the signed catalog and checks the signature and every file's fingerprint before writing to plugins/. The plugin arrives disabled: then reload this page and click \"Enable\".",
      cmdAfterUninstall: "Removes plugins/{id}/ and its entry in config/plugins.js. Its browser data is kept (\"Delete data\"). Then reload this page.",
      cmdPath: "Replace {path} with the NeonFlare folder (the one that holds index.html).",
      ffWarn: "Firefox on file://: each page keeps its own storage, so a choice made here won't reach the Dashboard. Serve NeonFlare over http (see README) to enable a plugin.",
      enabledReload: "Enabled. Reload the Dashboard to see its panels.",
      disabledReload: "Disabled. Its data is kept.",
      proposeDash: "Create the \"{name}\" dashboard with this plugin's panels?",
      dashCreated: "\"{name}\" dashboard created.",
      confirmWipe: "Delete all of \"{name}\"'s data in this browser? This can't be undone.",
      wiped: "{n} item(s) deleted.",
      working: "Downloading and verifying…",
      zipOk: "Archive downloaded. Install it with: scripts/plugins.sh install {file}",
      errSig: "Invalid catalog signature: nothing was installed.",
      errFetch: "Catalog unreachable: ",
      errHash: "Wrong fingerprint for {file}: nothing was written.",
      errEntry: "Catalog entry rejected: ",
      errConfig: "config/plugins.js was edited by hand and can't be read anymore: nothing was written.",
      errWrite: "Couldn't write: ",
      errVersion: "NeonFlare version too old.",
      local: "Not verified: copied by hand (scripts/plugins.sh scan), not installed from the signed catalog.",
      missing: "Missing folder: plugins/{id}/ can't be found. Reinstall it, or uninstall it (scripts/plugins.sh scan --prune).",
    },
  }[L];

  function fmt(s, vars) {
    return String(s).replace(/\{(\w+)\}/g, (m, k) => (vars && k in vars ? String(vars[k]) : m));
  }

  /* ---------- Règles (mêmes que plugins/loader.js) ---------- */

  const ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
  const VERSION_RE = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;
  const DIR_RE = /^Plugins\/[A-Za-z0-9_-]{1,40}$/;
  const FILE_RE = /^(?!.*\.\.)[A-Za-z0-9_][A-Za-z0-9_./-]{0,150}\.(js|css|svg|png|json|md|txt)$/;
  // Fichiers « natifs » (outils de shell, ex. client NeonRelay) : client/, scripts/ ou tools/ + cert.pem,
  // permission shell obligatoire ; jamais chargés par le navigateur. Même règle que plugins.py.
  const NATIVE_RE = /^(?:(?:client|scripts|tools)\/(?!.*\.\.)[A-Za-z0-9_][A-Za-z0-9_./-]{0,150}\.(?:py|sh|cnf|pem|js|css|svg|png|json|md|txt)|cert\.pem)$/;
  const HEX64_RE = /^[0-9a-f]{64}$/;
  const MAX_FILE = 2 * 1024 * 1024;
  const MAX_TOTAL = 5 * 1024 * 1024;
  const MAX_FILES = 200;

  function cmpVersion(a, b) {
    const pa = String(a || "0.0.0").split(".").map((n) => parseInt(n, 10) || 0);
    const pb = String(b || "0.0.0").split(".").map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < 3; i++) {
      if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0) ? 1 : -1;
    }
    return 0;
  }

  function coreVersion() {
    return typeof window.NEONFLARE_VERSION === "string" ? window.NEONFLARE_VERSION : "0.0.0";
  }

  function label(v, fallback) {
    if (v && typeof v === "object") return String(v[L] || v.fr || v.en || fallback || "");
    return v == null ? String(fallback || "") : String(v);
  }

  // Une entrée du catalogue -> { manifest (ce qui sera écrit dans
  // config/plugins.js), dir, files }. Lève une erreur au premier défaut.
  function validateEntry(e) {
    const bad = (why) => { throw new Error(why); };
    if (!e || typeof e !== "object") bad("format");
    if (!ID_RE.test(String(e.id || ""))) bad("id");
    if (!VERSION_RE.test(String(e.version || ""))) bad("version");
    if (e.minNeonFlare != null && !VERSION_RE.test(String(e.minNeonFlare))) bad("minNeonFlare");
    if (!DIR_RE.test(String(e.dir || ""))) bad("dir");
    if (!Array.isArray(e.files) || !e.files.length || e.files.length > MAX_FILES) bad("files");
    let total = 0;
    const seen = {};
    const files = e.files.map((f) => {
      if (!f || !(FILE_RE.test(String(f.path || "")) || NATIVE_RE.test(String(f.path || ""))) || seen[f.path]) bad("file " + (f && f.path));
      if (!HEX64_RE.test(String(f.sha256 || "")) || !Number.isInteger(f.size) || f.size < 0 || f.size > MAX_FILE) bad("file " + f.path);
      seen[f.path] = true;
      total += f.size;
      return { path: f.path, sha256: f.sha256, size: f.size };
    });
    if (total > MAX_TOTAL) bad("size");
    const list = (v) => (Array.isArray(v) ? v : []);
    const scripts = list(e.scripts);
    const styles = list(e.styles);
    scripts.concat(styles).forEach((s) => { if (!seen[s]) bad("missing " + s); });
    scripts.forEach((s) => { if (!/\.js$/.test(s)) bad("script " + s); });
    styles.forEach((s) => { if (!/\.css$/.test(s)) bad("style " + s); });
    if (e.icon != null && (!seen[e.icon] || !/\.(svg|png)$/.test(e.icon))) bad("icon");
    const p = e.permissions && typeof e.permissions === "object" ? e.permissions : {};
    const strs = (v) => list(v).filter((x) => typeof x === "string").slice(0, 50);
    const text = (v) => (v && typeof v === "object"
      ? { fr: String(v.fr || v.en || "").slice(0, 400), en: String(v.en || v.fr || "").slice(0, 400) }
      : String(v || "").slice(0, 400));
    const manifest = {
      id: e.id,
      version: e.version,
      minNeonFlare: e.minNeonFlare || "",
      name: text(e.name || e.id),
      description: text(e.description),
      enabled: false,
      source: "catalog",
      permissions: {
        shell: p.shell === true,
        network: strs(p.network),
        vault: strs(p.vault).filter((k) => k.charAt(0) === "/"),
        storage: strs(p.storage).filter((k) => k.charAt(0) === "/"),
        grc: p.grc === true,
      },
      scripts: scripts,
      styles: styles,
      panels: list(e.panels).filter((x) => x && /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(String(x.key || "")))
        .map((x) => ({ key: x.key, label: text(x.label || x.key), wide: x.wide === true })),
      dashboard: e.dashboard && typeof e.dashboard === "object" && /^[a-z0-9][a-z0-9-]{0,39}$/.test(String(e.dashboard.id || ""))
        ? { id: e.dashboard.id, name: String(e.dashboard.name || e.id).slice(0, 80), visible: strs(e.dashboard.visible) }
        : null,
    };
    if (e.icon) manifest.icon = e.icon;
    if (typeof e.legacySeenKey === "string" && /^\/settings\.html\/[A-Za-z0-9_./-]{1,80}$/.test(e.legacySeenKey)) manifest.legacySeenKey = e.legacySeenKey;
    if (!manifest.permissions.shell && files.some((f) => !FILE_RE.test(f.path))) bad("native files need shell");
    return { manifest: manifest, dir: e.dir, files: files };
  }

  /* ---------- Crypto ---------- */

  function b64ToBytes(s) {
    const bin = atob(String(s).trim());
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function sha256Hex(bytes) {
    const d = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
  }

  async function verifySignature(bytes, sigB64, jwk) {
    try {
      const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
      return await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, b64ToBytes(sigB64), bytes);
    } catch (e) {
      return false;
    }
  }

  /* ---------- Catalogue ---------- */

  const conf = window.NEONFLARE_MARKET && typeof window.NEONFLARE_MARKET === "object" ? window.NEONFLARE_MARKET : {};
  const catalogBase = typeof conf.catalogBase === "string" && /^https:\/\/[^\s"']+\/$/.test(conf.catalogBase) ? conf.catalogBase : null;
  const publicKey = conf.publicKey && typeof conf.publicKey === "object" ? conf.publicKey : null;

  async function fetchBytes(url) {
    const r = await fetch(url, { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return new Uint8Array(await r.arrayBuffer());
  }

  // { raw: Uint8Array (index.json tel que signé), sig: string, entries: [validées], rejected: [] }
  async function loadCatalog() {
    const raw = await fetchBytes(catalogBase + "index.json");
    const sig = new TextDecoder().decode(await fetchBytes(catalogBase + "index.json.sig"));
    if (!(await verifySignature(raw, sig, publicKey))) {
      const err = new Error(T.errSig);
      err.signature = true;
      throw err;
    }
    const data = JSON.parse(new TextDecoder().decode(raw));
    const entries = [];
    const rejected = [];
    (Array.isArray(data && data.plugins) ? data.plugins : []).forEach((e) => {
      try { entries.push(validateEntry(e)); } catch (err) { rejected.push((e && e.id) + ": " + err.message); }
    });
    return { raw: raw, sig: sig, entries: entries, rejected: rejected };
  }

  // Télécharge et vérifie TOUS les fichiers d'un plugin avant d'en renvoyer
  // un seul : { path: Uint8Array }.
  async function downloadPlugin(entry) {
    const out = {};
    for (const f of entry.files) {
      const bytes = await fetchBytes(catalogBase + entry.dir + "/" + f.path);
      if (bytes.length !== f.size || (await sha256Hex(bytes)) !== f.sha256) {
        throw new Error(fmt(T.errHash, { file: f.path }));
      }
      out[f.path] = bytes;
    }
    return out;
  }

  /* ---------- config/plugins.js ---------- */

  const CONFIG_HEADER = "/* Plugins installés -- écrit par le Marketplace (project/market.html) ou par\n" +
    "   scripts/plugins.sh. Format et règles : voir plugins/loader.js et\n" +
    "   spec/plugins/PLAN.md. Un plugin installé reste désactivé (enabled: false)\n" +
    "   tant que l'utilisateur ne l'active pas dans le Marketplace. */\n";

  function configSource(list) {
    return CONFIG_HEADER + "window.NEONFLARE_PLUGINS = " + JSON.stringify(list, null, 2) + ";\n";
  }

  // Lit la liste d'un config/plugins.js : le fichier livré ou celui que ce
  // Marketplace a écrit. null = illisible (édité à la main) -> on n'écrase rien.
  function parseConfig(text) {
    const m = /window\.NEONFLARE_PLUGINS\s*=\s*(\[[\s\S]*\])\s*;?\s*$/.exec(String(text));
    if (!m) return null;
    try {
      const v = JSON.parse(m[1]);
      return Array.isArray(v) ? v : null;
    } catch (e) {
      return null;
    }
  }

  /* ---------- Commande à coller dans un terminal ---------- */

  // Dossier de NeonFlare déduit de l'adresse de la page (file:// seulement ;
  // en http le chemin sur disque est inconnu -> modèle à remplacer).
  const PATH_PLACEHOLDER = "/chemin/vers/NeonFlare";
  function projectDir() {
    if (location.protocol !== "file:") return null;
    let path;
    try { path = decodeURIComponent(location.pathname); } catch (e) { return null; }
    const m = path.match(/^(.*)\/project\/[^/]+\.html$/);
    if (!m || !m[1]) return null;
    const win = m[1].match(/^\/([A-Za-z]):(\/.*)?$/); // Windows -> WSL2 (scripts/wsl/)
    return win ? { dir: "/mnt/" + win[1].toLowerCase() + (win[2] || ""), wsl: true } : { dir: m[1], wsl: false };
  }

  function shq(v) { return "'" + String(v).replace(/'/g, "'\\''") + "'"; }

  function pluginCommand(action, id) {
    if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(id)) return null; // même règle que plugins.py
    const where = projectDir();
    const script = (where ? where.dir : PATH_PLACEHOLDER) + "/scripts/plugins.sh";
    return { text: (where && where.wsl ? "wsl " : "") + "bash " + shq(script) + " " + action + " " + id, known: !!where };
  }

  function showCommand(action, p, title) {
    const cmd = pluginCommand(action, p.id);
    const box = document.getElementById("marketCmd");
    if (!cmd || !box) return;
    box.innerHTML = "";
    box.appendChild(el("p", "market-cmd-title", fmt(title, { name: label(p.name, p.id) })));
    const row = el("div", "market-cmd-row");
    const code = el("code", "market-cmd-text", cmd.text);
    row.appendChild(code);
    const copy = button(T.btnCopy, "market-btn-copy", async () => {
      let ok = false;
      try { await navigator.clipboard.writeText(cmd.text); ok = true; } catch (e) { /* repli ci-dessous */ }
      if (!ok) {
        const r = document.createRange(); r.selectNodeContents(code);
        const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
        try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
      }
      if (ok) copy.textContent = T.copied;
    });
    row.appendChild(copy);
    box.appendChild(row);
    box.appendChild(el("p", "market-hint", action === "uninstall" ? fmt(T.cmdAfterUninstall, { id: p.id }) : T.cmdAfterInstall));
    if (!cmd.known) box.appendChild(el("p", "market-hint", fmt(T.cmdPath, { path: PATH_PLACEHOLDER })));
    const actions = el("div", "market-actions");
    actions.appendChild(button(T.btnReload, "market-btn-reload", () => location.reload()));
    actions.appendChild(button(T.btnClose, "market-btn-close", () => { box.hidden = true; box.innerHTML = ""; }));
    box.appendChild(actions);
    box.hidden = false;
    box.scrollIntoView({ block: "nearest" });
  }

  /* ---------- .zip (sans compression, sans bibliothèque) ---------- */

  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function buildZip(entries) { // [{ name, bytes }]
    const enc = new TextEncoder();
    const chunks = [];
    const central = [];
    let offset = 0;
    entries.forEach((e) => {
      const name = enc.encode(e.name);
      const crc = crc32(e.bytes);
      const head = new DataView(new ArrayBuffer(30));
      head.setUint32(0, 0x04034b50, true);
      head.setUint16(4, 20, true);
      head.setUint16(6, 0x0800, true); // noms en UTF-8
      head.setUint16(8, 0, true);      // stocké, sans compression
      head.setUint16(10, 0, true);
      head.setUint16(12, 0x21, true);  // 1980-01-01
      head.setUint32(14, crc, true);
      head.setUint32(18, e.bytes.length, true);
      head.setUint32(22, e.bytes.length, true);
      head.setUint16(26, name.length, true);
      head.setUint16(28, 0, true);
      chunks.push(new Uint8Array(head.buffer), name, e.bytes);
      const cd = new DataView(new ArrayBuffer(46));
      cd.setUint32(0, 0x02014b50, true);
      cd.setUint16(4, 20, true);
      cd.setUint16(6, 20, true);
      cd.setUint16(8, 0x0800, true);
      cd.setUint16(10, 0, true);
      cd.setUint16(12, 0, true);
      cd.setUint16(14, 0x21, true);
      cd.setUint32(16, crc, true);
      cd.setUint32(20, e.bytes.length, true);
      cd.setUint32(24, e.bytes.length, true);
      cd.setUint16(28, name.length, true);
      cd.setUint32(42, offset, true);
      central.push(new Uint8Array(cd.buffer), name);
      offset += 30 + name.length + e.bytes.length;
    });
    const cdSize = central.reduce((n, c) => n + c.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, entries.length, true);
    end.setUint16(10, entries.length, true);
    end.setUint32(12, cdSize, true);
    end.setUint32(16, offset, true);
    return new Blob(chunks.concat(central, [new Uint8Array(end.buffer)]), { type: "application/zip" });
  }

  // Contenu : plugins/<id>/… + plugin.json (l'entrée du catalogue) +
  // catalog/index.json et catalog/index.json.sig, pour que
  // scripts/plugins.sh revérifie la signature et les empreintes.
  function downloadZip(entry, files, catalog) {
    const enc = new TextEncoder();
    const id = entry.manifest.id;
    const list = Object.keys(files).map((p) => ({ name: "plugins/" + id + "/" + p, bytes: files[p] }));
    list.push({ name: "plugin.json", bytes: enc.encode(JSON.stringify({ id: id, version: entry.manifest.version }, null, 2) + "\n") });
    list.push({ name: "catalog/index.json", bytes: catalog.raw });
    list.push({ name: "catalog/index.json.sig", bytes: enc.encode(catalog.sig) });
    const fileName = "neonflare-plugin-" + id + "-" + entry.manifest.version + ".zip";
    const url = URL.createObjectURL(buildZip(list));
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    return fileName;
  }

  /* ---------- Données d'un plugin dans le navigateur ---------- */

  function pluginDataKeys(p) {
    const keys = [];
    const prefix = "/plugins/" + p.id + "/";
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.indexOf(prefix) === 0 || p.permissions.storage.indexOf(k) !== -1 || p.permissions.vault.indexOf(k) !== -1)) keys.push(k);
      }
    } catch (e) { /* stockage bloqué */ }
    return keys;
  }

  function wipePluginData(p) {
    const keys = pluginDataKeys(p);
    keys.forEach((k) => { try { localStorage.removeItem(k); } catch (e) { /* bloqué */ } });
    // Ses panneaux redeviennent « jamais vus » (dashboards.js).
    try {
      const seen = JSON.parse(localStorage.getItem("/settings.html/pluginPanelsSeen") || "{}");
      if (seen && seen[p.id]) {
        delete seen[p.id];
        localStorage.setItem("/settings.html/pluginPanelsSeen", JSON.stringify(seen));
      }
    } catch (e) { /* illisible : rien */ }
    return keys.length;
  }

  /* ---------- Rendu ---------- */

  const P = window.NeonFlarePlugins;
  const root = document.getElementById("marketRoot");
  let catalog = null;          // résultat de loadCatalog()
  let catalogState = "off";    // off | loading | ok | error
  let catalogError = "";
  let busy = false;
  const present = {};          // id -> true | false | null (inconnu), voir probe()

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function button(text, cls, onClick) {
    const b = el("button", "dash-btn" + (cls ? " " + cls : ""), text);
    b.type = "button";
    b.disabled = busy;
    b.addEventListener("click", onClick);
    return b;
  }

  function setStatus(msg, kind) {
    const s = document.getElementById("marketStatus");
    if (!s) return;
    s.textContent = msg || "";
    s.className = "market-status" + (kind ? " market-status-" + kind : "");
    s.hidden = !msg;
  }

  function permsList(perm) {
    const ul = el("ul", "market-perms");
    const add = (t) => ul.appendChild(el("li", null, t));
    if (perm.shell) add(T.permShell);
    if (perm.network && perm.network.length) add(T.permNet + perm.network.join(", "));
    if (perm.vault && perm.vault.length) add(T.permVault);
    if (perm.grc) add(T.permGrc);
    if (!ul.children.length) add(T.permNone);
    return ul;
  }

  function card(inst, cat) {
    const m = inst || cat.manifest;
    const c = el("article", "market-card");
    c.setAttribute("data-plugin", m.id);

    const head = el("div", "market-card-head");
    const img = el("img", "market-icon");
    img.alt = "";
    img.width = 48;
    img.height = 48;
    if (inst && inst.icon) img.src = "../plugins/" + inst.id + "/" + inst.icon;
    else if (cat && cat.iconUrl) img.src = cat.iconUrl;
    else img.classList.add("market-icon-empty");
    head.appendChild(img);
    const titles = el("div", "market-card-titles");
    titles.appendChild(el("h2", "market-name", label(m.name, m.id)));
    titles.appendChild(el("div", "market-version", "v" + m.version));
    head.appendChild(titles);
    const state = !inst ? T.stNot : (inst.enabled ? T.stOn : T.stOff);
    head.appendChild(el("span", "market-badge market-badge-" + (!inst ? "not" : inst.enabled ? "on" : "off"), state));
    c.appendChild(head);

    const desc = label(m.description, "");
    if (desc) c.appendChild(el("p", "market-desc", desc));
    c.appendChild(el("div", "market-perms-title", T.perms));
    c.appendChild(permsList(m.permissions || {}));

    if (inst && inst.source === "local") c.appendChild(el("p", "market-note market-note-warn", T.local));
    const missing = inst && present[inst.id] === false;
    if (missing) c.appendChild(el("p", "market-note market-note-error", fmt(T.missing, { id: inst.id })));
    const newer = inst && cat && cmpVersion(cat.manifest.version, inst.version) > 0;
    const compatible = !cat || cmpVersion(coreVersion(), cat.manifest.minNeonFlare || "0.0.0") >= 0;
    if (newer) c.appendChild(el("p", "market-note", T.update + "v" + cat.manifest.version));
    if (cat && !compatible) c.appendChild(el("p", "market-note market-note-warn", T.needs + cat.manifest.minNeonFlare));

    const actions = el("div", "market-actions");
    if (!inst && cat && compatible) {
      actions.appendChild(button(T.btnInstall, "market-btn-install", () => showCommand("install", cat.manifest, T.cmdInstall)));
      actions.appendChild(button(T.btnZip, "market-btn-zip", () => zip(cat)));
    }
    if (inst) {
      if (inst.enabled) actions.appendChild(button(T.btnDisable, "market-btn-toggle", () => toggle(inst, false)));
      else {
        const b = button(T.btnEnable, "market-btn-toggle", () => toggle(inst, true));
        if (missing) { b.disabled = true; b.setAttribute("data-locked", "1"); }
        actions.appendChild(b);
      }
      if (newer && compatible) {
        actions.appendChild(button(T.btnUpdate, "market-btn-update", () => showCommand("install", cat.manifest, T.cmdUpdate)));
        actions.appendChild(button(T.btnZip, "market-btn-zip", () => zip(cat)));
      }
      actions.appendChild(button(T.btnUninstall, "market-btn-uninstall", () => showCommand("uninstall", inst, T.cmdUninstall)));
      if (pluginDataKeys(inst).length) actions.appendChild(button(T.btnWipe, "market-btn-wipe", () => wipe(inst)));
    }
    c.appendChild(actions);
    return c;
  }

  function render() {
    root.innerHTML = "";
    root.appendChild(el("h1", "market-title", T.title));
    root.appendChild(el("p", "market-intro", T.intro));
    if (location.protocol === "file:" && /firefox/i.test(navigator.userAgent)) {
      root.appendChild(el("p", "market-status market-status-warn", T.ffWarn));
    }
    const status = el("p", "market-status");
    status.id = "marketStatus";
    status.setAttribute("role", "status");
    status.hidden = true;
    root.appendChild(status);
    const cmdBox = el("div", "market-cmd");
    cmdBox.id = "marketCmd";
    cmdBox.hidden = true;
    root.appendChild(cmdBox);

    const installed = P ? P.list() : [];
    const byId = {};
    if (catalog) catalog.entries.forEach((e) => { byId[e.manifest.id] = e; });

    // Une seule grille « Plugins » : cartes côte à côte, les installés
    // d'abord, puis ceux du catalogue (le badge de chaque carte dit son état).
    // Les deux conteneurs gardent leur id (tests, ProjetTest/tests/test_market.py)
    // mais sont en display: contents : leurs cartes vivent dans la grille commune.
    const head = el("div", "market-section-row");
    head.appendChild(el("h2", "market-section", T.plugins));
    if (catalogState !== "off") head.appendChild(button(T.refresh, "market-btn-refresh", refreshCatalog));
    root.appendChild(head);

    const grid = el("div", "market-grid market-grid-all");
    const grid1 = el("div", "market-subgrid");
    grid1.id = "marketInstalled";
    installed.forEach((p) => grid1.appendChild(card(p, byId[p.id] || null)));
    grid.appendChild(grid1);

    const grid2 = el("div", "market-subgrid");
    grid2.id = "marketCatalog";
    let fresh = [];
    if (catalogState === "off") grid2.appendChild(el("p", "market-hint", T.catalogOff));
    else if (catalogState === "loading") grid2.appendChild(el("p", "market-hint", T.catalogLoading));
    else if (catalogState === "error") grid2.appendChild(el("p", "market-status market-status-error", catalogError));
    else {
      fresh = catalog.entries.filter((e) => !installed.some((p) => p.id === e.manifest.id));
      fresh.forEach((e) => grid2.appendChild(card(null, e)));
      if (!catalog.entries.length) grid2.appendChild(el("p", "market-hint", T.catalogEmpty));
    }
    if (!installed.length && !fresh.length) grid1.appendChild(el("p", "market-hint", T.noneInstalled));
    grid.appendChild(grid2);
    root.appendChild(grid);
    // Entrées refusées : sous la grille, pas comme une carte.
    if (catalogState === "ok") {
      catalog.rejected.forEach((r) => root.appendChild(el("p", "market-status market-status-warn", T.errEntry + r)));
    }
    if (catalogState !== "off") root.appendChild(el("p", "market-privacy", T.catalogPrivacy));
  }

  /* ---------- Actions ---------- */

  async function refreshCatalog() {
    if (!catalogBase || !publicKey) { catalogState = "off"; render(); return; }
    catalogState = "loading";
    render();
    try {
      catalog = await loadCatalog();
      // Icônes : vérifiées comme le reste avant d'être affichées.
      for (const e of catalog.entries) {
        const f = e.manifest.icon && e.files.find((x) => x.path === e.manifest.icon);
        if (!f) continue;
        try {
          const bytes = await fetchBytes(catalogBase + e.dir + "/" + f.path);
          if (bytes.length === f.size && (await sha256Hex(bytes)) === f.sha256) {
            e.iconUrl = URL.createObjectURL(new Blob([bytes], { type: /\.svg$/.test(f.path) ? "image/svg+xml" : "image/png" }));
          }
        } catch (err) { /* pas d'icône */ }
      }
      catalogState = "ok";
    } catch (e) {
      catalog = null;
      catalogState = "error";
      catalogError = e.signature ? T.errSig : T.errFetch + (e && e.message);
    }
    render();
  }

  async function run(fn) {
    if (busy) return;
    busy = true;
    try {
      await fn();
    } catch (e) {
      setStatus(e && e.message ? (e.name === "NotAllowedError" || e.name === "InvalidModificationError" ? T.errWrite + e.message : e.message) : String(e), "error");
    } finally {
      busy = false;
      document.querySelectorAll("#marketRoot button:not([data-locked])").forEach((b) => { b.disabled = false; });
    }
  }

  function zip(cat) {
    run(async () => {
      if (cmpVersion(coreVersion(), cat.manifest.minNeonFlare || "0.0.0") < 0) throw new Error(T.errVersion);
      setStatus(T.working, "info");
      const files = await downloadPlugin(cat);
      const name = downloadZip(cat, files, catalog);
      setStatus(fmt(T.zipOk, { file: name }), "ok");
    });
  }

  function toggle(p, on) {
    run(async () => {
      if (!P.setEnabled(p.id, on)) throw new Error(T.errWrite + "localStorage");
      let msg = on ? T.enabledReload : T.disabledReload;
      if (on && p.dashboard && typeof createPluginDashboard === "function") {
        const exists = typeof getDashboards === "function" && getDashboards().some((d) => d.id === p.dashboard.id);
        if (!exists && confirm(fmt(T.proposeDash, { name: p.dashboard.name }))) {
          if (createPluginDashboard(p.id)) msg += " " + fmt(T.dashCreated, { name: p.dashboard.name });
        }
      }
      if (typeof notifyDashboardsChanged === "function") notifyDashboardsChanged(); // menu latéral : tableau du plugin montré / masqué
      render();
      setStatus(msg, "ok");
    });
  }

  function wipe(p) {
    run(async () => {
      if (!confirm(fmt(T.confirmWipe, { name: label(p.name, p.id) }))) return;
      const n = wipePluginData(p);
      render();
      setStatus(fmt(T.wiped, { n: n }), "ok");
    });
  }


  // Exposé pour les tests (ProjetTest/tests/test_market.py) : fonctions pures.
  window.NeonFlareMarket = Object.freeze({
    validateEntry: validateEntry,
    cmpVersion: cmpVersion,
    parseConfig: parseConfig,
    configSource: configSource,
    crc32: crc32,
    pluginCommand: pluginCommand,
    downloadPlugin: (entry) => downloadPlugin(entry),
    catalog: () => catalog,
  });

  // Fichiers d'un plugin inscrit bien présents ? Sous file:// une page ne
  // peut ni lister un dossier ni lire un fichier : on charge son ICÔNE
  // (<img>) ou, à défaut, sa feuille de style (<link media="not all"> :
  // téléchargée, jamais appliquée). Jamais un script : rien n'est exécuté.
  // null = rien à tester (ni icône ni style).
  function probe(p) {
    return new Promise((resolve) => {
      const dir = "../plugins/" + p.id + "/";
      const done = (v) => { clearTimeout(timer); resolve(v); };
      const timer = setTimeout(() => resolve(null), 5000);
      if (p.icon) {
        const img = new Image();
        img.onload = () => done(true);
        img.onerror = () => done(false);
        img.src = dir + p.icon;
      } else if (p.styles && p.styles.length) {
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.media = "not all";
        link.onload = () => { link.remove(); done(true); };
        link.onerror = () => { link.remove(); done(false); };
        link.href = dir + p.styles[0];
        document.head.appendChild(link);
      } else {
        done(null);
      }
    });
  }

  async function probeAll() {
    const list = P ? P.list() : [];
    const results = await Promise.all(list.map((p) => probe(p)));
    let changed = false;
    list.forEach((p, i) => { if (present[p.id] !== results[i]) { present[p.id] = results[i]; changed = true; } });
    if (changed && !busy) render();
  }

  if (!root) return;
  if (catalogBase && publicKey) refreshCatalog(); else render();
  probeAll();
})();
