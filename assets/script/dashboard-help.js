/* Aide contextuelle des panneaux du Dashboard (2026-11-10).

   Un bouton « ? » est ajouté dans l'en-tête de chaque .dash-panel dont
   l'id figure dans HELP ci-dessous (juste avant le bouton « – »). Un clic
   ouvre une fenêtre : à quoi sert le panneau, comment l'utiliser, ce
   qu'il faut savoir. Fermeture : ×, Échap, clic à côté.

   - Contenu FR/EN ici même (choisi par getSavedLang()), rendu UNIQUEMENT avec textContent : aucun HTML.
   - Ajouter un panneau = ajouter une entrée HELP dont la clé est l'id
     du panneau (= la clé de DASHBOARD_SECTIONS dans dashboards.js). Un
     plugin apporte l'aide de ses panneaux (panels[].help, voir plus bas).
   - Le Shells overlay est dessiné par index.html AU-DESSUS de cette
     iframe : on envoie "tool-modal-state" comme pentest-quick-add.js
     pour qu'il passe derrière tant que la fenêtre est ouverte.
   - dashboard-layout.js ignore un mousedown sur .dash-help-btn (sinon
     le clic démarrerait un glisser-déposer du panneau).
   - Masquable : Paramètres › Interface › Aide des panneaux
     (/settings.html/dashHelpButtons = "0"). */

