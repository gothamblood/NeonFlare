// Was 1 inline <script> block(s) on tools/kubernetes.html -- externalized
// for CSP script-src (PlanDurcissement-Securite.txt P1). Now also
// renders the tool table from config data (renderTools, see
// assets/script/tools-render.js) before copy-commands.js's init runs.
renderTools(toolsKubernetesConfig, "toolsTable");
applyWallpaper(toolsKubernetesConfig.background, "devsecops-kubernetes");
