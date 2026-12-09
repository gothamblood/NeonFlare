/* Generic step-by-step command builder, shared by the cheat-sheet tool cards
   (tools/recon.html, tools/web.html, ...). Each tool registers a *spec* at the
   bottom of this file; the engine turns that spec into a wizard modal and
   injects a "⚙ Command builder" button into the matching tool card.

   This is the data-driven generalisation of gbc-builder.js: instead of coding a
   wizard per tool, a spec declares steps + fields, and one engine renders them.

   Reuses the .gbcb-* styles from assets/css/gbc-builder.css. Classic script, no
   inline handlers -> fine under the pages' CSP script-src 'self'. <IP> and
   <wordlist> placeholders are resolved from the panel's Host/Wordlist bar
   (copy-commands.js) at copy / shell time, exactly like the cheat-sheet lines.

   Spec shape:
     {
       tool:  "nmap",                     // matches the config tool id (#cmd-nmap)
       title: "nmap builder",
       steps: [ { title, fields: [ <field>, ... ] }, ... ],
       build: (v) => "nmap ...",          // v = { key: value } for every field
     }
   Field types:
     { type:"text",   key, label, default?, placeholder?, hint?, required? }
     { type:"number", key, label, default?, hint? }
     { type:"radio",  key, label, options:[{value,label}], default?, hint? }  -> string
     { type:"checks", key, label, options:[{value,label}], default?:[], hint? } -> array
     { type:"note",   text }
   Any field may carry showIf:(v)=>bool to appear only for certain earlier answers. */
