/* theme.js - high-contrast toggle stored in memory only (file:// safe, no localStorage dependency). */
(function () {
  "use strict";
  var high = false;
  function apply() {
    document.body.style.filter = high ? "contrast(1.25)" : "";
  }
  function init() {
    var btn = document.getElementById("contrastToggle");
    if (!btn) { return; }
    btn.addEventListener("click", function () {
      high = !high;
      apply();
      btn.setAttribute("aria-pressed", high ? "true" : "false");
    });
  }
  window.ValleyTheme = { init: init };
})();
