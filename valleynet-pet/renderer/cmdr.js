'use strict';
/* ValleyNet Pet — GiveGigs panel (renderer side).
   Sign-in status, token entry, Valley Commander chat, approval-gated writes,
   unread-mail bubbles. Clicking a mail bubble opens https://givegigs.com/mail.

   Approval rule (mirrors main/givegigs.js): the pet READS by default. Any
   send/spend/mutate step arrives as a pendingAction card with Approve + Deny.
   Approve = Matthew explicitly allowed that one action. Deny (or ignoring the
   card) cancels it. No auto-execution anywhere in this file. */

(function () {
  var panel = document.getElementById('ggPanel');
  var statusDot = document.getElementById('ggDot');
  var statusText = document.getElementById('ggStatus');
  var signinBox = document.getElementById('ggSignin');
  var appBox = document.getElementById('ggApp');
  var tokenInput = document.getElementById('ggToken');
  var replyBox = document.getElementById('ggReply');
  var actionsBox = document.getElementById('ggActions');
  var promptInput = document.getElementById('ggPrompt');
  var api = window.ggAPI || null;

  function bubbleSay(text, ms) {
    // Reuse the pet speech bubble when available; fall back to the reply box.
    if (typeof window.petSay === 'function') window.petSay(text, ms || 4200);
    else { replyBox.textContent = text; }
  }

  function renderStatus(s) {
    if (!s) return;
    var on = !!(s.connected && s.signedIn);
    statusDot.classList.toggle('on', on);
    statusText.textContent = on
      ? 'GiveGigs ● ' + ((s.profile && s.profile.email) || 'connected')
      : 'GiveGigs ○ signed out';
    signinBox.classList.toggle('hidden', on);
    appBox.classList.toggle('hidden', !on);
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function renderActions(list) {
    actionsBox.innerHTML = '';
    (list || []).forEach(function (a) {
      var card = document.createElement('div');
      card.className = 'gg-action';
      card.innerHTML =
        '<div class="gg-action-title">Needs approval — ' + esc(a.kind) + '</div>' +
        '<div class="gg-action-summary">' + esc(a.summary) + '</div>' +
        '<div class="gg-action-btns"></div>';
      var btns = card.querySelector('.gg-action-btns');
      var ok = document.createElement('button');
      ok.type = 'button';
      ok.textContent = 'Approve';
      ok.addEventListener('click', function () {
        api.approve(a.id).then(function (res) {
          card.remove();
          bubbleSay('Approved and sent. ' + (res && res.reply ? String(res.reply).slice(0, 140) : 'Done.'));
        }).catch(function (err) {
          bubbleSay('Approve failed: ' + (err && err.message ? err.message : err));
        });
      });
      var no = document.createElement('button');
      no.type = 'button';
      no.textContent = 'Deny';
      no.addEventListener('click', function () {
        api.deny(a.id).then(function () { card.remove(); });
        bubbleSay('Denied — nothing was sent.');
      });
      btns.appendChild(ok);
      btns.appendChild(no);
      actionsBox.appendChild(card);
    });
  }

  if (!api) {
    statusText.textContent = 'GiveGigs ○ unavailable (no bridge)';
    return;
  }

  document.getElementById('btnBrowserSignin').addEventListener('click', function () {
    // Opens the SYSTEM browser; Matthew approves there, then pastes the API
    // key below (or hits Verify if a device flow completed the session).
    api.openBrowserSignIn();
    bubbleSay('Browser opened — sign in to GiveGigs, then paste your API key here.', 5000);
  });

  document.getElementById('btnSaveToken').addEventListener('click', function () {
    var t = tokenInput.value;
    tokenInput.value = ''; // never leave the key sitting in the DOM
    api.saveToken(t).then(function (res) {
      if (res && res.ok) {
        bubbleSay('Signed in! Valley Commander is live. Ask me anything.');
        api.getStatus().then(renderStatus);
      } else {
        bubbleSay('That key did not verify. Try again?');
      }
    }).catch(function (err) {
      bubbleSay('Sign-in failed: ' + (err && err.message ? err.message : err), 5000);
    });
  });

  document.getElementById('btnVerify').addEventListener('click', function () {
    api.verify().then(function (res) {
      bubbleSay(res && res.ok ? 'Session verified — still connected.' : 'Not connected. Sign in below.');
    });
  });

  document.getElementById('btnSignOut').addEventListener('click', function () {
    api.signOut().then(function () {
      renderActions([]);
      replyBox.textContent = 'Signed out. Valley still keeps you company offline.';
    });
  });

  document.getElementById('btnAsk').addEventListener('click', function () {
    var q = promptInput.value.trim();
    if (!q) return;
    replyBox.textContent = 'Consulting Valley Commander…';
    api.commander(q).then(function (res) {
      replyBox.textContent = (res && res.reply) || '(empty reply)';
      renderActions(res && res.pendingActions);
      promptInput.value = '';
      if (res && res.pendingActions && res.pendingActions.length) {
        bubbleSay('Commander replied — ' + res.pendingActions.length + ' action(s) need your approval below.', 5000);
      }
    }).catch(function (err) {
      replyBox.textContent = 'Commander error: ' + (err && err.message ? err.message : err);
    });
  });

  promptInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') document.getElementById('btnAsk').click();
  });

  // New unread mail / tasks / reminders -> pet bubble. Click bubble -> mail page.
  var mailClickHandler = null;
  api.onMail(function (items) {
    if (!items || !items.length) return;
    var first = items[0];
    var extra = items.length > 1 ? ' (+' + (items.length - 1) + ' more)' : '';
    bubbleSay('New ' + first.kind + ' from ' + first.from + ': ' + first.subject + extra + ' — click me to open mail.', 8000);
    var bubble = document.getElementById('bubble');
    if (mailClickHandler) bubble.removeEventListener('click', mailClickHandler);
    mailClickHandler = function () { api.openMail(); };
    bubble.addEventListener('click', mailClickHandler);
    bubble.classList.add('clickable');
  });

  api.onNotice(function (text) { bubbleSay(text, 5000); });
  api.onStatus(function (s) { renderStatus(s); });
  api.onOpenSignIn(function () {
    panel.classList.remove('hidden');
    bubbleSay('Sign in to GiveGigs below — browser first, then paste the key.', 5000);
  });

  document.getElementById('btnMail').addEventListener('click', function () { api.openMail(); });
  document.getElementById('btnToggleGg').addEventListener('click', function () {
    panel.classList.toggle('hidden');
  });

  api.getStatus().then(renderStatus);
})();
