/* reveal.js - reveal-on-scroll via IntersectionObserver.
 * Adds .is-visible once; no-op without observer support. */
(function () {
  "use strict";
  function init() {
    var els = document.querySelectorAll(".reveal");
    if (!els.length) { return; }
    if (!("IntersectionObserver" in window)) {
      for (var i = 0; i < els.length; i++) { els[i].classList.add("is-visible"); }
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 });
    els.forEach(function (el) { io.observe(el); });
  }
  window.ValleyReveal = { init: init };
  document.addEventListener("DOMContentLoaded", init);
})();
