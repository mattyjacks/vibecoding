/* counters.js - animate stat numbers once visible. Respects reduced motion. */
(function () {
  "use strict";
  function animate(el) {
    var target = parseInt(el.getAttribute("data-count"), 10);
    if (isNaN(target)) { return; }
    var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) { el.textContent = String(target); return; }
    var start = 0;
    var step = Math.max(1, Math.round(target / 40));
    var timer = setInterval(function () {
      start += step;
      if (start >= target) { start = target; clearInterval(timer); }
      el.textContent = String(start);
    }, 40);
  }
  function init() {
    var els = document.querySelectorAll("[data-count]");
    if (!els.length) { return; }
    if (!("IntersectionObserver" in window)) {
      for (var i = 0; i < els.length; i++) { animate(els[i]); }
      return;
    }
    var seen = new WeakSet();
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting && !seen.has(entry.target)) {
          seen.add(entry.target);
          animate(entry.target);
        }
      });
    });
    els.forEach(function (el) { io.observe(el); });
  }
  window.ValleyCounters = { init: init };
})();
