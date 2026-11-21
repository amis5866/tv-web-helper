/*
 * a13 for Samsung TV (TizenBrew site-modification module).
 *
 * Injected into every page of 13tv.co.il before the site's own scripts run. It does three things:
 *   1. keeps advertising code from loading (there is no ad-blocker extension on a TV),
 *   2. tidies what the blocked ads leave behind,
 *   3. makes a site built for touch and mouse usable with a TV remote (on-screen pointer,
 *      full-screen video mode, media keys).
 *
 * Must stay compatible with the TV's browser engine (Chromium 94 on 2023 models): no syntax
 * newer than ES2020.
 */
(function () {
  "use strict";
  if (window.__a13tv) return;
  window.__a13tv = true;

  var isTop = window.top === window;

  // ---------------------------------------------------------------------------------------
  // 1. Advertising
  // ---------------------------------------------------------------------------------------

  // Hosts that only serve ads, ad auctions or ad tracking on this site.
  var AD_HOSTS = [
    "doubleclick.net",
    "googlesyndication.com",
    "googletagservices.com",
    "googleadservices.com",
    "imasdk.googleapis.com",
    "taboola.com",
    "tblcontent.com",
    "valuad.cloud",
    "dxmdp.com",
    "minute-ly.com",
    "outbrain.com",
    "criteo.com",
    "criteo.net",
    "amazon-adsystem.com",
    "adnxs.com",
    "pubmatic.com",
    "rubiconproject.com",
    "openx.net",
    "adsrvr.org",
    "moatads.com",
    "scorecardresearch.com",
  ];

  function isAdUrl(value) {
    if (!value) return false;
    var host;
    try {
      host = new URL(String(value), location.href).hostname;
    } catch (e) {
      return false;
    }
    for (var i = 0; i < AD_HOSTS.length; i++) {
      var h = AD_HOSTS[i];
      if (host === h || host.slice(-h.length - 1) === "." + h) return true;
    }
    return false;
  }

  // An empty script that loads successfully. 13tv decides whether to show its player by
  // loading Google's video-ad library and refusing to play if that load fails; a script that
  // loads but contains nothing satisfies the check without running any ad code.
  var EMPTY_SCRIPT = "data:text/javascript;charset=utf-8,";

  function patchUrlProperty(proto, name, replacement) {
    var descriptor = Object.getOwnPropertyDescriptor(proto, name);
    if (!descriptor || !descriptor.set) return;
    Object.defineProperty(proto, name, {
      configurable: true,
      enumerable: descriptor.enumerable,
      get: descriptor.get,
      set: function (value) {
        descriptor.set.call(this, isAdUrl(value) ? replacement : value);
      },
    });
  }
  patchUrlProperty(HTMLScriptElement.prototype, "src", EMPTY_SCRIPT);
  patchUrlProperty(HTMLIFrameElement.prototype, "src", "about:blank");
  patchUrlProperty(HTMLImageElement.prototype, "src", "data:image/gif;base64,R0lGODlhAQABAAAAACw=");

  var nativeSetAttribute = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (name, value) {
    if (typeof name === "string" && name.toLowerCase() === "src" && isAdUrl(value)) {
      if (this.tagName === "SCRIPT") value = EMPTY_SCRIPT;
      else if (this.tagName === "IFRAME") value = "about:blank";
    }
    return nativeSetAttribute.call(this, name, value);
  };

  // Ad requests made from code: fail them the way a blocked request fails.
  var nativeFetch = window.fetch;
  if (nativeFetch) {
    window.fetch = function (input, init) {
      var url = typeof input === "string" ? input : input && input.url;
      if (isAdUrl(url)) return Promise.reject(new TypeError("Failed to fetch"));
      return nativeFetch.call(this, input, init);
    };
  }
  var nativeOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    this.__a13Blocked = isAdUrl(url);
    return nativeOpen.apply(this, arguments);
  };
  var nativeSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function () {
    if (this.__a13Blocked) {
      var xhr = this;
      setTimeout(function () {
        xhr.dispatchEvent(new Event("error"));
        xhr.dispatchEvent(new Event("loadend"));
      }, 0);
      return undefined;
    }
    return nativeSend.apply(this, arguments);
  };
  if (navigator.sendBeacon) {
    var nativeBeacon = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = function (url, data) {
      return isAdUrl(url) ? true : nativeBeacon(url, data);
    };
  }

  // ---------------------------------------------------------------------------------------
  // 2. Tidying up
  // ---------------------------------------------------------------------------------------

  var AD_LABEL = "פרסומת"; // "advertisement"

  var STYLE = [
    "[data-a13-hidden]{display:none!important}",
    // On-screen pointer
    "#a13-pointer{position:fixed;left:0;top:0;width:36px;height:36px;margin:-18px 0 0 -18px;border-radius:50%;",
    "border:4px solid #fff;background:rgba(255,77,141,.55);box-shadow:0 0 0 2px rgba(0,0,0,.6);",
    "z-index:2147483647;pointer-events:none;transition:opacity .2s}",
    "html.a13-full #a13-pointer,#a13-pointer.a13-idle{opacity:0}",
    // Full-screen video mode: the video covers the screen, its wrappers are flattened
    "html.a13-full,html.a13-full body{overflow:hidden!important;background:#000!important}",
    "html.a13-full .a13-target{position:fixed!important;top:0!important;left:0!important;width:100vw!important;",
    "height:100vh!important;max-width:none!important;max-height:none!important;margin:0!important;padding:0!important;",
    "border:0!important;transform:none!important;z-index:2147483646!important;background:#000!important}",
    "html.a13-full video.a13-target{object-fit:contain!important}",
    "html.a13-full .a13-chain{position:static!important;transform:none!important;filter:none!important;",
    "perspective:none!important;contain:none!important;will-change:auto!important;isolation:auto!important;",
    "opacity:1!important;z-index:auto!important;overflow:visible!important;clip-path:none!important}",
    // Hint and progress bar shown in full-screen mode
    "#a13-osd{position:fixed;left:0;right:0;bottom:0;padding:28px 60px 36px;z-index:2147483647;display:none;",
    "background:linear-gradient(transparent,rgba(0,0,0,.85));color:#fff;font:28px/1.3 sans-serif;direction:ltr}",
    "html.a13-full #a13-osd.a13-show{display:block}",
    "#a13-osd .bar{height:8px;background:rgba(255,255,255,.3);border-radius:4px;margin-top:16px;overflow:hidden}",
    "#a13-osd .bar>i{display:block;height:100%;width:0;background:#ff4d8d}",
    "#a13-osd .row{display:flex;justify-content:space-between}",
  ].join("");

  function addStyle() {
    if (document.getElementById("a13-style")) return;
    var style = document.createElement("style");
    style.id = "a13-style";
    style.textContent = STYLE;
    (document.head || document.documentElement).appendChild(style);
  }

  function isAdLabelOnly(el) {
    var text = el.textContent.trim();
    if (text === AD_LABEL) return true;
    if (text !== "") return false;
    var pseudo = ["::before", "::after"];
    for (var i = 0; i < pseudo.length; i++) {
      if (getComputedStyle(el, pseudo[i]).content.indexOf(AD_LABEL) !== -1) return true;
    }
    return false;
  }

  // With the ads gone the site still leaves boxes labelled "advertisement"; hide each one.
  function hideAdBoxes() {
    if (!document.body) return;
    var candidates = document.querySelectorAll(
      "div:not([data-a13-hidden]),aside:not([data-a13-hidden]),section:not([data-a13-hidden])",
    );
    for (var i = 0; i < candidates.length; i++) {
      var el = candidates[i];
      if (el.childElementCount > 3 || el.querySelector("video,img[src],a[href]")) continue;
      if (!isAdLabelOnly(el)) continue;
      var box = el;
      while (
        box.parentElement &&
        box.parentElement !== document.body &&
        box.parentElement.childElementCount === 1 &&
        box.parentElement.textContent.trim().replace(AD_LABEL, "") === ""
      ) {
        box = box.parentElement;
      }
      box.setAttribute("data-a13-hidden", "ad-box");
    }
    // Frames that were pointed at an ad host before this script could intercept them.
    var frames = document.querySelectorAll("iframe[src]");
    for (var j = 0; j < frames.length; j++) {
      if (isAdUrl(frames[j].getAttribute("src"))) frames[j].setAttribute("data-a13-hidden", "ad-frame");
    }
  }

  var sweepTimer = 0;
  function scheduleSweep() {
    if (sweepTimer) return;
    sweepTimer = setTimeout(function () {
      sweepTimer = 0;
      hideAdBoxes();
    }, 500);
  }

  // ---------------------------------------------------------------------------------------
  // 3. Remote control
  // ---------------------------------------------------------------------------------------
  // Only the top page handles keys; frames (if any) are driven through it.

  var KEY = {
    LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, ENTER: 13,
    BACK: 10009, // Samsung remote "Return"
    PLAY: 415, PAUSE: 19, STOP: 413, PLAY_PAUSE: 10252, REWIND: 412, FAST_FORWARD: 417,
  };

  var pointer = null;
  var osd = null;
  var px = 0;
  var py = 0;
  var lastMove = 0;
  var speed = 0;
  var idleTimer = 0;
  var osdTimer = 0;

  function mainVideo() {
    var videos = document.querySelectorAll("video");
    var best = null;
    var bestArea = 0;
    for (var i = 0; i < videos.length; i++) {
      var r = videos[i].getBoundingClientRect();
      var area = r.width * r.height;
      if (area > bestArea) {
        best = videos[i];
        bestArea = area;
      }
    }
    return best;
  }

  function isFull() {
    return document.documentElement.classList.contains("a13-full");
  }

  function setFull(on) {
    var rootEl = document.documentElement;
    var marked = document.querySelectorAll(".a13-target,.a13-chain");
    for (var i = 0; i < marked.length; i++) marked[i].classList.remove("a13-target", "a13-chain");
    if (!on) {
      rootEl.classList.remove("a13-full");
      return;
    }
    var video = mainVideo();
    if (!video) return;
    video.classList.add("a13-target");
    for (var el = video.parentElement; el && el !== rootEl; el = el.parentElement) el.classList.add("a13-chain");
    rootEl.classList.add("a13-full");
    showOsd();
  }

  function fmt(seconds) {
    if (!isFinite(seconds)) return "LIVE";
    var s = Math.max(0, Math.floor(seconds));
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var sec = s % 60;
    return (h ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + (sec < 10 ? "0" : "") + sec;
  }

  function showOsd() {
    var video = mainVideo();
    if (!osd || !video) return;
    var live = !isFinite(video.duration);
    osd.querySelector(".time").textContent = live ? "LIVE" : fmt(video.currentTime) + " / " + fmt(video.duration);
    osd.querySelector(".state").textContent = video.paused ? "❚❚" : "▶";
    osd.querySelector(".bar>i").style.width = live ? "100%" : (100 * video.currentTime) / video.duration + "%";
    osd.classList.add("a13-show");
    clearTimeout(osdTimer);
    osdTimer = setTimeout(function () {
      if (!mainVideo() || !mainVideo().paused) osd.classList.remove("a13-show");
    }, 4000);
  }

  function togglePlay() {
    var video = mainVideo();
    if (!video) return;
    if (video.paused) {
      var p = video.play();
      if (p && p.catch) p.catch(function () {});
    } else {
      video.pause();
    }
    setTimeout(showOsd, 50);
  }

  function seek(delta) {
    var video = mainVideo();
    if (!video || !isFinite(video.duration)) return;
    video.currentTime = Math.max(0, Math.min(video.duration - 1, video.currentTime + delta));
    showOsd();
  }

  function movePointer(dx, dy) {
    var now = Date.now();
    // Holding a direction accelerates; a fresh press starts slowly for precise moves.
    speed = now - lastMove < 180 ? Math.min(speed + 6, 70) : 22;
    lastMove = now;
    var w = window.innerWidth;
    var h = window.innerHeight;
    px += dx * speed;
    py += dy * speed;
    // Pushing against the top or bottom edge scrolls the page instead.
    if (py < 20) {
      scrollAt(-speed * 3);
      py = 20;
    } else if (py > h - 20) {
      scrollAt(speed * 3);
      py = h - 20;
    }
    px = Math.max(10, Math.min(w - 10, px));
    placePointer();
  }

  function placePointer() {
    if (!pointer) return;
    pointer.style.transform = "translate(" + px + "px," + py + "px)";
    pointer.classList.remove("a13-idle");
    clearTimeout(idleTimer);
    idleTimer = setTimeout(function () {
      pointer.classList.add("a13-idle");
    }, 6000);
    var el = document.elementFromPoint(px, py);
    if (el) fire(el, "mousemove");
  }

  // Scroll the innermost scrollable element under the pointer, else the page.
  function scrollAt(amount) {
    var el = document.elementFromPoint(px, Math.max(1, Math.min(window.innerHeight - 2, py)));
    while (el && el !== document.body && el !== document.documentElement) {
      var style = getComputedStyle(el);
      if (/(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 4) {
        var before = el.scrollTop;
        el.scrollTop += amount;
        if (el.scrollTop !== before) return;
      }
      el = el.parentElement;
    }
    window.scrollBy(0, amount);
  }

  function fire(el, type) {
    var init = { bubbles: true, cancelable: true, view: window, clientX: px, clientY: py, button: 0 };
    try {
      if (type.indexOf("pointer") === 0 && window.PointerEvent) {
        init.pointerId = 1;
        init.pointerType = "mouse";
        init.isPrimary = true;
        el.dispatchEvent(new PointerEvent(type, init));
      } else {
        el.dispatchEvent(new MouseEvent(type, init));
      }
    } catch (e) {
      /* ignore */
    }
  }

  function clickAtPointer() {
    var el = document.elementFromPoint(px, py);
    if (!el) return;
    // Pressing OK on the video itself enters full-screen mode (starting playback if needed).
    var video = mainVideo();
    if (video) {
      var r = video.getBoundingClientRect();
      var onVideo = px >= r.left && px <= r.right && py >= r.top && py <= r.bottom && r.width > 200;
      if (onVideo && !video.paused) {
        setFull(true);
        return;
      }
    }
    var editable = el.closest && el.closest("input,textarea,select,[contenteditable=true]");
    fire(el, "pointerdown");
    fire(el, "mousedown");
    if (editable) editable.focus();
    fire(el, "pointerup");
    fire(el, "mouseup");
    el.click();
  }

  function onKeyDown(event) {
    var code = event.keyCode;
    var handled = true;

    if (isFull()) {
      switch (code) {
        case KEY.ENTER: togglePlay(); break;
        case KEY.LEFT: seek(-10); break;
        case KEY.RIGHT: seek(10); break;
        case KEY.UP: case KEY.DOWN: showOsd(); break;
        case KEY.BACK: case KEY.STOP: setFull(false); break;
        case KEY.PLAY: case KEY.PAUSE: case KEY.PLAY_PAUSE: togglePlay(); break;
        case KEY.REWIND: seek(-30); break;
        case KEY.FAST_FORWARD: seek(30); break;
        default: handled = false;
      }
    } else {
      // While typing in a text field, leave the keys to the on-screen keyboard.
      var active = document.activeElement;
      var typing = active && /^(INPUT|TEXTAREA)$/.test(active.tagName);
      switch (code) {
        case KEY.LEFT: if (typing) handled = false; else movePointer(-1, 0); break;
        case KEY.RIGHT: if (typing) handled = false; else movePointer(1, 0); break;
        case KEY.UP: movePointer(0, -1); if (typing) active.blur(); break;
        case KEY.DOWN: movePointer(0, 1); if (typing) active.blur(); break;
        case KEY.ENTER: if (typing) handled = false; else clickAtPointer(); break;
        case KEY.BACK:
          if (typing) active.blur();
          else if (history.length > 1) history.back();
          else handled = false; // let the TV close the app
          break;
        case KEY.PLAY: case KEY.PAUSE: case KEY.PLAY_PAUSE: togglePlay(); break;
        case KEY.STOP: { var v = mainVideo(); if (v) v.pause(); break; }
        case KEY.REWIND: seek(-30); break;
        case KEY.FAST_FORWARD: seek(30); break;
        default: handled = false;
      }
    }

    if (handled) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }

  function buildUi() {
    if (!isTop || !document.body || document.getElementById("a13-pointer")) return;
    pointer = document.createElement("div");
    pointer.id = "a13-pointer";
    osd = document.createElement("div");
    osd.id = "a13-osd";
    osd.innerHTML =
      '<div class="row"><span class="state"></span><span class="time"></span></div><div class="bar"><i></i></div>';
    document.body.appendChild(pointer);
    document.body.appendChild(osd);
    px = Math.round(window.innerWidth / 2);
    py = Math.round(window.innerHeight / 2);
    placePointer();
  }

  // ---------------------------------------------------------------------------------------
  // Start-up
  // ---------------------------------------------------------------------------------------

  if (isTop) {
    window.addEventListener("keydown", onKeyDown, true);
    // Leaving a video page (the site navigates without reloading) must leave full-screen mode.
    window.addEventListener("popstate", function () { setFull(false); });
    // Going full screen automatically when playback starts keeps the remote flow short.
    document.addEventListener(
      "playing",
      function (event) {
        var t = event.target;
        if (t && t.tagName === "VIDEO" && t === mainVideo() && !t.muted && !isFull()) setFull(true);
      },
      true,
    );
    document.addEventListener(
      "ended",
      function (event) {
        if (event.target && event.target.tagName === "VIDEO") setFull(false);
      },
      true,
    );
    document.addEventListener("timeupdate", function () {
      if (isFull() && osd && osd.classList.contains("a13-show")) showOsd();
    }, true);
  }

  function start() {
    addStyle();
    buildUi();
    hideAdBoxes();
    new MutationObserver(function () {
      scheduleSweep();
      // The site replaces <body> content on navigation; keep our pointer attached.
      if (isTop && pointer && !pointer.isConnected) {
        document.body.appendChild(pointer);
        document.body.appendChild(osd);
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  }

  if (document.body) start();
  else document.addEventListener("DOMContentLoaded", start, { once: true });
})();
