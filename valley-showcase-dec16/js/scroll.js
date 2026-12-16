/* MattyJacks demo — scroll helpers: reveal-on-scroll + back-to-top.
   Classic script, file:// safe. */
(function () {
  "use strict";
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var btn = document.getElementById("backTop");
  if (btn) {
    window.addEventListener("scroll", function () {
      btn.classList.toggle("show", window.scrollY > 600);
    }, { passive: true });
    btn.addEventListener("click", function () {
      if (reduceMotion) { window.scrollTo(0, 0); }
      else { window.scrollTo({ top: 0, behavior: "smooth" }); }
    });
  }
  var items = document.querySelectorAll("[data-reveal]");
  if (!items.length || reduceMotion || !("IntersectionObserver" in window)) return;
  var ob = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      if (en.isIntersecting) {
        en.target.classList.add("reveal");
        ob.unobserve(en.target);
      }
    });
  }, { threshold: 0.15 });
  items.forEach(function (n) { ob.observe(n); });
})();
