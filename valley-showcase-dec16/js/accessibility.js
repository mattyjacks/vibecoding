/* MattyJacks demo — small accessibility helpers. Classic script. */
(function () {
  "use strict";
  /* Announce theme + game changes politely where a live region exists. */
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      document.querySelectorAll(".card.open").forEach(function (card) {
        card.classList.remove("open");
        var b = card.querySelector(".flip-btn");
        if (b) { b.setAttribute("aria-expanded", "false"); b.textContent = "Flip card"; }
      });
    }
  });
})();
