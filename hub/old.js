(function () {
  "use strict";

  var keptAs = "hub-old-phone";
  var pollMs = 5000;
  var slowestMs = 30000;
  var mostLostTries = 8;
  var pollWaitMs = 8000;
  var pressWaitMs = 4000;
  var joinWaitMs = 15000;
  var aliveMs = 1000;
  var saidMs = 5000;
  var sureMs = 4000;
  var afterTouchMs = 1000;
  var awaySays = "Can't reach the hub";
  var lostSays = "That might not have got through. Check before you press it again.";
  var lateSays = "That took too long to reach the hub, so it did nothing. Press it again.";
  var goneSays = "The hub isn't letting this phone in. If it was removed there, type new numbers. If not, it tries again for a couple of hours, or reload this page.";
  var againSays = "That one didn't count. Press it again.";
  var notKeptSays = "This browser won't remember the hub, so you'll need new numbers if you close this page.";
  var offSays = "Gadgets are switched off on the hub";

  var token = null;
  var showing = 0;
  var fails = 0;
  var pollTimer = null;
  var asking = null;
  var away = false;
  var drawnAs = "";
  var waitingButtons = null;
  var active = [];
  var queue = [];
  var sending = false;
  var n = 0;
  var saidTimer = null;
  var sureTimer = null;
  var touchedAt = 0;
  var pressedAt = 0;
  var lock = null;
  var locking = false;
  var joining = false;
  var lost = false;
  var lostTries = 0;

  function part(id) {
    return document.getElementById(id);
  }

  function now() {
    return new Date().getTime();
  }

  function random(count) {
    var letters = "abcdefghijklmnopqrstuvwxyz0123456789";
    var bytes = [];
    var text = "";
    var i;
    try {
      bytes = window.crypto.getRandomValues(new Uint8Array(count));
    } catch (error) {
      bytes = [];
    }
    for (i = 0; i < count; i += 1) text += letters.charAt(bytes.length === count ? bytes[i] % 36 : Math.floor(Math.random() * 36));
    return text;
  }

  var boot = random(16);

  function kept() {
    try {
      return window.localStorage.getItem(keptAs);
    } catch (error) {
      return null;
    }
  }

  function keep(value) {
    try {
      if (value === null) window.localStorage.removeItem(keptAs);
      else window.localStorage.setItem(keptAs, value);
      return value === null || window.localStorage.getItem(keptAs) === value;
    } catch (error) {
      return false;
    }
  }

  function show(id, yes) {
    if (yes) part(id).removeAttribute("hidden");
    else part(id).setAttribute("hidden", "");
  }

  function write(id, text) {
    var one = part(id);
    if (one.textContent !== text) one.textContent = text;
  }

  function ask(method, path, key, body, waitMs, done) {
    var request = new XMLHttpRequest();
    var over = false;
    var timer = null;
    function end(status, reply) {
      if (over) return;
      over = true;
      clearTimeout(timer);
      done(status, reply);
    }
    function readyNow() {
      var reply = null;
      if (request.readyState !== 4 || over) return;
      try {
        reply = JSON.parse(request.responseText);
      } catch (error) {
        reply = null;
      }
      end(request.status, reply !== null && typeof reply === "object" ? reply : null);
    }
    request.onreadystatechange = readyNow;
    timer = setTimeout(function () {
      end(0, null);
      request.abort();
    }, waitMs);
    try {
      request.open(method, path, true);
      request.setRequestHeader("Cache-Control", "no-cache");
      if (key !== null) request.setRequestHeader("Authorization", "Bearer " + key);
      if (body !== null) request.setRequestHeader("Content-Type", "application/json");
      request.send(body === null ? null : JSON.stringify(body));
    } catch (error) {
      end(0, null);
    }
    return function () {
      if (over) return;
      over = true;
      clearTimeout(timer);
      request.abort();
    };
  }

  function say(text, wrong) {
    var box = part("said");
    clearTimeout(saidTimer);
    if (typeof text !== "string" || text === "") {
      show("said", false);
      return;
    }
    write("said", text);
    box.className = wrong ? "said wrong" : "said";
    show("said", true);
    saidTimer = setTimeout(function () {
      show("said", false);
    }, saidMs);
  }

  function showJoin(why) {
    show("page", false);
    show("join", true);
    part("code").value = "";
    write("join-said", why);
  }

  function stopAll() {
    showing += 1;
    clearTimeout(pollTimer);
    if (asking !== null) asking();
    asking = null;
    sending = false;
    while (active.length > 0) stopTimers(active.pop());
    queue = [];
    waitingButtons = null;
    say("", false);
    notSure();
  }

  function leave(why) {
    stopAll();
    token = null;
    lost = false;
    keep(null);
    showJoin(why);
  }

  function lose() {
    stopAll();
    lost = true;
    lostTries = 0;
    showJoin(goneSays);
    tryLost();
  }

  function tryLost() {
    clearTimeout(pollTimer);
    if (lostTries >= mostLostTries) return;
    pollTimer = setTimeout(poll, slowestMs * Math.pow(2, lostTries));
    lostTries += 1;
  }

  function start(key) {
    stopAll();
    token = key;
    lost = false;
    fails = 0;
    show("join", false);
    show("page", true);
    write("time", "--:--");
    write("day", "");
    write("title", "Asking the hub");
    write("under", "");
    write("name", "");
    drawButtons([]);
    setAway(true);
    poll();
    stayOn();
  }

  function setAway(value) {
    away = value;
    part("page").className = value ? "page away" : "page";
  }

  function words(value) {
    return typeof value === "string" ? value : "";
  }

  function readButtons(list) {
    var good = [];
    var i;
    if (Object.prototype.toString.call(list) !== "[object Array]") return good;
    for (i = 0; i < list.length && good.length < 6; i += 1) {
      if (list[i] && typeof list[i].id === "string" && typeof list[i].name === "string") good.push({ id: list[i].id, name: list[i].name, hold: words(list[i].hold) });
    }
    return good;
  }

  function drawButtons(list) {
    var box = part("buttons");
    var as = JSON.stringify(list);
    var i;
    if (as === drawnAs) return;
    if (active.length > 0) {
      waitingButtons = list;
      return;
    }
    drawnAs = as;
    waitingButtons = null;
    box.textContent = "";
    box.className = "buttons few" + list.length;
    for (i = 0; i < list.length; i += 1) box.appendChild(madeButton(list[i]));
  }

  function madeButton(one) {
    var slot = document.createElement("div");
    var button = document.createElement("button");
    var hold;
    slot.className = "slot";
    button.className = "press";
    button.setAttribute("type", "button");
    button.setAttribute("data-button", one.id);
    button.appendChild(document.createTextNode(one.name));
    if (one.hold !== "") {
      hold = document.createElement("span");
      hold.className = "hold";
      hold.textContent = /^hold\b/i.test(one.hold) ? one.hold : "Hold: " + one.hold;
      button.appendChild(hold);
    }
    button.addEventListener("touchstart", function (event) {
      event.preventDefault();
      touchedAt = now();
      begin(one.id, button, event.changedTouches[0].identifier);
    }, false);
    button.addEventListener("touchend", touchOver, false);
    button.addEventListener("touchcancel", touchOver, false);
    button.addEventListener("mousedown", function (event) {
      if (now() - touchedAt < afterTouchMs || (event.button !== undefined && event.button !== 0)) return;
      begin(one.id, button, "mouse");
    }, false);
    button.addEventListener("click", function () {
      if (now() - touchedAt < afterTouchMs || now() - pressedAt < afterTouchMs || active.length > 0) return;
      begin(one.id, button, "key");
      finish("key", false);
    }, false);
    button.addEventListener("contextmenu", function (event) {
      event.preventDefault();
    }, false);
    slot.appendChild(button);
    return slot;
  }

  function touchOver(event) {
    var i;
    event.preventDefault();
    touchedAt = now();
    for (i = 0; i < event.changedTouches.length; i += 1) finish(event.changedTouches[i].identifier, event.type === "touchcancel");
  }

  function begin(id, element, finger) {
    var i;
    var press;
    if (token === null) return;
    for (i = 0; i < active.length; i += 1) if (active[i].id === id || active[i].finger === finger) return;
    if (away) {
      say(awaySays, true);
      poll();
      return;
    }
    press = { id: id, element: element, finger: finger, at: now(), down: true, cancelled: false, holdMs: null, heldSent: false, holding: false, aliveWaits: false, holdTimer: null, aliveTimer: null };
    active.push(press);
    element.className = "press down";
    send(press, "down", press.at);
    stayOn();
  }

  function stopTimers(press) {
    press.down = false;
    clearTimeout(press.holdTimer);
    clearInterval(press.aliveTimer);
    press.element.className = "press";
  }

  function finish(finger, cancelled) {
    var i;
    var press = null;
    for (i = 0; i < active.length; i += 1) if (active[i].finger === finger) press = active[i];
    if (press === null) return;
    active.splice(active.indexOf(press), 1);
    pressedAt = now();
    press.cancelled = cancelled;
    stopTimers(press);
    send(press, "up", pressedAt);
    if (waitingButtons !== null) drawButtons(waitingButtons);
  }

  function finishAll() {
    while (active.length > 0) finish(active[0].finger, true);
  }

  function send(press, action, at) {
    queue.push({ press: press, action: action, at: at });
    sendNext();
  }

  function unwanted(next) {
    if (next.action === "held" || next.action === "alive") return !next.press.down;
    return next.action === "up" && next.press.cancelled && next.press.holdMs !== null && !next.press.heldSent;
  }

  function sendNext() {
    var mine = showing;
    var next;
    var body;
    if (sending || token === null) return;
    next = queue.shift();
    while (next !== undefined && unwanted(next)) next = queue.shift();
    if (next === undefined) return;
    sending = true;
    if (next.action === "held") next.press.heldSent = true;
    n += 1;
    body = { boot: boot, n: n, ago: Math.max(0, now() - next.at), button: next.press.id, action: next.action };
    ask("POST", "/api/gadgets/presses", token, body, pressWaitMs, function (status, reply) {
      if (mine !== showing) return;
      sending = false;
      pressAnswered(next, status, reply);
      if (mine === showing) sendNext();
    });
  }

  function pressAnswered(next, status, reply) {
    var press = next.press;
    if (next.action === "alive") press.aliveWaits = false;
    if (isGone(status, reply)) {
      lose();
      return;
    }
    if (status !== 200 || reply === null) {
      say(lostSays, true);
      poll();
      return;
    }
    if (reply.ok === false && reply.why === "repeat") {
      boot = random(16);
      n = 0;
      say(againSays, true);
    } else if (reply.ok === false && reply.why === "late") say(lateSays, true);
    else if (typeof reply.said === "string" && reply.said !== "") say(reply.said, reply.ok === false);
    if (next.action === "down" && typeof reply.hold === "number") {
      press.holdMs = reply.hold;
      press.holdTimer = setTimeout(function () {
        send(press, "held", now());
      }, Math.max(0, press.at + reply.hold - now()));
    }
    if (reply.holding === true && press.down && !press.holding) {
      press.holding = true;
      press.aliveTimer = setInterval(function () {
        if (press.aliveWaits || !press.down) return;
        press.aliveWaits = true;
        send(press, "alive", now());
      }, aliveMs);
    }
    if (next.action === "alive" && reply.holding !== true) {
      press.holding = false;
      clearInterval(press.aliveTimer);
    }
  }

  function isGone(status, reply) {
    return status === 401 && !(reply !== null && reply.door !== undefined);
  }

  function poll() {
    var mine = showing;
    clearTimeout(pollTimer);
    if (token === null || asking !== null) return;
    asking = ask("GET", "/api/gadgets/page", token, null, pollWaitMs, function (status, reply) {
      if (mine !== showing) return;
      asking = null;
      if (isGone(status, reply)) {
        if (lost) tryLost();
        else lose();
        return;
      }
      if (status === 200 && reply !== null && typeof reply.time === "string") {
        fails = 0;
        if (lost) {
          lost = false;
          show("join", false);
          show("page", true);
          stayOn();
        }
        draw(reply);
      } else {
        fails += 1;
        drawAway(status);
      }
      if (lost) tryLost();
      else pollTimer = setTimeout(poll, fails === 0 ? pollMs : Math.min(slowestMs, pollMs * Math.pow(2, fails - 1)));
    });
  }

  function draw(reply) {
    var title = words(reply.title);
    var under = words(reply.under);
    if (reply.state === "locked" && title === "") title = "Locked down";
    if (reply.state === "guest" && title === "") title = "Guest mode";
    setAway(false);
    write("time", reply.time);
    write("day", words(reply.day));
    write("title", title);
    write("under", under);
    write("name", words(reply.name));
    drawButtons(readButtons(reply.buttons));
  }

  function drawAway(status) {
    setAway(true);
    write("time", "--:--");
    write("day", "");
    write("title", status === 404 ? offSays : awaySays);
    write("under", "Trying again by itself");
  }

  function stayOn() {
    if (!navigator.wakeLock || lock !== null || locking || document.hidden || token === null) return;
    locking = true;
    try {
      navigator.wakeLock.request("screen").then(function (given) {
        locking = false;
        lock = given;
        given.addEventListener("release", function () {
          lock = null;
        });
      }, function () {
        locking = false;
      });
    } catch (error) {
      locking = false;
    }
  }

  function notSure() {
    clearTimeout(sureTimer);
    sureTimer = null;
    write("forget", "Forget this hub");
  }

  function join(event) {
    var code = part("code").value.replace(/\D/g, "");
    event.preventDefault();
    if (joining) return;
    if (code.length !== 8) {
      write("join-said", "It's 8 numbers.");
      return;
    }
    joining = true;
    part("go").disabled = true;
    write("join-said", "Asking the hub");
    ask("POST", "/api/gadgets/join", null, { code: code }, joinWaitMs, function (status, reply) {
      joining = false;
      part("go").disabled = false;
      if (status === 201 && reply !== null && typeof reply.token === "string" && reply.token !== "") {
        part("code").value = "";
        write("join-said", "");
        start(reply.token);
        if (!keep(reply.token)) say(notKeptSays, true);
        return;
      }
      if (status >= 400 && status < 500 && reply !== null && typeof reply.error === "string") write("join-said", reply.error);
      else write("join-said", awaySays + ". If you try again and those numbers don't work, get new ones.");
    });
  }

  part("join").addEventListener("submit", join, false);
  part("forget").addEventListener("click", function () {
    if (sureTimer === null) {
      write("forget", "Tap again to forget");
      sureTimer = setTimeout(notSure, sureMs);
      return;
    }
    leave("Forgotten here. Remove it on the hub's Gadgets page too.");
  }, false);
  document.addEventListener("mouseup", function () {
    finish("mouse", false);
  }, false);
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      finishAll();
      return;
    }
    poll();
    stayOn();
  }, false);
  window.addEventListener("pagehide", finishAll, false);
  window.addEventListener("online", poll, false);

  token = kept();
  if (token === null || token === "") showJoin("");
  else start(token);
})();
