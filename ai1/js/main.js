/* main.js - shared startup for Valley's AI Playground. Classic script, no dependencies. */
(function () {
  "use strict";
  document.documentElement.classList.add("js");
  document.addEventListener("DOMContentLoaded", function () {
    if (window.ValleyNav) { window.ValleyNav.init(); }
    if (window.ValleyCounters) { window.ValleyCounters.init(); }
    if (window.ValleyGame) { window.ValleyGame.init(); }
    if (window.ValleyCards) { window.ValleyCards.init(); }
    if (window.ValleyWorkflow) { window.ValleyWorkflow.init(); }
    if (window.ValleyForms) { window.ValleyForms.init(); }
    if (window.ValleyTheme) { window.ValleyTheme.init(); }
    if (window.ValleyScroll) { window.ValleyScroll.init(); }
    if (window.ValleyFooterYear) { window.ValleyFooterYear.init(); }
    if (window.ValleyA11y) { window.ValleyA11y.init(); }
    if (window.ValleyPromptBuilder) { window.ValleyPromptBuilder.init(); }
    if (window.ValleyThemePlayground) { window.ValleyThemePlayground.init(); }
    if (window.ValleySpeed) { window.ValleySpeed.init(); }
    if (window.ValleyMemory) { window.ValleyMemory.init(); }
    if (window.ValleyReveal) { window.ValleyReveal.init(); }
    if (window.ValleyFaq) { window.ValleyFaq.init(); }
    if (window.ValleyCopy) { window.ValleyCopy.init(); }
  });
})();
