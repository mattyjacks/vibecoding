/* accessibility.js - skip link focus fix + aria live region for game. */
(function () {
  "use strict";
  function init() {
    var stage = document.getElementById("reactionStage");
    if (stage) { stage.setAttribute("aria-live", "polite"); }
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") {
        var nav = document.querySelector("[data-main-nav]");
        if (nav) { nav.classList.remove("open"); }
      }
    });
  }
  window.ValleyA11y = { init: init };
})();
