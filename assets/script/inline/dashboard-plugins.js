// Panneaux des plugins activés (plugins/loader.js) : construits ici, avant
// le masquage des sections (dashboard-hidden-sections.js), l'aide « ? »
// (dashboard-help.js) et la disposition libre (dashboard-layout-init.js),
// pour qu'ils soient traités exactement comme les panneaux du cœur.
// Aucun plugin activé = rien à faire.
if (typeof window.NeonFlarePlugins === "object" && window.NeonFlarePlugins) {
  window.NeonFlarePlugins.mountDashboardPanels();
}
