/* MattyJacks demo — nav: mobile toggle, active link, smooth anchors.
   Classic script, file:// safe. */
(function () {
  "use strict";
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var nav = document.querySelector("nav.top");
  var toggle = document.getElementById("navToggle");
  if (nav && toggle) {
    toggle.addEventListener("click", function () {
      var open = nav.classList.toggle("open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
  }
  /* Highlight the current page link. */
  var here = location.pathname.split("/").pop() || "index.html";
  document.querySelectorAll("nav.top a[href]").forEach(function (a) {
    var target = a.getAttribute("href").split("#")[0];
    if (target === here || (here === "" && target === "index.html")) {
      a.setAttribute("aria-current", "page");
    }
  });
  /* Smooth scroll for in-page anchors. */
  document.querySelectorAll('a[href^="#"]').forEach(function (a) {
    a.addEventListener("click", function (e) {
      var id = a.getAttribute("href");
      if (id.length < 2) return;
      var target = document.querySelector(id);
      if (!target) return;
      e.preventDefault();
      if (reduceMotion) { target.scrollIntoView(); }
      else { target.scrollIntoView({ behavior: "smooth", block: "start" }); }
    });
  });
})();
