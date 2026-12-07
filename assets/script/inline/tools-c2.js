// Was 1 inline <script> block(s) on tools/c2.html -- externalized
// for CSP script-src (PlanDurcissement-Securite.txt P1). Now also
// renders the tool table from config data (renderTools, see
// assets/script/tools-render.js) before copy-commands.js's init runs.
renderTools(toolsC2Config, "toolsTable");
applyWallpaper(toolsC2Config.background, "tools-c2");
