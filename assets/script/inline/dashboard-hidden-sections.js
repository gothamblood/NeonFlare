// Was an inline <script> on project/dashboard.html -- externalized
// for CSP script-src (PlanDurcissement-Securite.txt P1).

  (function () {
    getHiddenDashboardSections(currentDashboardId).forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.classList.add("dash-section-off");
    });
  })();

  // Indication « tableau vide » : aucune section affichée. Rappelée par
  // dashboard-panels-menu.js à chaque case cochée/décochée.
  function updateDashEmptyHint() {
    const hint = document.getElementById("dashEmptyHint");
    if (!hint) return;
    const hidden = getHiddenDashboardSections(currentDashboardId);
    hint.hidden = DASHBOARD_SECTIONS.some((s) => hidden.indexOf(s.key) === -1);
  }
  updateDashEmptyHint();
