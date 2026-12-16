/* copy.js - generic one-click copy buttons.
 * <button data-copy-target="#someId"> copies that element's text.
 * Classic script, clipboard with execCommand fallback. */
(function () {
  "use strict";
  function init() {
    var btns = document.querySelectorAll("[data-copy-target]");
    for (var i = 0; i < btns.length; i++) {
      (function (btn) {
        btn.addEventListener("click", function () {
          var target = document.querySelector(btn.getAttribute("data-copy-target"));
          if (!target) { return; }
          var text = target.textContent;
          var label = btn.textContent;
          function done(ok) {
            btn.textContent = ok ? "Copied!" : "Select + Ctrl+C";
            window.setTimeout(function () { btn.textContent = label; }, 1600);
          }
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); });
          } else {
            var ta = document.createElement("textarea");
            ta.value = text;
            document.body.appendChild(ta);
            ta.select();
            try { document.execCommand("copy"); done(true); }
            catch (e) { done(false); }
            document.body.removeChild(ta);
          }
        });
      })(btns[i]);
    }
  }
  window.ValleyCopy = { init: init };
  document.addEventListener("DOMContentLoaded", init);
})();
