/* faq.js - accessible accordion: one open at a time, Escape closes. */
(function () {
  "use strict";
  function init() {
    var items = document.querySelectorAll(".faq-item");
    if (!items.length) { return; }
    items.forEach(function (item) {
      var q = item.querySelector(".faq-q");
      var a = item.querySelector(".faq-a");
      if (!q || !a) { return; }
      q.setAttribute("aria-expanded", "false");
      q.addEventListener("click", function () {
        var open = q.getAttribute("aria-expanded") === "true";
        items.forEach(function (other) {
          var oq = other.querySelector(".faq-q");
          var oa = other.querySelector(".faq-a");
          if (oq && oa) { oq.setAttribute("aria-expanded", "false"); oa.hidden = true; }
        });
        q.setAttribute("aria-expanded", open ? "false" : "true");
        a.hidden = open;
      });
    });
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") {
        items.forEach(function (item) {
          var q = item.querySelector(".faq-q");
          var a = item.querySelector(".faq-a");
          if (q && a) { q.setAttribute("aria-expanded", "false"); a.hidden = true; }
        });
      }
    });
  }
  window.ValleyFaq = { init: init };
  document.addEventListener("DOMContentLoaded", init);
})();
