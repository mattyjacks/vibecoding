/* MattyJacks demo — main entry: neon starfield backdrop.
   Classic script (no modules/imports), file:// safe, zero network. */
(function () {
  "use strict";
  var sky = document.getElementById("stars");
  if (!sky) return;
  for (var i = 0; i < 90; i++) {
    var s = document.createElement("div");
    s.className = "star";
    var sz = 1 + Math.random() * 2;
    s.style.width = sz + "px";
    s.style.height = sz + "px";
    s.style.left = (Math.random() * 100) + "%";
    s.style.top = (Math.random() * 100) + "%";
    s.style.opacity = (0.25 + Math.random() * 0.6).toFixed(2);
    var pick = Math.random();
    if (pick < 0.12) {
      s.style.background = "#ff2fb3";
      s.style.boxShadow = "0 0 8px #ff2fb3";
    } else if (pick < 0.25) {
      s.style.background = "#38e1ff";
      s.style.boxShadow = "0 0 8px #38e1ff";
    }
    sky.appendChild(s);
  }
})();
