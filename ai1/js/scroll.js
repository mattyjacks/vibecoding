/* scroll.js - smooth back-to-top button. */
(function () {
  "use strict";
  function init() {
    var btn = document.getElementById("toTop");
    if (!btn) { return; }
    btn.addEventListener("click", function () {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }
  window.ValleyScroll = { init: init };
})();
