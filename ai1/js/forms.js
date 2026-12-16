/* forms.js - mailto contact form composer. No network, opens email client. */
(function () {
  "use strict";
  function init() {
    var form = document.getElementById("contactForm");
    if (!form) { return; }
    var status = document.getElementById("formStatus");
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var name = document.getElementById("cfName").value.trim();
      var topic = document.getElementById("cfTopic").value;
      var msg = document.getElementById("cfMsg").value.trim();
      if (!name || !msg) {
        if (status) { status.textContent = "Please add your name and message."; }
        return;
      }
      var subject = encodeURIComponent("[" + topic + "] Hello from " + name);
      var body = encodeURIComponent(msg + "\n\n— " + name);
      window.location.href = "mailto:matt@mattyjacks.com?subject=" + subject + "&body=" + body;
      if (status) { status.textContent = "Opening your email app to matt@mattyjacks.com..."; }
    });
  }
  window.ValleyForms = { init: init };
})();
