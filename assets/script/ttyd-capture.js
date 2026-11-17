/* ttyd capture transport -- run ONE command in an open shell pane and
   read its output back (2026-11-10, extracted unchanged from
   fs-explorer.js so the OSINT collector can share it).

   How: a short-lived WebSocket to the pane's ttyd (same tmux session as
   the visible terminal), the command wrapped between random marker
   lines, the screen scraped between them. Details in the comments
   below. The command IS typed into the user's visible terminal (then
   cleared) -- callers must say so in their UI and only ever pass
   commands built from validated / shell-quoted input.

   API (window.TtydCapture):
     runCapture(port, command, opts) -> { promise, cancel }
       opts: timeoutMs, clearFirst, noTidy, shell ("posix"|"powershell"),
             stallMs (silence tolerated after the echo; default per shell)
     captureLarge(port, command, opts) -> Promise<string>
       for outputs bigger than one screen: output -> temp file -> gzip ->
       base64 -> read back in screen-sized pages -> decompressed here.
       POSIX shells with gzip + base64 only.
     deliverOnMarker(port, marker, line, opts) -> { promise, cancel }
       waits for `marker` in NEW output of the pane, then sends `line` +
       Enter ONCE and disconnects (answer to a `read -s` prompt the user
       started -- see the function's comment). Resolves { delivered }.
     requestPaneList() -> Promise<[{ type, slot, title }]>
     portFor(pane), paneLabel(pane), shq(s)
     encodeInput, parseCapture, stripAnsi, CAP_COLS, CAP_ROWS, SHELL_TIMING */

