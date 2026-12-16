/* theme-playground.js - demo 3: live-switch CSS variables.
 * Swatches + sliders recolor the whole page instantly via :root.
 * file:// safe (no storage). Reset restores Valley defaults. */
(function () {
  "use strict";

  var DEFAULTS = {
    "--pink": "#ff4fd8",
    "--blue": "#38e1ff",
    "--gold": "#ffcf5c",
    "--bg": "#070b1a"
  };

  function setVar(name, value) {
    document.documentElement.style.setProperty(name, value);
  }

  function init() {
    var root = document.getElementById("demo-theme");
    if (!root) { return; }
    var swatches = root.querySelectorAll("[data-theme-var][data-theme-val]");
    for (var i = 0; i < swatches.length; i++) {
      swatches[i].addEventListener("click", function () {
        setVar(this.getAttribute("data-theme-var"), this.getAttribute("data-theme-val"));
        var group = this.parentElement.querySelectorAll(".swatch");
        for (var j = 0; j < group.length; j++) { group[j].setAttribute("aria-pressed", "false"); }
        this.setAttribute("aria-pressed", "true");
      });
    }
    var sliders = root.querySelectorAll('input[type="range"][data-theme-var]');
    for (var k = 0; k < sliders.length; k++) {
      sliders[k].addEventListener("input", function () {
        setVar(this.getAttribute("data-theme-var"), this.value);
      });
    }
    var reset = document.getElementById("themeReset");
    if (reset) {
      reset.addEventListener("click", function () {
        Object.keys(DEFAULTS).forEach(function (key) { setVar(key, DEFAULTS[key]); });
        for (var m = 0; m < sliders.length; m++) {
          var v = sliders[m].getAttribute("data-theme-var");
          if (DEFAULTS[v]) { sliders[m].value = DEFAULTS[v]; }
        }
      });
    }
  }

  window.ValleyThemePlayground = { init: init, defaults: DEFAULTS };
  document.addEventListener("DOMContentLoaded", init);
})();
