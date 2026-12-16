/* nav.js - mobile nav toggle + current page marker. */
(function () {
  "use strict";
  function init() {
    var toggle = document.querySelector("[data-nav-toggle]");
    var nav = document.querySelector("[data-main-nav]");
    if (toggle && nav) {
      toggle.addEventListener("click", function () {
        var open = nav.classList.toggle("open");
        toggle.setAttribute("aria-expanded", open ? "true" : "false");
      });
    }
    var path = window.location.pathname.split("/").pop() || "index.html";
    var links = document.querySelectorAll("nav.main-nav a");
    for (var i = 0; i < links.length; i++) {
      var href = links[i].getAttribute("href");
      if (href === path) { links[i].setAttribute("aria-current", "page"); }
    }
  }
  window.ValleyNav = { init: init };
})();