(function () {
  "use strict";

  const L = (typeof getSavedLang === "function" && getSavedLang() === "en") ? "en" : "fr";

  const UI = {
    fr: { what: "À quoi ça sert", how: "Comment l'utiliser", notes: "À savoir", close: "Fermer", btn: "Aide : ",
      common: "Panneau : glisser l'en-tête pour le déplacer, coin bas-droit pour le redimensionner, « – » pour le replier, « 📌 » pour l'épingler (verrouillé : ni déplacement ni redimensionnement, et « ⟲ Disposition » ne le remet pas à zéro), « ☰ Panneaux » pour l'afficher ou le masquer sur ce tableau." },
    en: { what: "What it does", how: "How to use it", notes: "Good to know", close: "Close", btn: "Help: ",
      common: "Panel: drag the header to move it, bottom-right corner to resize, \"–\" to collapse, \"📌\" to pin it (locked: no move, no resize, and \"⟲ Layout\" won't reset it), \"☰ Panels\" to show or hide it on this dashboard." },
  }[L];

  // { id: { fr: {title, what, how[], notes[]}, en: {...} } }
  const HELP = {
    panelShells: {
      fr: {
        title: "Shells",
        what: "De vrais terminaux (Bash, Zsh, PowerShell) intégrés au tableau de bord. Ils continuent de tourner quand vous changez de page ou de tableau.",
        how: [
          "Lancez les terminaux sur la machine : scripts/ttyd-shells.sh start (sous Windows : le wrapper WSL dans scripts/wsl/).",
          "Cliquez « + SHELL » dans la barre du haut et choisissez Bash, Zsh ou PowerShell.",
          "Chaque fenêtre se renomme (clic sur son titre), se ferme, et se retrouve au prochain chargement.",
        ],
        notes: [
          "Le panneau n'apparaît que lorsqu'au moins un shell est ouvert.",
          "Les terminaux passent par un proxy local à jeton : seul ce tableau de bord peut s'y connecter.",
          "« Copier vers le shell » (Outils, OSINT…) colle la commande sans l'exécuter : relisez-la, puis appuyez sur Entrée.",
        ],
      },
      en: {
        title: "Shells",
        what: "Real terminals (Bash, Zsh, PowerShell) embedded in the dashboard. They keep running when you switch pages or dashboards.",
        how: [
          "Start the terminals on the machine: scripts/ttyd-shells.sh start (on Windows: the WSL wrapper in scripts/wsl/).",
          "Click \"+ SHELL\" in the top bar and pick Bash, Zsh or PowerShell.",
          "Each window can be renamed (click its title) and closed, and comes back on the next load.",
        ],
        notes: [
          "The panel only shows while at least one shell is open.",
          "Terminals go through a local token proxy: only this dashboard can connect to them.",
          "\"Copy to shell\" (Tools, OSINT…) pastes a command without running it: review it, then press Enter.",
        ],
      },
    },
    panelNetwork: {
      fr: {
        title: "Réseau",
        what: "Une carte par nœud (serveur, service, appareil) avec son état : joignable ou non.",
        how: [
          "Ajoutez, modifiez ou retirez des nœuds dans Paramètres › Config Network.",
          "L'état est vérifié au chargement ; chaque vérification s'inscrit dans le System log.",
          "Cliquez une carte pour ouvrir le service dans un nouvel onglet.",
        ],
        notes: [
          "Le test se fait depuis le navigateur, sans serveur : il distingue « quelque chose répond » de « rien ne répond », pas un 200 d'un 404.",
          "Un https au certificat auto-signé non encore accepté paraît hors ligne, tout comme un http quand la page elle-même est en https.",
        ],
      },
      en: {
        title: "Network",
        what: "One card per node (server, service, device) with its status: reachable or not.",
        how: [
          "Add, edit or remove nodes in Settings › Config Network.",
          "Status is checked on load; every check is written to the System log.",
          "Click a card to open the service in a new tab.",
        ],
        notes: [
          "The check runs from the browser, with no backend: it tells \"something answers\" from \"nothing answers\", not a 200 from a 404.",
          "An https target with a self-signed certificate not yet accepted shows as offline, as does an http target when this page is served over https.",
        ],
      },
    },
    panelFs: {
      fr: {
        title: "Explorateur",
        what: "Un gestionnaire de fichiers visuel qui pilote un shell ouvert : local, ou reverse shell capturé dedans.",
        how: [
          "Ouvrez d'abord un shell (« + SHELL »), puis choisissez-le dans la liste de l'explorateur.",
          "Naviguez en cliquant un dossier ou le fil d'Ariane ; affichez les fichiers cachés, les permissions, un aperçu des fichiers texte.",
          "⟲ resynchronise (dossier courant et liste).",
        ],
        notes: [
          "Les actions de lecture (lister, lire, sonder) s'exécutent automatiquement dans le shell choisi ; chaque commande et sa sortie restent visibles dans le Journal des commandes.",
          "Pendant une lecture, le terminal visible se redimensionne brièvement : c'est normal.",
        ],
      },
      en: {
        title: "Explorer",
        what: "A visual file manager driving an open shell: a local one, or a reverse shell caught in it.",
        how: [
          "Open a shell first (\"+ SHELL\"), then pick it in the explorer's list.",
          "Browse by clicking a folder or the breadcrumb; show hidden files, permissions, a preview of text files.",
          "⟲ resyncs (current folder and listing).",
        ],
        notes: [
          "Read actions (list, read, probe) run automatically in the chosen shell; every command and its output stay visible in the Command journal.",
          "During a read, the visible terminal briefly resizes: that is expected.",
        ],
      },
    },
    panelTools: {
      fr: {
        title: "Outils",
        what: "Votre aide-mémoire pentest : une tuile par catégorie d'outils (commandes prêtes à copier).",
        how: [
          "Cliquez une tuile pour ouvrir sa fiche dans une fenêtre.",
          "Copiez une commande, ou envoyez-la vers un shell ouvert.",
          "Ajoutez vos propres catégories dans Paramètres › Config Tools.",
        ],
        notes: ["Rien ne s'exécute tout seul : une commande envoyée vers un shell attend votre Entrée."],
      },
      en: {
        title: "Tools",
        what: "Your pentest cheat sheet: one tile per tool category (ready-to-copy commands).",
        how: [
          "Click a tile to open its sheet in a window.",
          "Copy a command, or send it to an open shell.",
          "Add your own categories in Settings › Config Tools.",
        ],
        notes: ["Nothing runs on its own: a command sent to a shell waits for your Enter."],
      },
    },
    panelDevSecOps: {
      fr: {
        title: "DevSecOps",
        what: "Même principe qu'Outils, pour le cloud et la chaîne CI/CD : AWS, Azure, Docker, Kubernetes, Terraform…",
        how: [
          "Cliquez une tuile pour ouvrir ses commandes.",
          "Gérez les catégories dans Paramètres › Config DevSecOps.",
        ],
        notes: ["Masqué par défaut : activez-le via « ☰ Panneaux »."],
      },
      en: {
        title: "DevSecOps",
        what: "Same idea as Tools, for cloud and CI/CD: AWS, Azure, Docker, Kubernetes, Terraform…",
        how: [
          "Click a tile to open its commands.",
          "Manage categories in Settings › Config DevSecOps.",
        ],
        notes: ["Hidden by default: turn it on via \"☰ Panels\"."],
      },
    },
    panelWebsite: {
      fr: {
        title: "Website",
        what: "Vos favoris, rangés en catégories (une tuile = un groupe de liens).",
        how: [
          "Cliquez une tuile pour voir ses liens ; chaque lien s'ouvre dans un nouvel onglet.",
          "Créez ou modifiez les catégories dans Paramètres › Config Website.",
          "La catégorie « More » regroupe les ressources externes (normes, guides).",
        ],
        notes: [],
      },
      en: {
        title: "Website",
        what: "Your bookmarks, grouped in categories (one tile = one group of links).",
        how: [
          "Click a tile to see its links; each link opens in a new tab.",
          "Create or edit categories in Settings › Config Website.",
          "The \"More\" category holds external resources (standards, guides).",
        ],
        notes: [],
      },
    },
    panelGrc: {
      fr: {
        title: "Couverture GRC",
        what: "L'avancement de votre programme GRC : une barre par domaine (cases cochées des checklists), plus une liste « À faire ».",
        how: [
          "Cliquez un domaine pour ouvrir sa page GRC.",
          "« À faire » liste ce qui est à revoir, les ruptures de chaîne graves et les échéances proches : cliquez un élément pour y aller.",
        ],
        notes: [
          "Le pourcentage suit les checklists des pages GRC : cochez-y les éléments réalisés.",
          "La version compacte (barre dans l'en-tête) s'active à part dans « ☰ Panneaux ».",
        ],
      },
      en: {
        title: "GRC coverage",
        what: "Progress of your GRC programme: one bar per domain (ticked checklist items), plus a \"To do\" list.",
        how: [
          "Click a domain to open its GRC page.",
          "\"To do\" lists items to review, serious chain breaks and upcoming deadlines: click one to go there.",
        ],
        notes: [
          "The percentage follows the checklists of the GRC pages: tick completed items there.",
          "The compact version (bar in the header) is toggled separately in \"☰ Panels\".",
        ],
      },
    },
    panelUpcomingReviews: {
      fr: {
        title: "Prochaines revues",
        what: "Les 5 prochaines dates de revue des registres Actifs et Risques.",
        how: [
          "Renseignez une date de prochaine revue sur un actif ou un risque : elle apparaît ici.",
          "Une date dépassée est marquée « en retard ».",
        ],
        notes: ["Vide tant qu'aucune date de revue n'est saisie."],
      },
      en: {
        title: "Upcoming reviews",
        what: "The next 5 review dates from the Assets and Risks registers.",
        how: [
          "Set a next review date on an asset or a risk: it shows here.",
          "A past date is flagged \"overdue\".",
        ],
        notes: ["Empty until a review date is entered."],
      },
    },
    panelLog: {
      fr: {
        title: "System log",
        what: "Le fil chronologique du tableau de bord : vérifications réseau, commandes de l'explorateur, liens OSINT ouverts…",
        how: ["Lisez-le de haut en bas ; la couleur indique le résultat (succès, échec, en attente)."],
        notes: ["Le détail complet d'une commande de l'explorateur reste dans son propre Journal des commandes."],
      },
      en: {
        title: "System log",
        what: "The dashboard's timeline: network checks, explorer commands, OSINT links opened…",
        how: ["Read it top to bottom; the colour shows the outcome (success, failure, pending)."],
        notes: ["The full detail of an explorer command stays in its own Command journal."],
      },
    },
  };

  // Aide des panneaux de plugins activés (panels[].help dans
  // NeonFlarePlugins.register) -- même forme { fr: {...}, en: {...} },
  // sans jamais remplacer l'aide d'un panneau du cœur.
  if (typeof window.NeonFlarePlugins === "object" && window.NeonFlarePlugins) {
    const extra = window.NeonFlarePlugins.help();
    Object.keys(extra).forEach((id) => {
      const h = extra[id];
      if (HELP[id] || !h || typeof h !== "object") return;
      const ok = (x) => x && typeof x === "object" && typeof x.title === "string";
      if (ok(h.fr) || ok(h.en)) HELP[id] = { fr: ok(h.fr) ? h.fr : h.en, en: ok(h.en) ? h.en : h.fr };
    });
  }

  let modal = null;
  let lastBtn = null;

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function section(title, items, ordered) {
    if (!items || (Array.isArray(items) && !items.length)) return null;
    const wrap = el("section", "dash-help-section");
    wrap.appendChild(el("h3", "dash-help-h", title));
    if (typeof items === "string") {
      wrap.appendChild(el("p", "dash-help-p", items));
    } else {
      const list = el(ordered ? "ol" : "ul", "dash-help-list");
      items.forEach((t) => list.appendChild(el("li", null, t)));
      wrap.appendChild(list);
    }
    return wrap;
  }

  function onKey(e) {
    if (e.key === "Escape") close();
  }

  function close() {
    if (!modal) return;
    modal.remove();
    modal = null;
    const ov = document.getElementById("overlay");
    if (ov) ov.style.display = "none";
    document.removeEventListener("keydown", onKey);
    if (window.top !== window.self) window.top.postMessage({ type: "tool-modal-state", open: false }, "*");
    if (lastBtn) lastBtn.focus();
  }

  function open(id, btn) {
    const h = HELP[id] && HELP[id][L];
    if (!h) return;
    close();
    lastBtn = btn || null;

    modal = el("div", "modal-overlay dash-help-overlay");
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    const box = el("div", "modal dash-help-modal");
    const titleId = "dashHelpTitle";
    modal.setAttribute("aria-labelledby", titleId);

    const x = el("button", "dash-help-close", "×");
    x.type = "button";
    x.setAttribute("aria-label", UI.close);
    x.addEventListener("click", close);

    const title = el("div", "modal-title", h.title);
    title.id = titleId;
    box.append(x, title);
    [section(UI.what, h.what), section(UI.how, h.how, true), section(UI.notes, h.notes)]
      .forEach((s) => { if (s) box.appendChild(s); });
    box.appendChild(el("p", "dash-help-common", UI.common));

    modal.appendChild(box);
    // Clic à côté de la boîte (sur le fond de .modal-overlay) = fermer.
    modal.addEventListener("click", (e) => { if (e.target === modal) close(); });
    document.body.appendChild(modal);
    modal.style.display = "flex";
    const ov = document.getElementById("overlay");
    if (ov) ov.style.display = "block";
    document.addEventListener("keydown", onKey);
    if (window.top !== window.self) window.top.postMessage({ type: "tool-modal-state", open: true }, "*");
    x.focus();
  }

  document.querySelectorAll(".dash-panel").forEach((panel) => {
    const h = HELP[panel.id] && HELP[panel.id][L];
    const header = panel.querySelector(".dash-panel-header");
    if (!h || !header || header.querySelector(".dash-help-btn")) return;
    const btn = el("button", "dash-help-btn", "?");
    btn.type = "button";
    btn.title = UI.btn + h.title;
    btn.setAttribute("aria-label", UI.btn + h.title);
    btn.addEventListener("click", (e) => { e.stopPropagation(); open(panel.id, btn); });
    const collapse = header.querySelector(".dash-collapse-btn");
    header.insertBefore(btn, collapse || null);
  });

  // Paramètres › Interface › Aide des panneaux : "0" = boutons masqués.
  // Relu à chaque événement "storage" (Paramètres ouvert dans un autre
  // onglet ou cadre) : pas besoin de recharger le Dashboard.
  const PREF_KEY = "/settings.html/dashHelpButtons";
  function applyPref() {
    let off = false;
    try { off = localStorage.getItem(PREF_KEY) === "0"; } catch (e) { /* défaut : affiché */ }
    document.body.classList.toggle("dash-help-off", off);
    if (off) close();
  }
  applyPref();
  window.addEventListener("storage", (e) => { if (e.key === PREF_KEY || e.key === null) applyPref(); });

  window.DashboardHelp = { open: open, close: close, ids: Object.keys(HELP) };
})();
