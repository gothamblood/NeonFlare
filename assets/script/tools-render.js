// Config-driven renderer for the tools/*.html cheat-sheet pages.
//
// Each page's data now lives in its config/tools/<page>.js as
//   const tools<Page>Config = { background, tools: [ ... ] };
// and the page body carries only an empty <table id="toolsTable"> with
// its header row. This script turns `config.tools` into the same
// .tool-row / .command-row / .command-cell structure the pages used to
// spell out by hand, so copy-commands.js (click-to-copy, Host <IP>
// substitution, "Shell" widget) and tools-page-boot.js (the delegated
// .tool-row[data-toggle] toggle) keep working unchanged.
//
// Must run DURING parse, before copy-commands.js's DOMContentLoaded
// init() queries .command-cell -- the per-page inline script
// (assets/script/inline/tools-<page>.js) calls renderTools() then
// applyWallpaper(), and both the config and this file load ahead of it.
// Classic script, no inline handlers -> fine under CSP script-src 'self'.
//
// Line grammar (one entry per child of a command cell):
//   "text"                      -> plain copyable command <div>
//   { c: "...", color? }        -> section heading  (<div class="comment-line">)
//   { cmd: "...", color }       -> colored command <div> (still copyable)
//   { note: "...", color? }     -> non-copyable <span> (free-text note)
//   { link: "text", href, target? } -> <div><a target="_blank"> (not copyable)
//   { pre: "...", preClass? }   -> <pre> block, e.g. an aligned table (not copyable)
//   { ta:  "...", taClass? }    -> <textarea> payload (not copyable)
(function () {
  function buildLine(line) {
    if (typeof line === "string") {
      const div = document.createElement("div");
      div.textContent = line;
      return div;
    }
    if (line == null || typeof line !== "object") {
      return document.createElement("div");
    }

    if (line.c !== undefined) {
      const div = document.createElement("div");
      div.className = "comment-line";
      div.textContent = line.c;
      if (line.color) div.style.color = line.color;
      return div;
    }
    if (line.note !== undefined) {
      const span = document.createElement("span");
      span.textContent = line.note;
      if (line.color) span.style.color = line.color;
      return span;
    }
    if (line.link !== undefined) {
      const div = document.createElement("div");
      const a = document.createElement("a");
      a.href = line.href || "#";
      a.target = line.target || "_blank";
      a.textContent = line.link;
      div.appendChild(a);
      return div;
    }
    if (line.pre !== undefined) {
      const pre = document.createElement("pre");
      pre.className = line.preClass || "comment-line";
      pre.textContent = line.pre;
      return pre;
    }
    if (line.ta !== undefined) {
      const div = document.createElement("div");
      const ta = document.createElement("textarea");
      ta.className = line.taClass || "pro-textarea";
      // textContent (not .value): sets the element's default content the
      // same way <textarea>…</textarea> did in the hand-written pages, so
      // its initial value and its text node match the old markup.
      ta.textContent = line.ta;
      div.appendChild(ta);
      return div;
    }
    if (line.cmd !== undefined) {
      const div = document.createElement("div");
      div.textContent = line.cmd;
      if (line.color) div.style.color = line.color;
      return div;
    }

    return document.createElement("div");
  }

  // config: the page's tools<Page>Config object. tableId defaults to
  // "toolsTable". Returns the number of tools rendered.
  function renderTools(config, tableId) {
    const table = document.getElementById(tableId || "toolsTable");
    if (!table || !config || !Array.isArray(config.tools)) return 0;

    config.tools.forEach((tool) => {
      const cmdId = "cmd-" + tool.id;

      const toolRow = document.createElement("tr");
      toolRow.className = "tool-row";
      toolRow.dataset.toggle = cmdId; // tools-page-boot.js delegates on this
      const nameTd = document.createElement("td");
      nameTd.textContent = tool.name || "";
      if (tool.danger) nameTd.style.color = "red";
      const descTd = document.createElement("td");
      descTd.textContent = tool.desc || "";
      toolRow.appendChild(nameTd);
      toolRow.appendChild(descTd);
      table.appendChild(toolRow);

      const cmdRow = document.createElement("tr");
      cmdRow.id = cmdId;
      cmdRow.className = "command-row";
      const cell = document.createElement("td");
      cell.colSpan = 2;
      cell.className = "command-cell";
      (tool.lines || []).forEach((line) => cell.appendChild(buildLine(line)));
      cmdRow.appendChild(cell);
      table.appendChild(cmdRow);
    });

    return config.tools.length;
  }

  window.renderTools = renderTools;
})();
