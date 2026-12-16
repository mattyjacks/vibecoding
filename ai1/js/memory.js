/* memory.js - demo 6: neon memory match. 8 pairs of emoji tiles,
 * move counter, best score via localStorage (guarded for file://). */
(function () {
  "use strict";

  var TILES = ["\u{1F680}", "\u{1F320}", "\u{1F496}", "\u26A1", "\u{1F680}", "\u{1F320}", "\u{1F496}", "\u26A1",
               "\u{1F47E}", "\u{1F984}", "\u{1F525}", "\u{1F49C}", "\u{1F47E}", "\u{1F984}", "\u{1F525}", "\u{1F49C}"];

  function store(key, value) {
    try { window.localStorage.setItem(key, String(value)); } catch (e) { /* file:// safe */ }
  }
  function read(key) {
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  }

  function shuffled(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function init() {
    var grid = document.getElementById("memoryGrid");
    var movesEl = document.getElementById("memoryMoves");
    var bestEl = document.getElementById("memoryBest");
    var restart = document.getElementById("memoryRestart");
    var status = document.getElementById("memoryStatus");
    if (!grid) { return; }

    var first = null, lock = false, moves = 0, matched = 0;
    var best = parseInt(read("valley-memory-best") || "", 10);

    function paint() {
      if (movesEl) { movesEl.textContent = String(moves); }
      if (bestEl) { bestEl.textContent = isNaN(best) ? "\u2014" : String(best); }
    }

    function deal() {
      grid.innerHTML = "";
      first = null; lock = false; moves = 0; matched = 0;
      var deck = shuffled(TILES);
      deck.forEach(function (face) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "memory-card";
        b.setAttribute("data-face", face);
        b.setAttribute("aria-label", "Hidden tile");
        b.textContent = "?";
        b.addEventListener("click", function () { flip(b); });
        grid.appendChild(b);
      });
      if (status) { status.textContent = "Find all 8 pairs."; }
      paint();
    }

    function flip(btn) {
      if (lock || btn.classList.contains("flipped")) { return; }
      btn.classList.add("flipped");
      btn.textContent = btn.getAttribute("data-face");
      if (!first) { first = btn; return; }
      moves += 1;
      if (first.getAttribute("data-face") === btn.getAttribute("data-face")) {
        first.classList.add("matched");
        btn.classList.add("matched");
        first = null;
        matched += 1;
        if (matched === 8) {
          if (status) { status.textContent = "Cleared in " + moves + " moves. DIE TRYING indeed."; }
          if (isNaN(best) || moves < best) {
            best = moves;
            store("valley-memory-best", moves);
          }
        }
      } else {
        lock = true;
        var a = first, b2 = btn;
        first = null;
        window.setTimeout(function () {
          a.classList.remove("flipped"); a.textContent = "?";
          b2.classList.remove("flipped"); b2.textContent = "?";
          lock = false;
        }, 700);
      }
      paint();
    }

    if (restart) { restart.addEventListener("click", deal); }
    deal();
  }

  window.ValleyMemory = { init: init };
  document.addEventListener("DOMContentLoaded", init);
})();
