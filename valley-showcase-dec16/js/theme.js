/* MattyJacks demo — theme toggle with localStorage. File:// safe. */
(function () {
  "use strict";
  var btn = document.getElementById("themeToggle");
  function current() {
    try { return localStorage.getItem("mj-theme") || "dark"; }
    catch (e) { return "dark"; }
  }
  function apply(t) {
    document.body.classList.toggle("light", t === "light");
    if (btn) btn.textContent = t === "light" ? "Dark mode" : "Light mode";
  }
  apply(current());
  if (btn) {
    btn.addEventListener("click", function () {
      var next = document.body.classList.contains("light") ? "dark" : "light";
      try { localStorage.setItem("mj-theme", next); } catch (e) {}
      apply(next);
    });
  }
})();