(function () {
  "use strict";

  var SHELL_TYPES = {
    bash: { basePort: 7681, label: "Bash" },
    zsh: { basePort: 7691, label: "Zsh" },
    pwsh: { basePort: 7701, label: "PowerShell" },
  };

  /* Capture terminal size. We read a shell pane by attaching a
     short-lived ttyd WebSocket to the SAME tmux session the browser
     terminal shows, then screen-scraping the result between our own
     markers. tmux renders one screen shared by all clients, so:
       - width must beat the browser client so our lines don't wrap
         (tmux soft-wraps at pane width and we can't tell a soft wrap
         from a real newline);
       - a TAB delimiter is out -- tmux expands tabs to spaces;
       - output must fit WITHOUT scrolling, otherwise the 2-line prompt
         redraws mid-stream and corrupts records.
     Hence: wide-ish, tall-ish, a printable multi-char field delimiter,
     a `clear` before long commands, and a hard entry cap. The visible
     pane briefly resizes to this while we're attached (tmux
     window-size "largest", see scripts/ttyd-shells.sh) -- accepted for
     P1, documented in spec/fs-explorer/03-architecture.md §3. */
  var CAP_COLS = 220;
  var CAP_ROWS = 100;

  // Per-shell-family capture timing. PowerShell + PSReadLine redraws the
  // input line character by character (syntax highlighting), so a long
  // command's echo streams slowly -- it needs a longer settle before we
  // send and a longer stall window before we give up.
  var SHELL_TIMING = {
    posix: { settleMs: 300, openFallbackMs: 800, stallMs: 2000, clearWaitMs: 400 },
    powershell: { settleMs: 550, openFallbackMs: 1800, stallMs: 3500, clearWaitMs: 900 },
  };

  function stripAnsi(s) {
    return s
      .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, "") // OSC (title, ...)
      .replace(/\x1b\([AB0]/g, "") // charset select (\x1b(B etc.)
      .replace(/\x1b[@-Z\\-_]/g, "") // other 2-char escapes
      .replace(/\x1b\[[0-9;?]*[ -\/]*[@-~]/g, "") // CSI
      .replace(/[\x01-\x08\x0b\x0c\x0e-\x1f]/g, ""); // C0 except \t \n \0
  }

  // ------------------------------------------------------------------
  // Transport: run a command in a pane and capture its output
  // ------------------------------------------------------------------
  function encodeInput(text) {
    var body = new TextEncoder().encode(text);
    var frame = new Uint8Array(body.length + 1);
    frame[0] = 48; // ttyd INPUT ('0')
    frame.set(body, 1);
    return frame;
  }

  // Pull the block between our begin/end marker lines out of the
  // captured screen text. Each marker sits alone on its line; the
  // echoed command mentions them only mid-line, so an exact match on
  // the trimmed line can't hit the echo. Lines that don't parse (the
  // prompt, the echoed command) are simply left in `output` for the
  // caller's own record filter to skip.
  // Matching B/E as a SUFFIX rather than the whole trimmed line, on
  // both ends, is deliberate: the typed command itself (the `printf
  // 'B\n'; { cmd; } ...` wrapper) is long enough to wrap onto a second
  // screen row when it's echoed back, and the cursor-repositioning
  // escape sequence tmux emits at that wrap point leaves no literal
  // newline once stripAnsi runs -- so the tail of that echoed line can
  // end up glued directly onto the real "B" marker's own output line
  // with nothing separating them. An exact-equality match on B then
  // never fires: bi stays unset for the rest of the scan, every real
  // line (including the one carrying the end marker) gets silently
  // skipped by the `bi < 0` branch, and the capture is reported as a
  // clean rc-0 success with empty output -- indistinguishable from a
  // target that's genuinely empty (see renderListing). The same fusion
  // can happen at the tail end too, if the command's last real output
  // line doesn't itself end in a newline before our end-marker printf
  // runs. Anchoring each marker to the END of its line instead (they're
  // random 12-char IDs, so a false suffix match is not a real risk)
  // means any such glued prefix is simply harmless leading garbage on
  // that one line, correctly excluded from / folded into the output.
  function parseCapture(raw, B, E) {
    var clean = stripAnsi(raw).replace(/\r/g, "");
    var lines = clean.split("\n");
    var bi = -1;
    // Not anchored at the end of the line (2026-11-10): the next prompt
    // can be glued right AFTER the end marker once stripAnsi has eaten
    // the cursor move between them ("FSXE…:0┌──(kali㉿kali)-[…]") --
    // seen on ~1 capture in 7 of a full 60-line page. The echoed command
    // only ever holds "E:%d", never "E:<digits>", so it still can't match.
    var endRe = new RegExp(E + ":(-?\\d+)");
    for (var i = 0; i < lines.length; i++) {
      var t = lines[i].trim();
      if (bi < 0) {
        if (t.length >= B.length && t.slice(t.length - B.length) === B) bi = i;
        continue;
      }
      var m = t.match(endRe);
      if (m) {
        var outLines = lines.slice(bi + 1, i);
        var prefix = t.slice(0, m.index);
        if (prefix) outLines.push(prefix);
        return {
          complete: true,
          rc: parseInt(m[1], 10),
          output: outLines.join("\n"),
        };
      }
    }
    return { complete: false, rc: null, output: bi >= 0 ? lines.slice(bi + 1).join("\n") : "" };
  }

  // Re-read config/shell-session.js (cache-busted, works under file://
  // too) so window.shellSession carries the token currently on disk. Same
  // idea as shells-host.js's refreshShellSession(). Always calls back.
  var _sessionSrc = null;
  function refreshSession(cb) {
    if (_sessionSrc === null) {
      var cur = [].slice.call(document.scripts).find(function (sc) { return /config\/shell-session\.js(\?|$)/.test(sc.src); });
      _sessionSrc = cur ? cur.src.replace(/\?.*$/, "") : "";
    }
    if (!_sessionSrc) { cb(); return; }
    var sc = document.createElement("script");
    sc.src = _sessionSrc + "?_=" + Date.now();
    sc.onload = sc.onerror = function () {
      sc.remove();
      try { cb(); } catch (e) {}
    };
    document.head.appendChild(sc);
  }

  /* One command, one short-lived WebSocket to the pane's ttyd.
     Sequence: wait for the prompt to go quiet -> (optionally) send
     `clear` and wait -> send `\x15` + `printf MARKER; { cmd; } 2>&1;
     printf MARKER:rc` + `\r` -> accumulate PTY output until the end
     marker (or timeout) -> hand the block between markers to the
     caller. See CAP_COLS / CAP_ROWS for why the terminal is sized the
     way it is. Returns { promise, cancel }. */
  function runCapture(port, command, opts) {
    opts = opts || {};
    var timeoutMs = opts.timeoutMs || 15000;
    var clearFirst = !!opts.clearFirst;
    // Every green (automatic) command is typed into the SAME tmux
    // session as the visible pane -- see the file header -- so its
    // marker-wrapped `printf`/echo and raw output linger there once
    // we're done with it, cluttering a terminal the user (or whoever
    // is watching a reverse shell) may also be reading. We've already
    // buffered everything we need into `raw` by the time a capture
    // finishes, so a `clear` sent right after can't lose data -- it
    // only tidies the shared screen. Opt out with noTidy for a tight
    // polling loop (pollPreset) where clearing every ~1.5s would just
    // make the pane flicker.
    var tidyAfter = !opts.noTidy;
    var shell = opts.shell === "powershell" ? "powershell" : "posix";
    var T = SHELL_TIMING[shell];
    // Silence allowed after the echo before giving up. Default = the shell
    // family's stallMs (FS Explorer); a slow network command (OSINT curl)
    // passes its own.
    var stallMs = opts.stallMs || T.stallMs;
    var ID = (Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2))
      .slice(0, 12)
      .toUpperCase();
    var B = "FSXB" + ID;
    var E = "FSXE" + ID;
    var clearCmd = shell === "powershell" ? "Clear-Host" : "clear";
    var wrapped =
      shell === "powershell"
        ? "Write-Output '" + B + "'; try { " + command + " } catch { Write-Output $_.Exception.Message }; " +
          "Write-Output ('" + E + ":' + $(if($?){'0'}else{'1'}))"
        : "printf '" + B + "\\n'; { " + command + " ; } 2>&1; printf '" + E + ":%d\\n' \"$?\"";

    var ws = null;
    var raw = "";
    var dec = new TextDecoder();
    var finished = false;
    var phase = "settling"; // settling -> cleared -> sent
    var hardTimer = null;
    var settleTimer = null;
    var quietTimer = null;
    var cancelFn = function () {};

    var promise = new Promise(function (resolve, reject) {
      function finish(result, err) {
        if (finished) return;
        finished = true;
        clearTimeout(hardTimer);
        clearTimeout(settleTimer);
        clearTimeout(quietTimer);
        function closeAndSettle() {
          try {
            if (ws) ws.close();
          } catch (e) {}
          if (err) reject(err);
          else resolve(result);
        }
        // Only worth tidying up a pane we actually typed into and got a
        // real response from -- not one that errored out or never made
        // it past settling (nothing of ours is on screen there anyway).
        if (!err && tidyAfter && phase === "sent" && ws && ws.readyState === 1 /* OPEN */) {
          try {
            ws.send(encodeInput("\x15" + clearCmd + "\r"));
            setTimeout(closeAndSettle, 150);
            return;
          } catch (e) {}
        }
        closeAndSettle();
      }
      cancelFn = function () {
        finish(null, new Error("annulé"));
      };

      hardTimer = setTimeout(function () {
        var p = parseCapture(raw, B, E);
        p.timedOut = true;
        finish(p);
      }, timeoutMs);

      // A page loaded before a ttyd restart (scripts/ttyd-shells.sh mints a
      // new session token on every start) still holds the OLD token: the
      // proxy refuses the upgrade and the socket errors before "open".
      // index.html re-reads config/shell-session.js on its own, this frame
      // (dashboard.html) didn't -- so on that first failure we re-read it
      // once and reconnect (2026-11-10, "WebSocket indisponible sur :7691"
      // after a token rotation).
      var opened = false;
      var retried = false;

      function connect() {
        if (finished) return;
        var sock;
        try {
          sock = new WebSocket(
            (window.shellSession && window.shellSession.wsUrl(port)) ||
            ("ws://127.0.0.1:" + port + "/ws"), ["tty"]);
        } catch (e) {
          finish(null, e);
          return;
        }
        ws = sock;
        sock.binaryType = "arraybuffer";

        sock.addEventListener("open", function () {
          if (sock !== ws) return;
          opened = true;
          sock.send(JSON.stringify({
            AuthToken: (window.shellSession && window.shellSession.wsAuthToken()) || "",
            columns: CAP_COLS, rows: CAP_ROWS
          }));
          // Fallback: tmux normally paints the screen on attach, but if it
          // doesn't we'd never arm the settle timer from a message.
          settleTimer = setTimeout(onSettle, T.openFallbackMs);
        });

        sock.addEventListener("message", function (ev) {
          if (sock !== ws) return;
          var d = new Uint8Array(ev.data);
          if (d.length === 0 || d[0] !== 48) return; // only '0' = PTY output
          var chunk = dec.decode(d.subarray(1), { stream: true });

          if (phase !== "sent") {
            clearTimeout(settleTimer);
            settleTimer = setTimeout(onSettle, T.settleMs);
            return;
          }

          raw += chunk;
          var p = parseCapture(raw, B, E);
          if (p.complete) {
            finish(p);
            return;
          }
          clearTimeout(quietTimer);
          quietTimer = setTimeout(function () {
            finish(parseCapture(raw, B, E));
          }, stallMs);
        });

        sock.addEventListener("error", function () {
          if (sock !== ws || finished) return;
          if (!opened && !retried) {
            retried = true;
            refreshSession(connect);
            return;
          }
          finish(null, new Error("WebSocket indisponible sur :" + port +
            " (shell fermé, ttyd arrêté, ou session expirée : rechargez la page)"));
        });
        sock.addEventListener("close", function () {
          if (sock !== ws || finished) return;
          if (!opened && retried && ws === sock) return; // the error handler drives the retry
          finish(parseCapture(raw, B, E));
        });
      }

      function sendReal() {
        phase = "sent";
        raw = ""; // drop the pre-command screen (prompt, stale output)
        try {
          ws.send(encodeInput("\x15" + wrapped + "\r"));
        } catch (e) {
          finish(null, e);
        }
      }

      // Called once output has been quiet for a beat (or, via the open
      // handler's fallback, if nothing was ever sent to us): clear first
      // if asked, otherwise fire the real command.
      function onSettle() {
        if (finished) return;
        if (phase === "settling" && clearFirst) {
          phase = "cleared";
          try {
            ws.send(encodeInput("\x15" + clearCmd + "\r"));
          } catch (e) {
            finish(null, e);
            return;
          }
          settleTimer = setTimeout(onSettle, T.clearWaitMs);
        } else if (phase !== "sent") {
          sendReal();
        }
      }

      connect();
    });

    return {
      promise: promise,
      cancel: function () {
        cancelFn();
      },
    };
  }


  /* Deliver ONE line to a masked prompt, only after a signal (2026-11-13,
     NeonRelay plugin, spec/plugins/NEONRELAY.md § 5).

     Use case: the user typed AND ran (their own Enter -- nothing is ever
     run for them) a launcher that turned echo off (`stty -echo`), printed
     `marker` on its own, and now waits in `read -r -s`. We answer that
     prompt, so secrets never sit on a command line (shell history,
     scrollback), whatever HISTCONTROL / HIST_IGNORE_SPACE say.

     Safety rules -- why a wrong terminal state can't receive the line:
       - `marker` must be a value the caller NEVER typed into the pane
         (e.g. SHA-256 of a nonce whose clear value is on the command
         line): the echo of the command can't contain it.
       - Only output arriving AFTER our attach has settled counts: tmux
         repaints the current screen on attach, and an old marker still
         visible there (a previous launch) is ignored.
       - The marker must be the LAST thing on screen and stay so for
         quietMs (the launcher is then sitting in its `read`): any output
         after it -> not sent.
       - Sent at most once (flag set BEFORE sending; found the hard way on
         2026-11-13: without it every later output chunk still held the
         marker and re-sent the line into the shell prompt). No marker
         before timeoutMs -> nothing is sent at all ({ delivered: false }).
       - `line` must be printable (no control characters: no Enter of its
         own, no ^C/^U/^D, no escape sequences); the caller encodes values
         (base64) so the shell never interprets anything.
     Small attach size: tmux window-size "largest" keeps the visible pane
     as it is (unlike runCapture's wide capture terminal). */
  function deliverOnMarker(port, marker, line, opts) {
    opts = opts || {};
    var timeoutMs = opts.timeoutMs || 120000;
    var settleMs = opts.settleMs || 400;
    var quietMs = opts.quietMs || 250;
    var sent = false;
    var quietTimer = null;
    var ws = null;
    var finished = false;
    var watching = false;
    var tail = "";
    var dec = new TextDecoder();
    var timers = [];
    var cancelFn = function () {};
    var promise = new Promise(function (resolve, reject) {
      if (typeof marker !== "string" || !/^[\x21-\x7e]{16,200}$/.test(marker)) {
        reject(new Error("marker invalide"));
        return;
      }
      if (typeof line !== "string" || !line.length || line.length > 3500 || /[\x00-\x1f\x7f]/.test(line)) {
        reject(new Error("ligne invalide (caractères de contrôle interdits)"));
        return;
      }
      function finish(delivered, err) {
        if (finished) return;
        finished = true;
        timers.forEach(clearTimeout);
        try { if (ws) ws.close(); } catch (e) {}
        if (err) reject(err);
        else resolve({ delivered: delivered });
      }
      cancelFn = function () { finish(false); };
      timers.push(setTimeout(function () { finish(false); }, timeoutMs));
      var settleTimer = null;
      function armSettle() {
        clearTimeout(settleTimer);
        settleTimer = setTimeout(function () { watching = true; tail = ""; }, settleMs);
        timers.push(settleTimer);
      }
      var opened = false;
      var retried = false;
      function connect() {
        if (finished) return;
        var sock;
        try {
          sock = new WebSocket(
            (window.shellSession && window.shellSession.wsUrl(port)) ||
            ("ws://127.0.0.1:" + port + "/ws"), ["tty"]);
        } catch (e) {
          finish(false, e);
          return;
        }
        ws = sock;
        sock.binaryType = "arraybuffer";
        sock.addEventListener("open", function () {
          if (sock !== ws) return;
          opened = true;
          sock.send(JSON.stringify({
            AuthToken: (window.shellSession && window.shellSession.wsAuthToken()) || "",
            columns: 100, rows: 30
          }));
          armSettle(); // repaint of the current screen = not watched
        });
        sock.addEventListener("message", function (ev) {
          if (sock !== ws || finished || sent) return;
          var d = new Uint8Array(ev.data);
          if (d.length === 0 || d[0] !== 48) return; // '0' = PTY output
          var chunk = dec.decode(d.subarray(1), { stream: true });
          if (!watching) { armSettle(); return; }
          tail = (tail + stripAnsi(chunk).replace(/[\r\n]/g, "")).slice(-1000);
          clearTimeout(quietTimer);
          // Marker at the very end (only spaces after it) -> wait quietMs
          // of silence; any new output re-runs this check (and cancels).
          if (tail.replace(/\s+$/, "").slice(-marker.length) === marker) {
            quietTimer = setTimeout(function () {
              if (finished || sent || sock !== ws) return;
              sent = true;
              try {
                sock.send(encodeInput(line + "\r"));
              } catch (e) {
                finish(false, e);
                return;
              }
              setTimeout(function () { finish(true); }, 100);
            }, quietMs);
            timers.push(quietTimer);
          }
        });
        sock.addEventListener("error", function () {
          if (sock !== ws || finished) return;
          if (!opened && !retried) {
            retried = true;
            refreshSession(connect);
            return;
          }
          finish(false, new Error("WebSocket indisponible sur :" + port));
        });
        sock.addEventListener("close", function () {
          if (sock !== ws || finished) return;
          if (!opened && retried) return;
          finish(false);
        });
      }
      connect();
    });
    return { promise: promise, cancel: function () { cancelFn(); } };
  }

  // ------------------------------------------------------------------
  // Pane helpers
  // ------------------------------------------------------------------
  function portFor(pane) {
    var spec = pane && SHELL_TYPES[pane.type];
    return spec ? spec.basePort + pane.slot - 1 : null;
  }

  function paneLabel(pane) {
    var spec = SHELL_TYPES[pane.type];
    var base = (spec ? spec.label : pane.type) + " " + pane.slot;
    return pane.title && pane.title !== base ? pane.title + " (" + base + ")" : base;
  }

  // POSIX single-quote: wrap in '...', escaping embedded quotes.
  function shq(s) {
    return "'" + String(s).replace(/'/g, "'\\''") + "'";
  }

  // Same request/response as FS Explorer (shells-host.js answers
  // "fs-shell-list-request" with the panes THIS tab owns).
  function requestPaneList() {
    return new Promise(function (resolve) {
      var reqId = "ttc-" + Date.now() + "-" + Math.random().toString(36).slice(2);
      var timer = setTimeout(function () {
        window.removeEventListener("message", onMsg);
        resolve([]);
      }, 900);
      function onMsg(e) {
        if (!e.data || e.data.type !== "fs-shell-list-response" || e.data.requestId !== reqId) return;
        clearTimeout(timer);
        window.removeEventListener("message", onMsg);
        resolve(Array.isArray(e.data.shells) ? e.data.shells : []);
      }
      window.addEventListener("message", onMsg);
      try {
        window.top.postMessage({ type: "fs-shell-list-request", requestId: reqId }, "*");
      } catch (err) {
        clearTimeout(timer);
        window.removeEventListener("message", onMsg);
        resolve([]);
      }
    });
  }

  // ------------------------------------------------------------------
  // Large output: file -> gzip -> base64 pages -> here
  // ------------------------------------------------------------------
  var B64_WIDTH = 200;        // < CAP_COLS: a page line never wraps
  // Lines per page. The 99-row capture screen also holds the echoed
  // command (it can wrap), both marker lines and a 2-line prompt: at 90
  // the screen scrolled and the page came back short (measured
  // 2026-11-10: 59/90). 60 leaves a wide margin.
  var B64_PAGE = 60;
  var B64_MAX_LINES = 3000;   // ~450 KB gzipped (50 pages) -- beyond that, refuse

  function b64ToBytes(s) {
    var bin = atob(s);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function gunzipToText(bytes) {
    if (typeof DecompressionStream !== "function") {
      return Promise.reject(new Error("DecompressionStream indisponible (navigateur trop ancien)"));
    }
    var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    return new Response(stream).text();
  }

  function captureLarge(port, command, opts) {
    opts = opts || {};
    var id = (Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)).replace(/[^a-z0-9]/g, "").slice(0, 12);
    // id is [a-z0-9] only, so these double-quoted paths need no escaping.
    var F = "\"${TMPDIR:-/tmp}/nf-cap-" + id + "\"";
    var FB = "\"${TMPDIR:-/tmp}/nf-cap-" + id + ".b64\"";
    var cleanup = function () {
      return runCapture(port, "rm -f " + F + " " + FB, { noTidy: false }).promise.catch(function () {});
    };
    // The counts come back behind a tag: a bare `wc` number can end up
    // glued to tmux's status-bar clock ("…10-Nov-26" + "54") once a long
    // silent command leaves the screen half blank -- measured 2026-11-10,
    // read as 26 instead of 54. Byte count = integrity check below.
    var first = "( " + command + " ) > " + F + " 2>/dev/null; gzip -c " + F + " | base64 -w " + B64_WIDTH +
      " > " + FB + "; printf 'NFLINES:%s:%s\\n' \"$(wc -l < " + FB + ")\" \"$(wc -c < " + F + ")\"";
    return runCapture(port, first, {
      clearFirst: true,
      timeoutMs: opts.timeoutMs || 120000,
      stallMs: opts.timeoutMs || 120000,
    }).promise.then(function (res) {
      if (!res.complete) throw new Error("commande inachevée (délai dépassé ?)");
      var m = res.output.match(/NFLINES:\s*(\d+):\s*(\d+)/);
      var n = m ? parseInt(m[1], 10) : NaN;
      var bytes = m ? parseInt(m[2], 10) : NaN;
      if (!(n >= 0) || !(bytes >= 0)) throw new Error("réponse illisible du shell");
      if (n > B64_MAX_LINES) throw new Error("résultat trop volumineux (" + n + " lignes base64) -- réduisez la limite");
      var lines = [];
      var from = 1;
      function nextPage() {
        if (from > n) return Promise.resolve();
        var to = Math.min(n, from + B64_PAGE - 1);
        var want = to - from + 1;
        return runCapture(port, "sed -n '" + from + "," + to + "p' " + FB, { clearFirst: true, noTidy: to < n })
          .promise.then(function (r) {
            var got = r.output.split("\n").map(function (l) { return l.trim(); })
              .filter(function (l) { return /^[A-Za-z0-9+/=]+$/.test(l); });
            if (!r.complete) throw new Error("page " + from + "-" + to + " inachevée");
            if (got.length !== want) throw new Error("page " + from + "-" + to + " incomplète (" + got.length + "/" + want + ")");
            lines = lines.concat(got);
            from = to + 1;
            if (opts.onProgress) opts.onProgress(Math.min(1, (to) / n));
            return nextPage();
          });
      }
      return nextPage().then(function () {
        return lines.length ? gunzipToText(b64ToBytes(lines.join(""))) : "";
      }).then(function (text) {
        var got = new TextEncoder().encode(text).length;
        if (got !== bytes) throw new Error("résultat altéré à la lecture (" + got + "/" + bytes + " octets)");
        return text;
      });
    }).then(function (text) {
      return cleanup().then(function () { return text; });
    }, function (err) {
      return cleanup().then(function () { throw err; });
    });
  }

  window.TtydCapture = {
    runCapture: runCapture,
    captureLarge: captureLarge,
    requestPaneList: requestPaneList,
    deliverOnMarker: deliverOnMarker,
    refreshSession: refreshSession,
    portFor: portFor,
    paneLabel: paneLabel,
    shq: shq,
    encodeInput: encodeInput,
    parseCapture: parseCapture,
    stripAnsi: stripAnsi,
    CAP_COLS: CAP_COLS,
    CAP_ROWS: CAP_ROWS,
    SHELL_TIMING: SHELL_TIMING,
    SHELL_TYPES: SHELL_TYPES,
  };
})();
