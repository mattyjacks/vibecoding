/* cards.js - filter demo cards by tag. */
(function () {
  "use strict";
  function init() {
    var buttons = document.querySelectorAll("[data-filter]");
    var cards = document.querySelectorAll("[data-tags]");
    if (!buttons.length || !cards.length) { return; }
    buttons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        var want = btn.getAttribute("data-filter");
        buttons.forEach(function (b) { b.classList.remove("btn-primary"); });
        btn.classList.add("btn-primary");
        cards.forEach(function (card) {
          var tags = (card.getAttribute("data-tags") || "").split(" ");
          var show = (want === "all" || tags.indexOf(want) !== -1);
          card.style.display = show ? "" : "none";
        });
      });
    });
  }
  window.ValleyCards = { init: init };
})();
