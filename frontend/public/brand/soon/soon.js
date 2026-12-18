/* Arkam "coming soon" story: auto-advancing slides, tap left = next (RTL),
   tap right = back, hold to pause, keyboard arrows, and a notify-me form. */
(function () {
  var story = document.getElementById("story");
  if (!story) return;
  var slides = [].slice.call(story.querySelectorAll(".slide"));
  var fills = [].slice.call(story.querySelectorAll(".bars i"));
  var pauseBtn = story.querySelector(".pause");
  var pctNum = story.querySelector(".pct .num");
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var idx = 0, elapsed = 0, last = 0, paused = false, held = false, holdT = 0;
  var fa = function (n) { return String(n).replace(/\d/g, function (d) { return "۰۱۲۳۴۵۶۷۸۹"[d]; }); };

  function dur(i) { return Number(slides[i].getAttribute("data-ms")) || 0; }

  function show(i) {
    idx = Math.max(0, Math.min(slides.length - 1, i));
    elapsed = 0;
    slides.forEach(function (s, k) {
      if (k === idx) { s.classList.remove("is-on"); void s.offsetWidth; s.classList.add("is-on"); s.removeAttribute("aria-hidden"); }
      else { s.classList.remove("is-on"); s.setAttribute("aria-hidden", "true"); }
    });
    fills.forEach(function (f, k) { f.style.transform = "scaleX(" + (k < idx ? 1 : 0) + ")"; });
    if (!dur(idx)) fills[idx].style.transform = "scaleX(1)";
  }

  function setPaused(v) {
    paused = v;
    story.classList.toggle("paused", v);
    pauseBtn.setAttribute("aria-pressed", v ? "true" : "false");
    pauseBtn.setAttribute("aria-label", v ? "پخش" : "مکث");
  }

  function tick(t) {
    var dt = last ? Math.min(t - last, 100) : 0;
    last = t;
    var d = dur(idx);
    if (!paused && !held && d) {
      elapsed += dt;
      fills[idx].style.transform = "scaleX(" + Math.min(1, elapsed / d) + ")";
      if (elapsed >= d) show(idx + 1);
    }
    if (pctNum && slides[idx].classList.contains("s3")) {
      var p = Math.round(Math.min(1, Math.max(0, (elapsed - 300) / 5600)) * 86);
      pctNum.textContent = fa(reduce ? 86 : p);
    }
    requestAnimationFrame(tick);
  }

  // tap zones + hold-to-pause
  function zone(dir) {
    var el = story.querySelector(".tap." + dir);
    el.addEventListener("pointerdown", function () { holdT = setTimeout(function () { held = true; story.classList.add("paused"); }, 220); });
    var end = function () { clearTimeout(holdT); if (held) { held = false; if (!paused) story.classList.remove("paused"); return true; } return false; };
    el.addEventListener("pointerup", function () { if (!end()) show(idx + (dir === "next" ? 1 : -1)); });
    el.addEventListener("pointerleave", end);
    el.addEventListener("pointercancel", end);
    el.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  }
  zone("next"); zone("prev");

  // swipe (on the whole card, ignoring the form)
  var sx = 0, sy = 0;
  story.addEventListener("touchstart", function (e) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  story.addEventListener("touchend", function (e) {
    var dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5 && !e.target.closest("form")) show(idx + (dx > 0 ? 1 : -1));
  }, { passive: true });

  pauseBtn.addEventListener("click", function () { setPaused(!paused); });
  document.addEventListener("keydown", function (e) {
    if (e.target.closest && e.target.closest("form")) return;
    if (e.key === "ArrowLeft") show(idx + 1);
    else if (e.key === "ArrowRight") show(idx - 1);
    else if (e.key === " ") { e.preventDefault(); setPaused(!paused); }
  });
  document.addEventListener("visibilitychange", function () { if (document.hidden) last = 0; });
  story.querySelector(".replay").addEventListener("click", function () { setPaused(false); show(0); });

  // notify-me form -> /api/v1/newsletter/
  var form = document.getElementById("notify");
  var msg = form.querySelector(".msg");
  function cookie(n) { var m = document.cookie.match(new RegExp("(?:^|; )" + n + "=([^;]*)")); return m ? decodeURIComponent(m[1]) : ""; }
  form.addEventListener("focusin", function () { setPaused(true); });
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var email = form.email.value.trim(), btn = form.querySelector("button");
    msg.className = "msg";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg.className = "msg err"; msg.textContent = "لطفاً یک ایمیل درست وارد کنید."; return; }
    if (!form.consent.checked) { msg.className = "msg err"; msg.textContent = "برای ثبت، تیک رضایت را بزنید."; return; }
    btn.disabled = true; msg.textContent = "در حال ثبت…";
    var ready = cookie("csrftoken") ? Promise.resolve() : fetch("/api/v1/session/", { credentials: "same-origin" });
    ready.then(function () {
      return fetch("/api/v1/newsletter/", {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRFToken": cookie("csrftoken") },
        body: JSON.stringify({ email: email, consent: true })
      });
    }).then(function (r) {
      if (!r.ok) throw r;
      msg.textContent = "ثبت شد! به محض آماده شدن، خبرتان می‌کنیم.";
      form.reset();
    }).catch(function (r) {
      msg.className = "msg err";
      msg.textContent = r && r.status === 429 ? "چند لحظه بعد دوباره امتحان کنید." : "ثبت نشد؛ لطفاً دوباره امتحان کنید یا در اینستاگرام پیام بدهید.";
    }).then(function () { btn.disabled = false; });
  });

  show(0);
  requestAnimationFrame(tick);
})();
