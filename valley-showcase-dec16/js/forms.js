/* MattyJacks demo — contact form: front-end validation + mailto compose.
   No backend. Builds a mailto: link to matt@mattyjacks.com. Classic script. */
(function () {
  "use strict";
  var form = document.getElementById("contactForm");
  if (!form) return;
  var nameEl = document.getElementById("cfName");
  var emailEl = document.getElementById("cfEmail");
  var topicEl = document.getElementById("cfTopic");
  var msgEl = document.getElementById("cfMsg");
  var status = document.getElementById("cfStatus");
  function setErr(id, text) {
    var n = document.getElementById(id);
    if (n) n.textContent = text || "";
  }
  function validEmail(v) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
  }
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var ok = true;
    setErr("cfNameErr", ""); setErr("cfEmailErr", ""); setErr("cfMsgErr", "");
    var name = nameEl.value.trim();
    var email = emailEl.value.trim();
    var topic = topicEl.value;
    var body = msgEl.value.trim();
    if (name.length < 2) { setErr("cfNameErr", "Please enter your name."); ok = false; }
    if (!validEmail(email)) { setErr("cfEmailErr", "Please enter a valid email address."); ok = false; }
    if (body.length < 10) { setErr("cfMsgErr", "Please write at least 10 characters so we can help."); ok = false; }
    if (!ok) {
      status.textContent = "Please fix the highlighted fields and try again.";
      return;
    }
    var subject = encodeURIComponent("[MattyJacks demo] " + topic + " — " + name);
    var text = encodeURIComponent("Name: " + name + "\nEmail: " + email + "\nTopic: " + topic + "\n\n" + body);
    status.textContent = "Opening your email app to send to matt@mattyjacks.com…";
    location.href = "mailto:matt@mattyjacks.com?subject=" + subject + "&body=" + text;
  });
})();
