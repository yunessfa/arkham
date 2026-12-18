/* Applies the remembered theme before first paint (CSP: external, no inline JS). */
(function () {
  try {
    // Only the dark theme exists now; forget any old light-theme choice.
    localStorage.removeItem("arkham-theme");
    document.documentElement.setAttribute("data-design", "noir_hive");
  } catch (e) {}
})();
