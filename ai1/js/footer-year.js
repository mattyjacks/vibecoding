/* footer-year.js - set current year in footer. */
(function () {
  "use strict";
  function init() {
    var els = document.querySelectorAll("[data-year]");
    var y = String(new Date().getFullYear());
    for (var i = 0; i < els.length; i++) { els[i].textContent = y; }
  }
  window.ValleyFooterYear = { init: init };
})();
