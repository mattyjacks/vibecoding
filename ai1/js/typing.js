/* typing.js - live typing effect for the hero typing line.
 * Types Valley's rotating one-liners, deletes, repeats.
 * Instant full text when the user prefers reduced motion. */
(function () {
  "use strict";

  var LINES = [
    "Valley here — your AI concierge. Take the tour.",
    "No frameworks. No tracking. Just neon.",
    "Play a demo in 30 seconds. Dare you.",
    "DIE TRYING energy, shipped static."
  ];

  function init() {
    var el = document.getElementById("typingText");
    if (!el) { return; }
    var reduce = window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      el.textContent = LINES[0];
      return;
    }
    var li = 0, ci = 0, deleting = false;
    function tick() {
      var line = LINES[li];
      if (!deleting) {
        ci += 1;
        el.textContent = line.slice(0, ci);
        if (ci >= line.length) {
          deleting = true;
          window.setTimeout(tick, 1800);
          return;
        }
        window.setTimeout(tick, 34 + Math.random() * 46);
      } else {
        ci -= 2;
        if (ci <= 0) {
          ci = 0; deleting = false;
          li = (li + 1) % LINES.length;
          window.setTimeout(tick, 450);
          return;
        }
        el.textContent = line.slice(0, ci);
        window.setTimeout(tick, 18);
      }
    }
    tick();
  }

  window.ValleyTyping = { init: init };
  document.addEventListener("DOMContentLoaded", init);
})();
