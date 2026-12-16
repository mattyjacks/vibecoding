/* forms.js - mailto contact form composer with validation.
 * No network: opens the visitor's email app addressed to ai@givegigs.com,
 * Valley's AI concierge inbox (GiveGigs Agent Mail front door). */
(function () {
  "use strict";
  function init() {
    var form = document.getElementById("contactForm");
    if (!form) { return; }
    var status = document.getElementById("formStatus");
    var nameEl = document.getElementById("cfName");
    var emailEl = document.getElementById("cfEmail");
    var topicEl = document.getElementById("cfTopic");
    var msgEl = document.getElementById("cfMsg");

    function say(text, bad) {
      if (!status) { return; }
      status.textContent = text;
      status.style.color = bad ? "var(--warn)" : "var(--ok)";
    }

    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var name = nameEl ? nameEl.value.trim() : "";
      var email = emailEl ? emailEl.value.trim() : "";
      var topic = topicEl ? topicEl.value : "";
      var msg = msgEl ? msgEl.value.trim() : "";

      if (name.length < 2) { say("Please add your name (2+ characters).", true); if (nameEl) { nameEl.focus(); } return; }
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        say("That email address looks off — fix it or leave it blank.", true);
        emailEl.focus();
        return;
      }
      if (!topic) { say("Please pick a topic so Matthew can route your note.", true); if (topicEl) { topicEl.focus(); } return; }
      if (msg.length < 10) { say("Please add a message (10+ characters) so Matthew knows what you need.", true); if (msgEl) { msgEl.focus(); } return; }

      var subject = encodeURIComponent("[" + topic + "] Hello from " + name);
      var body = encodeURIComponent(msg + "\n\n— " + name + (email ? " (" + email + ")" : ""));
      window.location.href = "mailto:ai@givegigs.com?subject=" + subject + "&body=" + body;
      say("Opening your email app to ai@givegigs.com — hit send there and Valley's team will reply.");
    });
  }
  window.ValleyForms = { init: init };
  document.addEventListener("DOMContentLoaded", init);
})();
