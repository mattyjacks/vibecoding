/* MattyJacks demo — dynamic footer year. Classic script, file:// safe. */
(function () {
  "use strict";
  var year = String(new Date().getFullYear());
  document.querySelectorAll("[data-year]").forEach(function (n) {
    n.textContent = year;
  });
})();