(function () {
  "use strict";

  const registry = [];
  function register(spec) { registry.push(spec); }
  window.CommandBuilder = { register: register };

  // The tool cheat-sheet pages run inside a dashboard panel iframe (index.html
  // -> #frame -> tools/*.html). position:fixed is trapped in that panel, so a
  // wizard opened here would be clipped to the panel instead of floating over
  // the whole app. When embedded we therefore relay the open request up to the
  // top window (index.html), which loads this same script and renders the
  // wizard over the full viewport. Standalone (window.top === self) opens here.
  const EMBEDDED = window.self !== window.top;

  // ---- panel values (Host / Wordlist bar; same keys as copy-commands.js) ----
  function panelValues() {
    const hostEl = document.getElementById("hostIpInput");
    const ip = ((hostEl && hostEl.value) || localStorage.getItem("/tools/hostIP") || "").trim();
    const wl = (localStorage.getItem("/tools/wordlistPath") || "").trim();
    return { ip: ip, wl: wl };
  }

  // ---- placeholder resolution ----------------------------------------------
  // `ov` (overrides) carries the panel values across the iframe boundary when
  // the wizard runs in the top window; otherwise read them from this document.
  function resolveCommand(cmd, ov) {
    const pv = ov || panelValues();
    if (pv.ip) cmd = cmd.split("<IP>").join(pv.ip);
    if (pv.wl) cmd = cmd.split("<wordlist>").join(pv.wl);
    return cmd;
  }

  function specForId(id) {
    return registry.find((s) => (Array.isArray(s.tool) ? s.tool : [s.tool]).indexOf(id) !== -1);
  }

  // ---- DOM helpers ---------------------------------------------------------
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function fieldWrap(labelText, control, hint) {
    const wrap = el("div", "gbcb-field");
    if (labelText) wrap.appendChild(el("label", "gbcb-label", labelText));
    wrap.appendChild(control);
    if (hint) wrap.appendChild(el("div", "gbcb-hint", hint));
    return wrap;
  }

  // Render one field into `body`. onStructuralChange re-renders the step body
  // (for radio/checks, so showIf fields appear/disappear) without touching
  // text inputs mid-typing.
  function renderField(field, values, onStructuralChange, body) {
    if (field.showIf && !field.showIf(values)) return;

    if (field.type === "note") {
      body.appendChild(el("div", "gbcb-hint", field.text));
      return;
    }

    if (field.type === "text" || field.type === "number") {
      const i = el("input", "gbcb-input" + (field.type === "number" ? " gbcb-num" : ""));
      i.type = field.type === "number" ? "number" : "text";
      i.value = values[field.key] != null ? values[field.key] : "";
      if (field.placeholder) i.placeholder = field.placeholder;
      i.addEventListener("input", () => { values[field.key] = i.value; });
      body.appendChild(fieldWrap(field.label, i, field.hint));
      return;
    }

    // password-or-wordlist: a text input plus a "use panel wordlist" checkbox.
    // When ticked, the value becomes the <wordlist> placeholder (resolved from
    // the panel, same as cheat-sheet lines) and the text input is disabled.
    if (field.type === "pwlist") {
      const useKey = field.key + "__wl";
      const typedKey = field.key + "__typed";
      const useWl = !!values[useKey];
      const i = el("input", "gbcb-input");
      i.type = "text";
      i.value = useWl ? "" : (values[field.key] != null ? values[field.key] : "");
      if (field.placeholder) i.placeholder = field.placeholder;
      i.disabled = useWl;
      if (useWl) i.classList.add("gbcb-input-disabled");
      i.addEventListener("input", () => { values[field.key] = i.value; });
      const wrap = fieldWrap(field.label, i, field.hint);
      const lab = el("label", "gbcb-check gbcb-check-wide gbcb-pwlist-toggle");
      const c = el("input");
      c.type = "checkbox";
      c.checked = useWl;
      c.addEventListener("change", () => {
        values[useKey] = c.checked;
        if (c.checked) { values[typedKey] = values[field.key] || ""; values[field.key] = "<wordlist>"; }
        else { values[field.key] = values[typedKey] || ""; }
        onStructuralChange();
      });
      lab.appendChild(c);
      lab.appendChild(el("span", null, field.wordlistLabel || "Use the panel wordlist (<wordlist>)"));
      wrap.appendChild(lab);
      body.appendChild(wrap);
      return;
    }

    if (field.type === "radio") {
      const g = el("div", "gbcb-radios");
      field.options.forEach((o) => {
        const lab = el("label", "gbcb-radio");
        const r = el("input");
        r.type = "radio";
        r.name = "cb-" + field.key;
        r.value = o.value;
        r.checked = values[field.key] === o.value;
        r.addEventListener("change", () => { if (r.checked) { values[field.key] = o.value; onStructuralChange(); } });
        lab.appendChild(r);
        lab.appendChild(el("span", null, o.label));
        g.appendChild(lab);
      });
      body.appendChild(fieldWrap(field.label, g, field.hint));
      return;
    }

    if (field.type === "checks") {
      const grid = el("div", field.wide ? "" : "gbcb-checkgrid");
      field.options.forEach((o) => {
        const lab = el("label", field.wide ? "gbcb-check gbcb-check-wide" : "gbcb-check");
        const c = el("input");
        c.type = "checkbox";
        c.value = o.value;
        c.checked = (values[field.key] || []).includes(o.value);
        c.addEventListener("change", () => {
          const arr = values[field.key] || (values[field.key] = []);
          if (c.checked) { if (!arr.includes(o.value)) arr.push(o.value); }
          else { values[field.key] = arr.filter((x) => x !== o.value); }
          onStructuralChange();
        });
        lab.appendChild(c);
        lab.appendChild(el("span", null, o.label));
        grid.appendChild(lab);
      });
      body.appendChild(fieldWrap(field.label, grid, field.hint));
      return;
    }
  }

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

  // ---- wizard --------------------------------------------------------------
  // `overrides` = { ip, wl } when rendered in the top window on behalf of an
  // embedded panel (its localStorage is a different file:// origin, so the
  // values can't be read here and are passed in the open message instead).
  function openWizard(spec, overrides) {
    // fresh value bag from field defaults
    const values = {};
    spec.steps.forEach((s) => s.fields.forEach((f) => {
      if (f.type === "note") return;
      if (f.type === "checks") values[f.key] = (f.default || []).slice();
      else if (f.default != null) values[f.key] = f.default;
      else values[f.key] = "";
    }));

    let current = 0;
    const totalSteps = spec.steps.length + 1; // +1 review

    let overlay = null;
    function onKey(e) { if (e.key === "Escape") close(); }
    // Drop the shells overlay behind #frame while the wizard is up (same signal
    // the in-page cheats modal uses), so it reads as the topmost thing.
    function signalModal(open) {
      if (window.self === window.top) {
        window.postMessage({ type: "tool-modal-state", open: open }, "*");
      }
    }
    function close() {
      if (!overlay) return;
      overlay.remove();
      overlay = null;
      document.removeEventListener("keydown", onKey);
      signalModal(false);
    }

    function stepValid() {
      if (current >= spec.steps.length) return true;
      return spec.steps[current].fields.every((f) => {
        if (f.type === "note" || !f.required) return true;
        if (f.showIf && !f.showIf(values)) return true;
        return (values[f.key] != null && String(values[f.key]).trim().length > 0);
      });
    }

    function render() {
      const box = overlay.querySelector(".gbcb-box");
      box.innerHTML = "";

      const x = el("button", "gbcb-close", "×");
      x.type = "button";
      x.setAttribute("aria-label", "Close");
      x.addEventListener("click", close);
      box.appendChild(x);

      box.appendChild(el("div", "gbcb-steplabel", `Step ${current + 1} / ${totalSteps}`));

      const review = current >= spec.steps.length;
      box.appendChild(el("div", "modal-title", review ? "Review & run" : spec.steps[current].title));

      const body = el("div", "gbcb-body");
      box.appendChild(body);

      if (!review) {
        const step = spec.steps[current];
        const fieldsHost = el("div");
        body.appendChild(fieldsHost);
        const renderFields = () => {
          fieldsHost.innerHTML = "";
          step.fields.forEach((f) => renderField(f, values, renderFields, fieldsHost));
        };
        renderFields();
      } else {
        const resolved = resolveCommand(spec.build(values), overrides);
        const pre = el("pre", "gbcb-command");
        pre.textContent = resolved;
        body.appendChild(pre);
        if (resolved.includes("<IP>") || resolved.includes("<wordlist>")) {
          body.appendChild(el("div", "gbcb-hint",
            "Target / wordlist come from the panel’s Host (<IP>) / Wordlist bar above — set them there and they fill in here."));
        }
        const actions = el("div", "gbcb-actions");
        const copyBtn = el("button", "gbcb-btn gbcb-btn-primary", "Copy");
        copyBtn.type = "button";
        copyBtn.addEventListener("click", () => {
          copyText(resolveCommand(spec.build(values), overrides));
          copyBtn.textContent = "Copied";
          setTimeout(() => { copyBtn.textContent = "Copy"; }, 1000);
        });
        const shellBtn = el("button", "gbcb-btn", "Shell");
        shellBtn.type = "button";
        shellBtn.title = "Open a new shell and paste the command there";
        shellBtn.addEventListener("click", () => {
          sendToShell(resolveCommand(spec.build(values), overrides));
          shellBtn.textContent = "Sent";
          setTimeout(() => { shellBtn.textContent = "Shell"; }, 1000);
        });
        actions.appendChild(copyBtn);
        actions.appendChild(shellBtn);
        body.appendChild(actions);
      }

      const nav = el("div", "gbcb-nav");
      const back = el("button", "gbcb-btn", "Back");
      back.type = "button";
      back.disabled = current === 0;
      back.addEventListener("click", () => { if (current > 0) { current--; render(); } });
      nav.appendChild(back);

      if (!review) {
        const next = el("button", "gbcb-btn gbcb-btn-primary", "Next");
        next.type = "button";
        next.addEventListener("click", () => {
          if (!stepValid()) { next.classList.add("gbcb-shake"); setTimeout(() => next.classList.remove("gbcb-shake"), 400); return; }
          current++;
          render();
        });
        nav.appendChild(next);
      } else {
        const done = el("button", "gbcb-btn", "Close");
        done.type = "button";
        done.addEventListener("click", close);
        nav.appendChild(done);
      }
      box.appendChild(nav);
    }

    overlay = el("div", "gbcb-overlay");
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.appendChild(el("div", "gbcb-box"));
    overlay.addEventListener("click", (e) => { if (e.target === overlay) close(); });
    document.body.appendChild(overlay);
    document.addEventListener("keydown", onKey);
    signalModal(true);
    render();
  }

  // Launch from a tool card: when embedded, relay up to the top window so the
  // wizard floats over the whole app; otherwise open right here.
  function launch(spec, clickedId) {
    if (EMBEDDED) {
      const pv = panelValues();
      window.top.postMessage(
        { type: "cmd-builder-open", tool: clickedId, ip: pv.ip, wordlist: pv.wl },
        "*",
      );
    } else {
      openWizard(spec);
    }
  }

  // Top window (index.html): render the wizard on an embedded panel's behalf.
  function onTopMessage(e) {
    if (!e.data || e.data.type !== "cmd-builder-open") return;
    // Same-tab only: our own window, or a frame nested inside this tab.
    if (!e.source || (e.source !== window && e.source.top !== window)) return;
    const spec = specForId(e.data.tool);
    if (spec) openWizard(spec, { ip: (e.data.ip || "").trim(), wl: (e.data.wordlist || "").trim() });
  }

  // ---- inject launcher buttons for whatever specs match this page ----------
  function injectButtons() {
    registry.forEach((spec) => {
      const ids = Array.isArray(spec.tool) ? spec.tool : [spec.tool];
      ids.forEach((id) => {
        const cell = document.querySelector("#cmd-" + id + " .command-cell");
        if (!cell || cell.querySelector(".gbcb-launch")) return;
        const bar = el("div", "gbcb-launchbar");
        const btn = el("button", "gbcb-launch", "⚙ Command builder");
        btn.type = "button";
        btn.addEventListener("click", (e) => { e.stopPropagation(); launch(spec, id); });
        bar.appendChild(btn);
        cell.insertBefore(bar, cell.firstChild);
      });
    });
  }

  // =========================================================================
  //  SPECS
  // =========================================================================

  // ---- nmap (recon) --------------------------------------------------------
  register({
    tool: "nmap",
    title: "nmap builder",
    steps: [
      {
        title: "Ports",
        fields: [
          { type: "radio", key: "ports", label: "Which ports?", default: "", options: [
            { value: "", label: "Top 1000 (default)" },
            { value: "-p-", label: "All 65535 (-p-)" },
            { value: "-F", label: "Fast — top 100 (-F)" },
            { value: "__custom__", label: "Custom…" },
          ] },
          { type: "text", key: "portsCustom", label: "Custom ports (-p)", placeholder: "22,80,443 or 1-1000",
            showIf: (v) => v.ports === "__custom__", required: true },
        ],
      },
      {
        title: "Detection",
        fields: [
          { type: "checks", key: "detect", label: "What to detect", default: ["-sV"], wide: true, options: [
            { value: "-sV", label: "-sV  service / version" },
            { value: "-sC", label: "-sC  default scripts" },
            { value: "-O", label: "-O  OS detection" },
            { value: "-A", label: "-A  aggressive (implies -sV -sC -O --traceroute)" },
          ] },
        ],
      },
      {
        title: "Timing & output",
        fields: [
          { type: "radio", key: "timing", label: "Timing template", default: "-T4", options: [
            { value: "-T2", label: "-T2  polite (slow)" },
            { value: "-T3", label: "-T3  normal" },
            { value: "-T4", label: "-T4  aggressive (default)" },
            { value: "-T5", label: "-T5  insane (fast)" },
          ] },
          { type: "checks", key: "misc", label: "Extra", default: [], wide: true, options: [
            { value: "-Pn", label: "-Pn  skip host discovery (treat as up)" },
            { value: "-v", label: "-v  verbose" },
            { value: "-oN scan.txt", label: "-oN scan.txt  save normal output" },
          ] },
        ],
      },
    ],
    build(v) {
      const p = ["nmap"];
      const d = v.detect || [];
      if (d.includes("-A")) p.push("-A");
      else d.forEach((f) => p.push(f));
      if (v.ports === "__custom__") { if ((v.portsCustom || "").trim()) p.push("-p", v.portsCustom.trim()); }
      else if (v.ports) p.push(v.ports);
      if (v.timing) p.push(v.timing);
      (v.misc || []).forEach((f) => p.push(f));
      p.push("<IP>");
      return p.join(" ");
    },
  });

  // ---- gobuster (recon) ----------------------------------------------------
  register({
    tool: "gobuster",
    title: "Gobuster builder",
    steps: [
      {
        title: "Mode",
        fields: [
          { type: "radio", key: "mode", label: "Gobuster mode", default: "dir", options: [
            { value: "dir", label: "dir — directories / files" },
            { value: "dns", label: "dns — subdomains" },
            { value: "vhost", label: "vhost — virtual hosts" },
          ] },
          { type: "radio", key: "scheme", label: "Scheme", default: "http",
            showIf: (v) => v.mode !== "dns", options: [
              { value: "http", label: "http://" },
              { value: "https", label: "https://" },
            ] },
          { type: "note", text: "dns mode targets <domain> (set it below); dir/vhost target the panel’s <IP>." },
          { type: "text", key: "domain", label: "Domain (dns mode)", default: "<domain>",
            showIf: (v) => v.mode === "dns" },
        ],
      },
      {
        title: "Extensions (dir)",
        fields: [
          { type: "checks", key: "exts", label: "Append extensions (-x)", default: [], showIf: (v) => v.mode === "dir",
            options: ["php", "txt", "html", "asp", "aspx", "jsp", "bak", "old", "zip", "json"].map((x) => ({ value: x, label: x })) },
          { type: "note", text: "Extensions only apply to dir mode.", showIf: (v) => v.mode !== "dir" },
        ],
      },
      {
        title: "Options",
        fields: [
          { type: "number", key: "threads", label: "Threads (-t)", default: "20" },
          { type: "checks", key: "flags", label: "Flags", default: [], wide: true, options: [
            { value: "-k", label: "-k  skip TLS verification" },
            { value: "-r", label: "-r  follow redirects" },
            { value: "--expanded", label: "--expanded  show full URLs" },
          ] },
        ],
      },
    ],
    build(v) {
      const p = ["gobuster", v.mode];
      if (v.mode === "dns") p.push("-d", (v.domain || "<domain>").trim() || "<domain>");
      else p.push("-u", (v.scheme || "http") + "://<IP>/");
      p.push("-w", "<wordlist>");
      if (v.mode === "dir" && (v.exts || []).length) p.push("-x", v.exts.join(","));
      p.push("-t", (v.threads || "20").trim());
      (v.flags || []).forEach((f) => p.push(f));
      return p.join(" ");
    },
  });

  // ---- ffuf (web) ----------------------------------------------------------
  register({
    tool: "ffuf",
    title: "ffuf builder",
    steps: [
      {
        title: "Target",
        fields: [
          { type: "radio", key: "scheme", label: "Scheme", default: "http", options: [
            { value: "http", label: "http://" },
            { value: "https", label: "https://" },
          ] },
          { type: "text", key: "path", label: "Path with FUZZ", default: "/FUZZ",
            hint: "Where to fuzz, e.g. /FUZZ, /api/FUZZ, or /?param=FUZZ." },
        ],
      },
      {
        title: "Extensions",
        fields: [
          { type: "checks", key: "exts", label: "Extensions (-e)", default: [],
            options: ["php", "txt", "html", "bak", "old", "zip", "json"].map((x) => ({ value: x, label: x })) },
        ],
      },
      {
        title: "Match / filter",
        fields: [
          { type: "text", key: "mc", label: "Match status codes (-mc)", default: "200,204,301,302,307,401,403" },
          { type: "text", key: "fc", label: "Filter out status codes (-fc)", placeholder: "404" },
          { type: "text", key: "fs", label: "Filter out sizes (-fs)", placeholder: "e.g. 0 or 4242" },
        ],
      },
      {
        title: "Options",
        fields: [
          { type: "number", key: "threads", label: "Threads (-t)", default: "40" },
          { type: "checks", key: "flags", label: "Flags", default: ["-c"], wide: true, options: [
            { value: "-c", label: "-c  colorized output" },
            { value: "-r", label: "-r  follow redirects" },
            { value: "-k", label: "-k  skip TLS verification" },
          ] },
        ],
      },
    ],
    build(v) {
      let path = (v.path || "/FUZZ").trim();
      if (!path.startsWith("/")) path = "/" + path;
      const p = ["ffuf", "-u", (v.scheme || "http") + "://<IP>" + path, "-w", "<wordlist>"];
      if ((v.exts || []).length) p.push("-e", v.exts.map((e) => "." + e).join(","));
      if ((v.mc || "").trim()) p.push("-mc", v.mc.trim());
      if ((v.fc || "").trim()) p.push("-fc", v.fc.trim());
      if ((v.fs || "").trim()) p.push("-fs", v.fs.trim());
      p.push("-t", (v.threads || "40").trim());
      (v.flags || []).forEach((f) => p.push(f));
      return p.join(" ");
    },
  });

  // ---- hydra (web) ---------------------------------------------------------
  register({
    tool: "hydra",
    title: "Hydra builder",
    steps: [
      {
        title: "Service",
        fields: [
          { type: "radio", key: "service", label: "Protocol / service", default: "ssh", options: [
            "ssh", "ftp", "http-get", "http-post-form", "smb", "rdp", "mysql", "telnet",
          ].map((s) => ({ value: s, label: s })) },
        ],
      },
      {
        title: "Username",
        fields: [
          { type: "radio", key: "loginMode", label: "Single user or list?", default: "single", options: [
            { value: "single", label: "Single user (-l)" },
            { value: "list", label: "User list (-L)" },
          ] },
          { type: "text", key: "login", label: "Username / list path", default: "<user>",
            hint: "A username for -l, or a wordlist path for -L." },
        ],
      },
      {
        title: "Password",
        fields: [
          { type: "radio", key: "passMode", label: "Wordlist or single password?", default: "list", options: [
            { value: "list", label: "Password list (-P) — uses the panel wordlist" },
            { value: "single", label: "Single password (-p)" },
          ] },
          { type: "text", key: "pass", label: "Password / wordlist", default: "<wordlist>",
            hint: "A password for -p, or a wordlist path for -P (<wordlist> = panel wordlist)." },
        ],
      },
      {
        title: "Options",
        fields: [
          { type: "text", key: "port", label: "Port (-s)", placeholder: "optional, e.g. 2222" },
          { type: "number", key: "tasks", label: "Parallel tasks (-t)", default: "16" },
          { type: "checks", key: "flags", label: "Flags", default: ["-V"], wide: true, options: [
            { value: "-f", label: "-f  stop after the first valid pair" },
            { value: "-V", label: "-V  show every attempt" },
          ] },
          { type: "text", key: "form", label: "http-post-form string", showIf: (v) => v.service === "http-post-form",
            placeholder: "/login:user=^USER^&pass=^PASS^:F=incorrect",
            hint: "path:body-with-^USER^-^PASS^:failure-string" },
        ],
      },
    ],
    build(v) {
      const p = ["hydra"];
      if (v.loginMode === "list") p.push("-L", (v.login || "<userlist>").trim());
      else p.push("-l", (v.login || "<user>").trim());
      if (v.passMode === "single") p.push("-p", (v.pass || "<password>").trim());
      else p.push("-P", (v.pass || "<wordlist>").trim());
      if ((v.port || "").trim()) p.push("-s", v.port.trim());
      p.push("-t", (v.tasks || "16").trim());
      (v.flags || []).forEach((f) => p.push(f));
      p.push("<IP>", v.service);
      if (v.service === "http-post-form" && (v.form || "").trim()) p.push('"' + v.form.trim() + '"');
      return p.join(" ");
    },
  });

  // ---- sqlmap (web) --------------------------------------------------------
  register({
    tool: "sqlmap",
    title: "sqlmap builder",
    steps: [
      {
        title: "Target",
        fields: [
          { type: "text", key: "url", label: "Target URL (-u)", default: "http://<IP>/page.php?id=1", required: true,
            hint: "Include the injectable parameter, e.g. ?id=1." },
        ],
      },
      {
        title: "Level & risk",
        fields: [
          { type: "number", key: "level", label: "--level (1-5)", default: "1", hint: "Higher = more tests (slower)." },
          { type: "number", key: "risk", label: "--risk (1-3)", default: "1", hint: "Higher = riskier payloads." },
        ],
      },
      {
        title: "Actions",
        fields: [
          { type: "checks", key: "actions", label: "What to do", default: ["--batch"], wide: true, options: [
            { value: "--batch", label: "--batch  no interactive prompts" },
            { value: "--dbs", label: "--dbs  enumerate databases" },
            { value: "--tables", label: "--tables  enumerate tables" },
            { value: "--dump", label: "--dump  dump table data" },
            { value: "--current-user", label: "--current-user" },
            { value: "--current-db", label: "--current-db" },
            { value: "--passwords", label: "--passwords  dump password hashes" },
          ] },
        ],
      },
      {
        title: "Options",
        fields: [
          { type: "text", key: "technique", label: "--technique", placeholder: "BEUSTQ" },
          { type: "number", key: "threads", label: "--threads", default: "1" },
          { type: "text", key: "tamper", label: "--tamper", placeholder: "space2comment" },
          { type: "checks", key: "flags", label: "Flags", default: [], wide: true, options: [
            { value: "--random-agent", label: "--random-agent  random User-Agent" },
            { value: "--forms", label: "--forms  auto-test forms on the page" },
            { value: "--crawl=2", label: "--crawl=2  crawl the site first" },
          ] },
        ],
      },
    ],
    build(v) {
      const p = ["sqlmap", "-u", '"' + (v.url || "http://<IP>/page.php?id=1").trim() + '"'];
      if ((v.level || "1").trim() !== "1") p.push("--level", v.level.trim());
      if ((v.risk || "1").trim() !== "1") p.push("--risk", v.risk.trim());
      (v.actions || []).forEach((a) => p.push(a));
      if ((v.technique || "").trim()) p.push("--technique=" + v.technique.trim());
      if ((v.threads || "1").trim() !== "1") p.push("--threads", v.threads.trim());
      if ((v.tamper || "").trim()) p.push("--tamper=" + v.tamper.trim());
      (v.flags || []).forEach((f) => p.push(f));
      return p.join(" ");
    },
  });

  const optList = (arr) => arr.map((x) => ({ value: x, label: x }));

  // ---- wpscan (web) --------------------------------------------------------
  register({
    tool: "wpscan",
    title: "WPScan builder",
    steps: [
      { title: "Target", fields: [
        { type: "radio", key: "scheme", label: "Scheme", default: "http", options: [
          { value: "http", label: "http://" }, { value: "https", label: "https://" }] },
      ] },
      { title: "Enumerate", fields: [
        { type: "checks", key: "enum", label: "What to enumerate (--enumerate)", default: ["vp"], wide: true, options: [
          { value: "u", label: "u  users" },
          { value: "vp", label: "vp  vulnerable plugins" },
          { value: "ap", label: "ap  all plugins" },
          { value: "vt", label: "vt  vulnerable themes" },
          { value: "cb", label: "cb  config backups" },
          { value: "dbe", label: "dbe  db exports" },
        ] },
      ] },
      { title: "Options", fields: [
        { type: "text", key: "token", label: "WPVulnDB API token (--api-token)", placeholder: "optional" },
        { type: "number", key: "threads", label: "Max threads (--max-threads)", default: "5" },
        { type: "checks", key: "flags", label: "Flags", default: [], wide: true, options: [
          { value: "--random-user-agent", label: "--random-user-agent" },
          { value: "--disable-tls-checks", label: "--disable-tls-checks" },
          { value: "--plugins-detection aggressive", label: "--plugins-detection aggressive" },
        ] },
      ] },
    ],
    build(v) {
      const p = ["wpscan", "--url", (v.scheme || "http") + "://<IP>/"];
      if ((v.enum || []).length) p.push("--enumerate", v.enum.join(","));
      if ((v.token || "").trim()) p.push("--api-token", v.token.trim());
      if ((v.threads || "5").trim() !== "5") p.push("--max-threads", v.threads.trim());
      (v.flags || []).forEach((f) => p.push(f));
      return p.join(" ");
    },
  });

  // ---- curl (web) ----------------------------------------------------------
  register({
    tool: "curl",
    title: "curl builder",
    steps: [
      { title: "Request", fields: [
        { type: "radio", key: "scheme", label: "Scheme", default: "http", options: [
          { value: "http", label: "http://" }, { value: "https", label: "https://" }] },
        { type: "radio", key: "method", label: "Method", default: "GET", options: optList(["GET", "POST", "PUT", "DELETE", "PATCH"]) },
        { type: "text", key: "path", label: "Path", default: "/", placeholder: "/api/login" },
      ] },
      { title: "Data & headers", fields: [
        { type: "text", key: "data", label: "Body data (-d)", placeholder: "user=admin&pass=x" },
        { type: "text", key: "header", label: "Header (-H)", placeholder: "Authorization: Bearer ..." },
        { type: "text", key: "cookie", label: "Cookie (-b)", placeholder: "session=abc123" },
      ] },
      { title: "Flags", fields: [
        { type: "checks", key: "flags", label: "Flags", default: ["-s"], wide: true, options: [
          { value: "-k", label: "-k  skip TLS verification" },
          { value: "-L", label: "-L  follow redirects" },
          { value: "-i", label: "-i  include response headers" },
          { value: "-s", label: "-s  silent" },
          { value: "-v", label: "-v  verbose" },
          { value: "-o out.html", label: "-o out.html  save body to file" },
        ] },
      ] },
    ],
    build(v) {
      let path = (v.path || "/").trim(); if (!path.startsWith("/")) path = "/" + path;
      const p = ["curl"];
      if (v.method && v.method !== "GET") p.push("-X", v.method);
      (v.flags || []).forEach((f) => p.push(f));
      if ((v.data || "").trim()) p.push("-d", '"' + v.data.trim() + '"');
      if ((v.header || "").trim()) p.push("-H", '"' + v.header.trim() + '"');
      if ((v.cookie || "").trim()) p.push("-b", '"' + v.cookie.trim() + '"');
      p.push((v.scheme || "http") + "://<IP>" + path);
      return p.join(" ");
    },
  });

  // ---- wget (web) ----------------------------------------------------------
  register({
    tool: "wget",
    title: "wget builder",
    steps: [
      { title: "Target", fields: [
        { type: "radio", key: "scheme", label: "Scheme", default: "http", options: [
          { value: "http", label: "http://" }, { value: "https", label: "https://" }] },
        { type: "text", key: "path", label: "Path", default: "/" },
      ] },
      { title: "Options", fields: [
        { type: "text", key: "output", label: "Save as (-O)", placeholder: "optional filename" },
        { type: "checks", key: "flags", label: "Flags", default: [], wide: true, options: [
          { value: "-r", label: "-r  recursive (mirror)" },
          { value: "--no-check-certificate", label: "--no-check-certificate" },
          { value: "-c", label: "-c  continue partial download" },
          { value: "-q", label: "-q  quiet" },
        ] },
      ] },
    ],
    build(v) {
      let path = (v.path || "/").trim(); if (!path.startsWith("/")) path = "/" + path;
      const p = ["wget"];
      (v.flags || []).forEach((f) => p.push(f));
      if ((v.output || "").trim()) p.push("-O", v.output.trim());
      p.push((v.scheme || "http") + "://<IP>" + path);
      return p.join(" ");
    },
  });

  // ---- jwt_tool (web) ------------------------------------------------------
  register({
    tool: "jwt",
    title: "jwt_tool builder",
    steps: [
      { title: "Token", fields: [
        { type: "text", key: "token", label: "JWT (-> jwt_tool <token>)", default: "<token>", required: true },
      ] },
      { title: "Action", fields: [
        { type: "radio", key: "action", label: "What to do", default: "inspect", options: [
          { value: "inspect", label: "Inspect (decode only)" },
          { value: "crack", label: "Crack secret (-C -d <wordlist>)" },
          { value: "tamper", label: "Tamper interactively (-T)" },
          { value: "exploit", label: "Exploit (-X)" },
        ] },
        { type: "radio", key: "attack", label: "Exploit type (-X)", default: "a", showIf: (v) => v.action === "exploit", options: [
          { value: "a", label: "a  alg:none" },
          { value: "n", label: "n  null signature" },
          { value: "k", label: "k  key confusion (RS/HS)" },
          { value: "s", label: "s  sign with known key" },
        ] },
      ] },
    ],
    build(v) {
      const p = ["jwt_tool", (v.token || "<token>").trim()];
      if (v.action === "crack") p.push("-C", "-d", "<wordlist>");
      else if (v.action === "tamper") p.push("-T");
      else if (v.action === "exploit") p.push("-X", v.attack || "a");
      return p.join(" ");
    },
  });

  // ---- hashcat (post) ------------------------------------------------------
  register({
    tool: "hashcat",
    title: "hashcat builder",
    steps: [
      { title: "Hash mode (-m)", fields: [
        { type: "radio", key: "mode", label: "Hash type", default: "0", options: [
          { value: "0", label: "0  MD5" },
          { value: "100", label: "100  SHA1" },
          { value: "1400", label: "1400  SHA256" },
          { value: "1000", label: "1000  NTLM" },
          { value: "1800", label: "1800  sha512crypt $6$" },
          { value: "3200", label: "3200  bcrypt $2*$" },
          { value: "5600", label: "5600  NetNTLMv2" },
          { value: "22000", label: "22000  WPA-PBKDF2" },
          { value: "__custom__", label: "Custom…" },
        ] },
        { type: "text", key: "modeCustom", label: "Custom -m value", showIf: (v) => v.mode === "__custom__", required: true },
      ] },
      { title: "Attack (-a)", fields: [
        { type: "radio", key: "attack", label: "Attack mode", default: "0", options: [
          { value: "0", label: "0  straight (dictionary)" },
          { value: "3", label: "3  brute-force (mask)" },
          { value: "6", label: "6  dict + mask" },
        ] },
        { type: "text", key: "mask", label: "Mask", default: "?a?a?a?a?a?a", showIf: (v) => v.attack === "3" || v.attack === "6" },
      ] },
      { title: "Options", fields: [
        { type: "text", key: "hashfile", label: "Hash file", default: "hash.txt" },
        { type: "text", key: "rule", label: "Rules file (-r)", placeholder: "/usr/share/hashcat/rules/best64.rule", showIf: (v) => v.attack === "0" },
        { type: "checks", key: "flags", label: "Flags", default: [], wide: true, options: [
          { value: "-O", label: "-O  optimized kernels (faster, len limit)" },
          { value: "--force", label: "--force  ignore warnings" },
          { value: "--show", label: "--show  show already-cracked" },
        ] },
      ] },
    ],
    build(v) {
      const mode = v.mode === "__custom__" ? (v.modeCustom || "").trim() : v.mode;
      const p = ["hashcat", "-m", mode, "-a", v.attack, (v.hashfile || "hash.txt").trim()];
      if (v.attack === "0") { p.push("<wordlist>"); if ((v.rule || "").trim()) p.push("-r", v.rule.trim()); }
      else if (v.attack === "3") p.push((v.mask || "?a?a?a?a?a?a").trim());
      else if (v.attack === "6") { p.push("<wordlist>", (v.mask || "?a?a?a?a").trim()); }
      (v.flags || []).forEach((f) => p.push(f));
      return p.join(" ");
    },
  });

  // ---- john (post) ---------------------------------------------------------
  register({
    tool: "john",
    title: "John the Ripper builder",
    steps: [
      { title: "Mode", fields: [
        { type: "radio", key: "mode", label: "Cracking mode", default: "dict", options: [
          { value: "dict", label: "Dictionary (--wordlist=<wordlist>)" },
          { value: "incremental", label: "Incremental (brute-force)" },
          { value: "show", label: "Show cracked (--show)" },
        ] },
      ] },
      { title: "Options", fields: [
        { type: "text", key: "format", label: "Format (--format=)", placeholder: "raw-md5, nt, sha512crypt, bcrypt" },
        { type: "text", key: "hashfile", label: "Hash file", default: "hash.txt" },
        { type: "checks", key: "flags", label: "Flags", default: [], wide: true, options: [
          { value: "--rules", label: "--rules  apply mangling rules (dict mode)" },
        ] },
      ] },
    ],
    build(v) {
      const p = ["john"];
      if (v.mode === "show") { p.push("--show"); if ((v.format || "").trim()) p.push("--format=" + v.format.trim()); p.push((v.hashfile || "hash.txt").trim()); return p.join(" "); }
      if (v.mode === "incremental") p.push("--incremental");
      else p.push("--wordlist=<wordlist>");
      if (v.mode === "dict" && (v.flags || []).includes("--rules")) p.push("--rules");
      if ((v.format || "").trim()) p.push("--format=" + v.format.trim());
      p.push((v.hashfile || "hash.txt").trim());
      return p.join(" ");
    },
  });

  // ---- crackmapexec / cme (ad + lateral) -----------------------------------
  register({
    tool: ["cme", "cme-lat"],
    title: "CrackMapExec builder",
    steps: [
      { title: "Protocol", fields: [
        { type: "radio", key: "proto", label: "Protocol", default: "smb", options: optList(["smb", "winrm", "ldap", "ssh", "mssql", "rdp"]) },
      ] },
      { title: "Credentials", fields: [
        { type: "text", key: "user", label: "Username (-u)", default: "<user>" },
        { type: "pwlist", key: "pass", label: "Password (-p)", placeholder: "password or a wordlist path",
          wordlistLabel: "Spray the panel wordlist (<wordlist>)" },
        { type: "text", key: "hash", label: "NTLM hash (-H)", placeholder: "optional (pass-the-hash)" },
        { type: "checks", key: "auth", label: "Auth", default: [], wide: true, options: [
          { value: "--local-auth", label: "--local-auth  local account (not domain)" },
        ] },
      ] },
      { title: "Actions", fields: [
        { type: "checks", key: "actions", label: "Enumerate / dump", default: [], wide: true, options: [
          { value: "--shares", label: "--shares" },
          { value: "--sam", label: "--sam  dump local SAM" },
          { value: "--lsa", label: "--lsa  dump LSA secrets" },
          { value: "--sessions", label: "--sessions" },
          { value: "--users", label: "--users" },
          { value: "--groups", label: "--groups" },
          { value: "--pass-pol", label: "--pass-pol  password policy" },
        ] },
      ] },
    ],
    build(v) {
      const p = ["crackmapexec", v.proto, "<IP>"];
      if ((v.user || "").trim()) p.push("-u", v.user.trim());
      if ((v.hash || "").trim()) p.push("-H", v.hash.trim());
      else if ((v.pass || "").trim()) p.push("-p", v.pass.trim());
      (v.auth || []).forEach((f) => p.push(f));
      (v.actions || []).forEach((f) => p.push(f));
      return p.join(" ");
    },
  });

  // ---- responder (ad) ------------------------------------------------------
  register({
    tool: "responder",
    title: "Responder builder",
    steps: [
      { title: "Interface", fields: [
        { type: "text", key: "iface", label: "Interface (-I)", default: "eth0", required: true },
      ] },
      { title: "Options", fields: [
        { type: "checks", key: "flags", label: "Flags", default: ["-w", "-v"], wide: true, options: [
          { value: "-w", label: "-w  start WPAD rogue proxy" },
          { value: "-r", label: "-r  respond to NetBIOS wredir" },
          { value: "-f", label: "-f  fingerprint hosts" },
          { value: "-A", label: "-A  analyze mode (passive, no poisoning)" },
          { value: "-v", label: "-v  verbose" },
        ] },
      ] },
    ],
    build(v) {
      const p = ["responder", "-I", (v.iface || "eth0").trim()];
      (v.flags || []).forEach((f) => p.push(f));
      return p.join(" ");
    },
  });

  // ---- nikto (recon) -------------------------------------------------------
  register({
    tool: "nikto",
    title: "Nikto builder",
    steps: [
      { title: "Target", fields: [
        { type: "radio", key: "scheme", label: "Scheme", default: "http", options: [
          { value: "http", label: "http://" }, { value: "https", label: "https://" }] },
        { type: "text", key: "port", label: "Port (-p)", placeholder: "optional, e.g. 8080" },
      ] },
      { title: "Options", fields: [
        { type: "text", key: "tuning", label: "Tuning (-Tuning)", placeholder: "e.g. 1234b or x for all" },
        { type: "checks", key: "flags", label: "Flags", default: [], wide: true, options: [
          { value: "-ssl", label: "-ssl  force SSL" },
          { value: "-o nikto.txt", label: "-o nikto.txt  save output" },
        ] },
      ] },
    ],
    build(v) {
      const p = ["nikto", "-h", (v.scheme || "http") + "://<IP>"];
      if ((v.port || "").trim()) p.push("-p", v.port.trim());
      if ((v.tuning || "").trim()) p.push("-Tuning", v.tuning.trim());
      (v.flags || []).forEach((f) => p.push(f));
      return p.join(" ");
    },
  });

  // ---- smbclient (recon) ---------------------------------------------------
  register({
    tool: "smbclient",
    title: "smbclient builder",
    steps: [
      { title: "Mode", fields: [
        { type: "radio", key: "mode", label: "What to do", default: "list", options: [
          { value: "list", label: "List shares (-L)" },
          { value: "connect", label: "Connect to a share" },
        ] },
        { type: "text", key: "share", label: "Share name", default: "<share>", showIf: (v) => v.mode === "connect" },
      ] },
      { title: "Auth", fields: [
        { type: "checks", key: "nullsess", label: "Session", default: ["-N"], wide: true, options: [
          { value: "-N", label: "-N  null session (no password)" },
        ] },
        { type: "text", key: "user", label: "Username (-U)", default: "<user>", showIf: (v) => !(v.nullsess || []).includes("-N") },
      ] },
    ],
    build(v) {
      const nullsess = (v.nullsess || []).includes("-N");
      const p = ["smbclient"];
      if (v.mode === "list") p.push("-L", "//<IP>/");
      else p.push("//<IP>/" + ((v.share || "<share>").trim() || "<share>"));
      if (nullsess) p.push("-N");
      else if ((v.user || "").trim()) p.push("-U", v.user.trim());
      return p.join(" ");
    },
  });

  // ---- enum4linux (recon) --------------------------------------------------
  register({
    tool: "enum4linux",
    title: "enum4linux builder",
    steps: [
      { title: "Scope", fields: [
        { type: "radio", key: "mode", label: "What to enumerate", default: "all", options: [
          { value: "all", label: "Everything (-a)" },
          { value: "custom", label: "Pick specific checks" },
        ] },
        { type: "checks", key: "checks", label: "Checks", default: ["-U", "-S"], wide: true, showIf: (v) => v.mode === "custom", options: [
          { value: "-U", label: "-U  users" },
          { value: "-S", label: "-S  shares" },
          { value: "-G", label: "-G  groups" },
          { value: "-P", label: "-P  password policy" },
          { value: "-o", label: "-o  OS info" },
        ] },
      ] },
      { title: "Auth (optional)", fields: [
        { type: "text", key: "user", label: "Username (-u)", placeholder: "optional" },
        { type: "text", key: "pass", label: "Password (-p)", placeholder: "optional" },
      ] },
    ],
    build(v) {
      const p = ["enum4linux"];
      if (v.mode === "all") p.push("-a");
      else (v.checks || []).forEach((f) => p.push(f));
      if ((v.user || "").trim()) p.push("-u", v.user.trim());
      if ((v.pass || "").trim()) p.push("-p", v.pass.trim());
      p.push("<IP>");
      return p.join(" ");
    },
  });

  // ---- kerbrute (recon) ----------------------------------------------------
  register({
    tool: "kerbrute",
    title: "Kerbrute builder",
    steps: [
      { title: "Mode", fields: [
        { type: "radio", key: "mode", label: "Operation", default: "userenum", options: [
          { value: "userenum", label: "userenum — valid usernames" },
          { value: "passwordspray", label: "passwordspray — one password, many users" },
          { value: "bruteuser", label: "bruteuser — many passwords, one user" },
        ] },
        { type: "text", key: "domain", label: "Domain (-d)", default: "<domain>", required: true },
      ] },
      { title: "Lists & creds", fields: [
        { type: "text", key: "userlist", label: "User list", default: "users.txt", showIf: (v) => v.mode !== "bruteuser" },
        { type: "text", key: "password", label: "Password (spray)", default: "Password123", showIf: (v) => v.mode === "passwordspray" },
        { type: "text", key: "user", label: "Username (bruteuser)", default: "<user>", showIf: (v) => v.mode === "bruteuser" },
      ] },
    ],
    build(v) {
      const p = ["kerbrute", v.mode, "-d", (v.domain || "<domain>").trim(), "--dc", "<IP>"];
      if (v.mode === "passwordspray") p.push((v.userlist || "users.txt").trim(), (v.password || "Password123").trim());
      else if (v.mode === "bruteuser") p.push("<wordlist>", (v.user || "<user>").trim());
      else p.push((v.userlist || "users.txt").trim());
      return p.join(" ");
    },
  });

  // ---- ldapsearch (recon) --------------------------------------------------
  register({
    tool: "ldapsearch",
    title: "ldapsearch builder",
    steps: [
      { title: "Base DN", fields: [
        { type: "text", key: "base", label: "Search base (-b)", default: "DC=domain,DC=local", required: true },
      ] },
      { title: "Bind (optional)", fields: [
        { type: "text", key: "binddn", label: "Bind DN (-D)", placeholder: "CN=user,DC=domain,DC=local — empty = anonymous" },
        { type: "text", key: "bindpw", label: "Bind password (-w)", placeholder: "optional" },
      ] },
      { title: "Filter", fields: [
        { type: "text", key: "filter", label: "LDAP filter", default: "(objectClass=*)" },
      ] },
    ],
    build(v) {
      const p = ["ldapsearch", "-x", "-H", "ldap://<IP>", "-b", '"' + (v.base || "DC=domain,DC=local").trim() + '"'];
      if ((v.binddn || "").trim()) p.push("-D", '"' + v.binddn.trim() + '"');
      if ((v.bindpw || "").trim()) p.push("-w", v.bindpw.trim());
      if ((v.filter || "").trim()) p.push('"' + v.filter.trim() + '"');
      return p.join(" ");
    },
  });

  // ---- tcpdump (recon) -----------------------------------------------------
  register({
    tool: "tcpdump",
    title: "tcpdump builder",
    steps: [
      { title: "Interface", fields: [
        { type: "text", key: "iface", label: "Interface (-i)", default: "eth0", required: true },
      ] },
      { title: "Filter & output", fields: [
        { type: "text", key: "filter", label: "BPF filter", placeholder: "port 80 or host <IP>" },
        { type: "number", key: "count", label: "Packet count (-c)", placeholder: "optional" },
        { type: "checks", key: "flags", label: "Flags", default: ["-n"], wide: true, options: [
          { value: "-n", label: "-n  don't resolve names" },
          { value: "-A", label: "-A  print payloads as ASCII" },
          { value: "-w capture.pcap", label: "-w capture.pcap  write to file" },
        ] },
      ] },
    ],
    build(v) {
      const p = ["tcpdump", "-i", (v.iface || "eth0").trim()];
      (v.flags || []).forEach((f) => p.push(f));
      if ((v.count || "").trim()) p.push("-c", v.count.trim());
      if ((v.filter || "").trim()) p.push(v.filter.trim());
      return p.join(" ");
    },
  });

  // ---- netcat (recon) ------------------------------------------------------
  register({
    tool: "netcat",
    title: "Netcat builder",
    steps: [
      { title: "Mode", fields: [
        { type: "radio", key: "mode", label: "What to do", default: "listen", options: [
          { value: "listen", label: "Listen (reverse-shell catcher)" },
          { value: "connect", label: "Connect to host:port" },
          { value: "scan", label: "Port scan" },
        ] },
        { type: "text", key: "port", label: "Port", default: "4444", showIf: (v) => v.mode !== "scan" },
        { type: "text", key: "ports", label: "Port range", default: "1-1000", showIf: (v) => v.mode === "scan" },
      ] },
      { title: "Flags", fields: [
        { type: "checks", key: "flags", label: "Flags", default: ["-v"], wide: true, options: [
          { value: "-v", label: "-v  verbose" },
          { value: "-n", label: "-n  no DNS" },
          { value: "-u", label: "-u  UDP" },
        ] },
      ] },
    ],
    build(v) {
      const extra = (v.flags || []).filter((f) => f !== "-v" && f !== "-n").join("");
      if (v.mode === "listen") {
        const p = ["nc", "-lvnp" + (extra ? "" : ""), (v.port || "4444").trim()];
        if ((v.flags || []).includes("-u")) p.splice(1, 1, "-lvnup");
        return p.join(" ");
      }
      if (v.mode === "scan") {
        const p = ["nc", "-zv"]; if ((v.flags || []).includes("-u")) p[1] = "-zuv";
        p.push("<IP>", (v.ports || "1-1000").trim());
        return p.join(" ");
      }
      const p = ["nc"]; (v.flags || []).forEach((f) => p.push(f));
      p.push("<IP>", (v.port || "4444").trim());
      return p.join(" ");
    },
  });

  // ---- ssh tunneling (lateral) ---------------------------------------------
  register({
    tool: "ssh-tunnel",
    title: "SSH tunnel builder",
    steps: [
      { title: "Tunnel type", fields: [
        { type: "radio", key: "type", label: "Forwarding", default: "local", options: [
          { value: "local", label: "Local (-L)  reach a remote service locally" },
          { value: "remote", label: "Remote (-R)  expose a local service on the jump host" },
          { value: "dynamic", label: "Dynamic (-D)  SOCKS proxy" },
        ] },
      ] },
      { title: "Spec", fields: [
        { type: "text", key: "spec", label: "Forward spec", default: "8080:127.0.0.1:80",
          hint: "-L/-R: [bind:]lport:rhost:rport   ·   -D: [bind:]lport",
          showIf: (v) => v.type !== "dynamic" },
        { type: "text", key: "dport", label: "SOCKS port", default: "1080", showIf: (v) => v.type === "dynamic" },
        { type: "text", key: "user", label: "SSH user", default: "<user>" },
      ] },
    ],
    build(v) {
      const flag = { local: "-L", remote: "-R", dynamic: "-D" }[v.type];
      const spec = v.type === "dynamic" ? (v.dport || "1080").trim() : (v.spec || "8080:127.0.0.1:80").trim();
      return ["ssh", flag, spec, (v.user || "<user>").trim() + "@<IP>", "-N"].join(" ");
    },
  });

  // ---- chisel (lateral) ----------------------------------------------------
  register({
    tool: "chisel",
    title: "Chisel builder",
    steps: [
      { title: "Role", fields: [
        { type: "radio", key: "role", label: "Run as", default: "server", options: [
          { value: "server", label: "Server (on the attacker)" },
          { value: "client", label: "Client (on the target)" },
        ] },
      ] },
      { title: "Server", fields: [
        { type: "text", key: "port", label: "Listen port (-p)", default: "8000", showIf: (v) => v.role === "server" },
        { type: "checks", key: "sflags", label: "Flags", default: ["--reverse"], wide: true, showIf: (v) => v.role === "server", options: [
          { value: "--reverse", label: "--reverse  allow reverse tunnels" },
          { value: "--socks5", label: "--socks5  enable SOCKS5" },
        ] },
      ] },
      { title: "Client", fields: [
        { type: "text", key: "server", label: "Server address", default: "<IP>:8000", showIf: (v) => v.role === "client" },
        { type: "text", key: "remote", label: "Remote spec", default: "R:socks", showIf: (v) => v.role === "client",
          hint: "e.g. R:socks  ·  R:8080:127.0.0.1:80  ·  1080:socks" },
      ] },
    ],
    build(v) {
      if (v.role === "server") {
        const p = ["chisel", "server", "-p", (v.port || "8000").trim()];
        (v.sflags || []).forEach((f) => p.push(f));
        return p.join(" ");
      }
      return ["chisel", "client", (v.server || "<IP>:8000").trim(), (v.remote || "R:socks").trim()].join(" ");
    },
  });

  // ---- evil-winrm (windows + lateral) --------------------------------------
  register({
    tool: ["evilwinrm", "evilwinrm-lat"],
    title: "Evil-WinRM builder",
    steps: [
      { title: "Credentials", fields: [
        { type: "text", key: "user", label: "Username (-u)", default: "<user>", required: true },
        { type: "text", key: "pass", label: "Password (-p)", placeholder: "password" },
        { type: "text", key: "hash", label: "NT hash (-H)", placeholder: "optional (pass-the-hash)" },
      ] },
      { title: "Optional", fields: [
        { type: "text", key: "scripts", label: "Scripts dir (-s)", placeholder: "/opt/scripts" },
        { type: "text", key: "exes", label: "Executables dir (-e)", placeholder: "/opt/exes" },
      ] },
    ],
    build(v) {
      const p = ["evil-winrm", "-i", "<IP>", "-u", (v.user || "<user>").trim()];
      if ((v.hash || "").trim()) p.push("-H", v.hash.trim());
      else p.push("-p", (v.pass || "<password>").trim());
      if ((v.scripts || "").trim()) p.push("-s", v.scripts.trim());
      if ((v.exes || "").trim()) p.push("-e", v.exes.trim());
      return p.join(" ");
    },
  });

  // ---- impacket psexec / wmiexec (lateral) ---------------------------------
  function impacketExec(toolId, bin) {
    register({
      tool: toolId,
      title: bin + " builder",
      steps: [
        { title: "Credentials", fields: [
          { type: "text", key: "domain", label: "Domain", placeholder: "optional (WORKGROUP)" },
          { type: "text", key: "user", label: "Username", default: "<user>", required: true },
          { type: "text", key: "pass", label: "Password", placeholder: "password" },
          { type: "text", key: "hash", label: "Hashes (-hashes LM:NT)", placeholder: "optional (pass-the-hash)" },
        ] },
      ],
      build(v) {
        const dom = (v.domain || "").trim();
        const user = (v.user || "<user>").trim();
        const hasHash = (v.hash || "").trim();
        const cred = dom ? dom + "/" + user : user;
        const target = hasHash ? cred + "@<IP>" : cred + ":" + (v.pass || "<password>").trim() + "@<IP>";
        const p = [bin, target];
        if (hasHash) p.push("-hashes", hasHash);
        return p.join(" ");
      },
    });
  }
  impacketExec("psexec", "impacket-psexec");
  impacketExec("wmiexec", "impacket-wmiexec");

  // ---- theHarvester (osint) ------------------------------------------------
  register({
    tool: "theharvester",
    title: "theHarvester builder",
    steps: [
      { title: "Domain", fields: [
        { type: "text", key: "domain", label: "Domain (-d)", default: "<domain>", required: true },
      ] },
      { title: "Source & limit", fields: [
        { type: "radio", key: "source", label: "Source (-b)", default: "all", options: optList(["all", "google", "bing", "duckduckgo", "crtsh", "dnsdumpster", "hunter", "linkedin"]) },
        { type: "number", key: "limit", label: "Result limit (-l)", default: "500" },
      ] },
    ],
    build(v) {
      const p = ["theHarvester", "-d", (v.domain || "<domain>").trim(), "-b", v.source || "all"];
      if ((v.limit || "500").trim() !== "500") p.push("-l", v.limit.trim());
      return p.join(" ");
    },
  });

  // ---- boot ----------------------------------------------------------------
  // In the top window, listen for open requests relayed up from embedded panels.
  // (Harmless on a standalone tools page: nothing posts this to it.)
  if (!EMBEDDED) window.addEventListener("message", onTopMessage);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", injectButtons);
  } else {
    injectButtons();
  }
})();
