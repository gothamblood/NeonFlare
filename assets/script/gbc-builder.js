/* Step-by-step command builder for the Gothamblood Crawler (gbc), injected
   into its cheat-sheet card on tools/recon.html. One question per step; the
   last step shows the assembled command with Copy / Shell buttons.

   UI is English on purpose (tool-facing). Classic script, no inline handlers
   -> fine under the page's CSP script-src 'self'. Reuses the shared .modal /
   .modal-overlay styles from style.css; builder-specific bits live in
   assets/css/gbc-builder.css.

   "Shell" speaks the same postMessage the cheat-sheet's own Shell widget uses
   (shell-copy-request to window.top -> shells-host.js), so the built command
   lands on a real terminal. "Copy" uses execCommand (works under file://,
   where navigator.clipboard hangs -- see copy-commands.js). */
(function () {
  "use strict";

  const EXTENSIONS = [
    "php", "txt", "html", "bak", "old", "env", "conf", "config",
    "ini", "yml", "json", "sql", "db", "zip", "gz", "log", "phps", "inc",
  ];

  const state = {
    scheme: "http",         // http | https | auto
    exts: ["php", "txt"],
    depth: "3",
    depthUnlimited: false,
    threads: "20",
    insecure: false,
    recurseForbidden: false,
    proxy: "",
    delay: "",
    output: false,
    json: false,
  };

  // Target IP and wordlist are NOT asked here: they come from the recon panel's
  // own Host (<IP>) / Wordlist (<wordlist>) bar (copy-commands.js). The command
  // keeps those placeholders; resolveCommand() fills them from the same
  // localStorage keys when copying / sending to a shell.
  // The recon page runs inside a dashboard panel iframe, where position:fixed is
  // trapped in the panel. When embedded we relay the open request to the top
  // window (index.html, which loads this script too) so the wizard floats over
  // the whole app; standalone opens here. panelOverride carries the panel's
  // Host/Wordlist values across the iframe boundary (different file:// origin).
  const EMBEDDED = window.self !== window.top;
  let panelOverride = null;

  function panelValues() {
    const hostEl = document.getElementById("hostIpInput");
    const ip = ((hostEl && hostEl.value) || localStorage.getItem("/tools/hostIP") || "").trim();
    const wl = (localStorage.getItem("/tools/wordlistPath") || "").trim();
    return { ip: ip, wl: wl };
  }

  function resolveCommand(cmd) {
    const pv = panelOverride || panelValues();
    if (pv.ip) cmd = cmd.split("<IP>").join(pv.ip);
    if (pv.wl) cmd = cmd.split("<wordlist>").join(pv.wl);
    return cmd;
  }

  // Assemble the gbc command line from the current answers. <IP> / <wordlist>
  // stay as placeholders (resolved from the panel bar at copy/shell time).
  function buildCommand() {
    const scheme = state.scheme === "auto" ? "http" : state.scheme;
    const parts = ["gbc", scheme + "://<IP>/"];

    parts.push("-w", "<wordlist>");
    if (state.exts.length) parts.push("-x", state.exts.join(","));
    parts.push("-t", (state.threads || "20").trim());
    parts.push("-d", state.depthUnlimited ? "-1" : (state.depth || "3").trim());

    if (state.scheme === "auto") parts.push("--auto-scheme");
    // -k once: explicit, or implied by proxying/https through Burp
    if (state.insecure || (state.proxy.trim() && state.scheme === "https")) parts.push("-k");
    if (state.recurseForbidden) parts.push("--recurse-forbidden");
    if (state.proxy.trim()) parts.push("--proxy", state.proxy.trim());
    if (state.delay.trim()) parts.push("--delay", state.delay.trim());
    if (state.output) parts.push("-o", "found.txt");
    if (state.json) parts.push("--json", "results.json");

    return parts.join(" ");
  }

  // ---- small DOM helpers ---------------------------------------------------
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function field(labelText, control, hint) {
    const wrap = el("div", "gbcb-field");
    wrap.appendChild(el("label", "gbcb-label", labelText));
    wrap.appendChild(control);
    if (hint) wrap.appendChild(el("div", "gbcb-hint", hint));
    return wrap;
  }

  function textInput(value, placeholder, onInput) {
    const i = el("input", "gbcb-input");
    i.type = "text";
    i.value = value || "";
    if (placeholder) i.placeholder = placeholder;
    i.addEventListener("input", () => onInput(i.value));
    return i;
  }

  function radioGroup(name, options, current, onChange) {
    const g = el("div", "gbcb-radios");
    options.forEach((o) => {
      const lab = el("label", "gbcb-radio");
      const r = el("input");
      r.type = "radio";
      r.name = name;
      r.value = o.value;
      r.checked = o.value === current;
      r.addEventListener("change", () => { if (r.checked) onChange(o.value); });
      lab.appendChild(r);
      lab.appendChild(el("span", null, o.label));
      g.appendChild(lab);
    });
    return g;
  }

  // ---- steps ---------------------------------------------------------------
  // Each step: { title, render(body), valid() } -- valid() gates Next.
  const STEPS = [
    {
      title: "Scheme",
      render(body) {
        body.appendChild(field(
          "Which protocol?",
          radioGroup("gbcb-scheme", [
            { value: "http", label: "http://  (port 80)" },
            { value: "https", label: "https://  (port 443)" },
            { value: "auto", label: "Auto-detect  (--auto-scheme: switch if the given one is closed)" },
          ], state.scheme, (v) => { state.scheme = v; if (v === "https") state.insecure = true; }),
          "Not sure which is open? Pick Auto-detect, or check first with nmap -p80,443,8080."
        ));
      },
      valid() { return true; },
    },
    {
      title: "Extensions",
      render(body) {
        const grid = el("div", "gbcb-checkgrid");
        EXTENSIONS.forEach((x) => {
          const lab = el("label", "gbcb-check");
          const c = el("input");
          c.type = "checkbox";
          c.checked = state.exts.includes(x);
          c.addEventListener("change", () => {
            if (c.checked) { if (!state.exts.includes(x)) state.exts.push(x); }
            else { state.exts = state.exts.filter((e) => e !== x); }
          });
          lab.appendChild(c);
          lab.appendChild(el("span", null, x));
          grid.appendChild(lab);
        });
        body.appendChild(field("Append these extensions (-x)", grid,
          "Each one adds a request per word — more extensions = slower. None is fine for a first pass."));
      },
      valid() { return true; },
    },
    {
      title: "Depth & threads",
      render(body) {
        const depth = el("input", "gbcb-input gbcb-num");
        depth.type = "number"; depth.min = "0"; depth.value = state.depth;
        depth.disabled = state.depthUnlimited;
        depth.addEventListener("input", () => { state.depth = depth.value; });

        const unlim = el("label", "gbcb-check");
        const uc = el("input"); uc.type = "checkbox"; uc.checked = state.depthUnlimited;
        uc.addEventListener("change", () => { state.depthUnlimited = uc.checked; depth.disabled = uc.checked; });
        unlim.appendChild(uc); unlim.appendChild(el("span", null, "Unlimited (-d -1)"));

        const dwrap = el("div", "gbcb-row");
        dwrap.appendChild(depth); dwrap.appendChild(unlim);
        body.appendChild(field("Recursion depth (-d)", dwrap, "Deeper = exponentially more requests. Start at 1–2 when unsure."));

        const threads = el("input", "gbcb-input gbcb-num");
        threads.type = "number"; threads.min = "1"; threads.value = state.threads;
        threads.addEventListener("input", () => { state.threads = threads.value; });
        body.appendChild(field("Threads (-t)", threads, "20 is a safe default; a single box often chokes above 40."));
      },
      valid() { return true; },
    },
    {
      title: "Extra options",
      render(body) {
        const mk = (labelText, checked, onChange) => {
          const lab = el("label", "gbcb-check gbcb-check-wide");
          const c = el("input"); c.type = "checkbox"; c.checked = checked;
          c.addEventListener("change", () => onChange(c.checked));
          lab.appendChild(c); lab.appendChild(el("span", null, labelText));
          return lab;
        };
        body.appendChild(mk("-k  skip TLS cert verification", state.insecure, (v) => { state.insecure = v; }));
        body.appendChild(mk("--recurse-forbidden  descend into 403 directories", state.recurseForbidden, (v) => { state.recurseForbidden = v; }));
        body.appendChild(mk("-o found.txt  save plain-text results", state.output, (v) => { state.output = v; }));
        body.appendChild(mk("--json results.json  save JSON results", state.json, (v) => { state.json = v; }));
        body.appendChild(field("Proxy (--proxy, e.g. Burp)",
          textInput(state.proxy, "http://127.0.0.1:8080", (v) => { state.proxy = v; }),
          "Set this to route through Burp (adds -k automatically for https)."));
        body.appendChild(field("Delay between requests (--delay, seconds)",
          textInput(state.delay, "0.1", (v) => { state.delay = v; }),
          "Leave empty for full speed; set e.g. 0.1 to be gentle / dodge rate limits."));
      },
      valid() { return true; },
    },
    {
      title: "Review & run",
      review: true,
      render(body) {
        const resolved = resolveCommand(buildCommand());
        const pre = el("pre", "gbcb-command");
        pre.textContent = resolved;
        body.appendChild(pre);

        if (resolved.includes("<IP>") || resolved.includes("<wordlist>")) {
          body.appendChild(el("div", "gbcb-hint",
            "Target and/or wordlist come from the panel’s Host (<IP>) / Wordlist bar above — set them there and they fill in here."));
        }

        const actions = el("div", "gbcb-actions");
        const copyBtn = el("button", "gbcb-btn gbcb-btn-primary", "Copy");
        copyBtn.type = "button";
        copyBtn.addEventListener("click", () => {
          copyText(resolveCommand(buildCommand()));
          copyBtn.textContent = "Copied";
          setTimeout(() => { copyBtn.textContent = "Copy"; }, 1000);
        });
        const shellBtn = el("button", "gbcb-btn", "Shell");
        shellBtn.type = "button";
        shellBtn.title = "Open a new shell and paste the command there";
        shellBtn.addEventListener("click", () => {
          sendToShell(resolveCommand(buildCommand()));
          shellBtn.textContent = "Sent";
          setTimeout(() => { shellBtn.textContent = "Shell"; }, 1000);
        });
        actions.appendChild(copyBtn);
        actions.appendChild(shellBtn);
        body.appendChild(actions);
      },
      valid() { return true; },
    },
  ];

  // ---- copy / shell (same mechanisms as copy-commands.js) ------------------
  function copyText(text) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.top = "-1000px";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); } catch (e) { /* no-op */ }
    document.body.removeChild(ta);
  }

  function sendToShell(command) {
    window.top.postMessage(
      { type: "shell-copy-request", shellType: null, slot: null, text: command, forceNew: true },
      "*",
    );
  }

  // ---- modal / wizard shell ------------------------------------------------
  let overlay = null;
  let current = 0;

  function signalModal(open) {
    if (window.self === window.top) {
      window.postMessage({ type: "tool-modal-state", open: open }, "*");
    }
  }

  function closeModal() {
    if (!overlay) return;
    overlay.remove();
    overlay = null;
    document.removeEventListener("keydown", onKey);
    signalModal(false);
    panelOverride = null;
  }

  function onKey(e) {
    if (e.key === "Escape") closeModal();
  }

  function renderStep() {
    const step = STEPS[current];
    const box = overlay.querySelector(".gbcb-box");
    box.innerHTML = "";

    const x = el("button", "gbcb-close", "×");
    x.type = "button";
    x.setAttribute("aria-label", "Close");
    x.addEventListener("click", closeModal);
    box.appendChild(x);

    box.appendChild(el("div", "gbcb-steplabel", `Step ${current + 1} / ${STEPS.length}`));
    box.appendChild(el("div", "modal-title", step.title));

    const body = el("div", "gbcb-body");
    step.render(body);
    box.appendChild(body);

    const nav = el("div", "gbcb-nav");
    const back = el("button", "gbcb-btn", "Back");
    back.type = "button";
    back.disabled = current === 0;
    back.addEventListener("click", () => { if (current > 0) { current--; renderStep(); } });
    nav.appendChild(back);

    if (!step.review) {
      const next = el("button", "gbcb-btn gbcb-btn-primary", "Next");
      next.type = "button";
      next.addEventListener("click", () => {
        if (!step.valid()) { next.classList.add("gbcb-shake"); setTimeout(() => next.classList.remove("gbcb-shake"), 400); return; }
        if (current < STEPS.length - 1) { current++; renderStep(); }
      });
      nav.appendChild(next);
    } else {
      const done = el("button", "gbcb-btn", "Close");
      done.type = "button";
      done.addEventListener("click", closeModal);
      nav.appendChild(done);
    }
    box.appendChild(nav);
  }

  function openModal(ov) {
    panelOverride = ov || null;
    current = 0;
    overlay = el("div", "gbcb-overlay");
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    const box = el("div", "gbcb-box");
    overlay.appendChild(box);
    overlay.addEventListener("click", (e) => { if (e.target === overlay) closeModal(); });
    document.body.appendChild(overlay);
    document.addEventListener("keydown", onKey);
    signalModal(true);
    renderStep();
  }

  // Launch from the gbc card: relay up when embedded, open here when standalone.
  function launchGbc() {
    if (EMBEDDED) {
      const pv = panelValues();
      window.top.postMessage({ type: "gbc-builder-open", ip: pv.ip, wl: pv.wl }, "*");
    } else {
      openModal();
    }
  }

  // Top window: open the gbc wizard on an embedded recon panel's behalf.
  function onTopMessage(e) {
    if (!e.data || e.data.type !== "gbc-builder-open") return;
    if (!e.source || (e.source !== window && e.source.top !== window)) return;
    openModal({ ip: (e.data.ip || "").trim(), wl: (e.data.wl || "").trim() });
  }

  // ---- inject the launcher button into the gbc card ------------------------
  function injectButton() {
    const cell = document.querySelector("#cmd-gbc .command-cell");
    if (!cell || cell.querySelector(".gbcb-launch")) return;
    const bar = el("div", "gbcb-launchbar");
    const btn = el("button", "gbcb-launch", "⚙ Command builder");
    btn.type = "button";
    btn.addEventListener("click", (e) => { e.stopPropagation(); launchGbc(); });
    bar.appendChild(btn);
    cell.insertBefore(bar, cell.firstChild);
  }

  if (!EMBEDDED) window.addEventListener("message", onTopMessage);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", injectButton);
  } else {
    injectButton();
  }
})();
