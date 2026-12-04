// Assembles the HTML document that runs a visual's sketch inside its iframe.
//
// Copied from MindHive (frontend/components/Visuals/Runtime/buildSketchDocument.js),
// which runs the same code files. Keep the two in step. YQ's differences:
//   - p5 1.x, which YQ sketches are written for (MindHive runs 2.x)
//   - the visual's `extensions` load as scripts before the sketch
//   - `sendEvent` also takes YQ's old single-object form, `sendEvent({ data })`

const P5_URL = "https://cdn.jsdelivr.net/npm/p5@1.11.3/lib/p5.min.js";

/** Tag on every message between the app and the frame. */
export const PROTOCOL = "yq-visual/1";

/**
 * Runs before any user code. Sets up `yq` (the live `params`, `sources`,
 * `declareParameters`, `sendEvent` and `write`), the `data` alias YQ sketches
 * read, the log and error relay, and the channel back to the app.
 *
 * The frame is sandboxed without `allow-same-origin`, so its origin is opaque
 * and it can't reach the page around it. It says `hello` with its nonce once,
 * the app answers with a private MessagePort, and everything after that
 * travels on the port.
 */
function preamble(nonce) {
  return `
(function () {
  var NONCE = ${JSON.stringify(nonce)};
  var PROTOCOL = ${JSON.stringify(PROTOCOL)};
  var port = null;
  // Declarations and logs happen while the scripts run, before the app has had
  // a chance to answer — they wait here until the port exists.
  var outbox = [];

  function post(message) {
    var envelope = Object.assign({ protocol: PROTOCOL }, message);
    if (!port) {
      if (outbox.length < 200) outbox.push(envelope);
      return;
    }
    try {
      port.postMessage(envelope);
    } catch (e) {}
  }
  window.__post = post;

  // Live parameter values, updated in place. YQ sketches read them as data.
  window.params = {};
  window.data = window.params;
  window.sources = [];

  window.declareParameters = function (declaration) {
    var decl = declaration || {};
    Object.keys(decl).forEach(function (key) {
      if (!(key in window.params)) window.params[key] = decl[key] && decl[key].default;
    });
    post({ type: "declare", parameters: decl });
  };

  // sendEvent(label, value), or YQ's sendEvent({ data: '{"key": 1}' }).
  window.sendEvent = function (label, value) {
    if (label && typeof label === "object") {
      post({ type: "event", payload: label, time: Date.now() });
      return;
    }
    post({ type: "event", label: String(label), value: value, time: Date.now() });
  };

  window.yq = {
    params: window.params,
    declareParameters: window.declareParameters,
    sendEvent: window.sendEvent,
    // Sends a number, or an array of them, to an actuator on a connected board.
    write: function (actuator, values) {
      post({ type: "write", actuator: String(actuator), values: values });
    },
  };
  Object.defineProperty(window.yq, "sources", {
    enumerable: true,
    get: function () { return window.sources; },
  });

  function apply(values) {
    Object.assign(window.params, values);
    // A sketch that called noLoop() itself only draws when asked.
    try {
      if (typeof isLooping === "function" && !isLooping()) redraw();
    } catch (e) {}
  }

  function onPortMessage(event) {
    var data = event.data;
    if (!data || data.protocol !== PROTOCOL) return;
    if (data.type === "init" || data.type === "params") apply(data.values || {});
  }

  window.addEventListener("message", function (event) {
    var data = event.data;
    if (port || event.source !== parent) return;
    if (!data || data.protocol !== PROTOCOL || data.type !== "connect") return;
    if (data.nonce !== NONCE || !event.ports || !event.ports[0]) return;
    port = event.ports[0];
    port.onmessage = onPortMessage;
    clearInterval(helloTimer);
    outbox.splice(0).forEach(function (message) {
      try { port.postMessage(message); } catch (e) {}
    });
  });

  // Repeated until answered: the app's listener may not be attached yet.
  function sayHello() {
    try {
      parent.postMessage({ protocol: PROTOCOL, type: "hello", nonce: NONCE }, "*");
    } catch (e) {}
  }
  var helloTimer = setInterval(sayHello, 200);
  sayHello();

  ["log", "warn", "error", "info"].forEach(function (level) {
    var original = console[level];
    console[level] = function () {
      var args = Array.prototype.slice.call(arguments);
      post({
        type: "log",
        level: level,
        message: args
          .map(function (a) {
            if (typeof a === "string") return a;
            try { return JSON.stringify(a); } catch (e) { return String(a); }
          })
          .join(" "),
      });
      return original.apply(console, arguments);
    };
  });

  window.addEventListener("error", function (event) {
    post({
      type: "error",
      message: (event.error && event.error.message) || event.message || "Unknown error",
      stack: (event.error && event.error.stack) || "",
      line: event.lineno || 0,
      column: event.colno || 0,
    });
  });
})();
`;
}

/** Reports a throw in setup or draw instead of leaving a silent dead canvas. */
const POSTAMBLE = `
(function () {
  function guard(name) {
    var original = window[name];
    if (typeof original !== "function") return;
    window[name] = function () {
      try {
        return original.apply(this, arguments);
      } catch (error) {
        window.__post({
          type: "error",
          message: name + ": " + ((error && error.message) || String(error)),
          stack: (error && error.stack) || "",
        });
        if (typeof noLoop === "function") noLoop();
      }
    };
  }
  guard("setup");
  guard("draw");
})();
`;

function head(extensions) {
  const scripts = (extensions || [])
    .map(({ url }) => `<script src="${url}" crossorigin="anonymous"></script>`)
    .join("\n");
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<script src="${P5_URL}" crossorigin="anonymous"></script>
${scripts}
<style>
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; }
  canvas { display: block; }
</style>
</head>
<body>`;
}

const lineCount = (text) => text.split("\n").length;

/**
 * Builds the sketch document: the declaration, then modules, then the entry,
 * each in its own script. Also returns the document line each file's content
 * starts on, to map an error back to the file.
 *
 * @param {Array<{id, name, role, language, content}>} files
 * @param {string} nonce - Shared secret for this frame instance.
 * @param {Array<{url: string}>} [extensions] - Libraries the visual loads.
 * @returns {{ html: string, lineOffsets: Record<string, number> }}
 */
export default function buildSketchDocument(files, nonce, extensions) {
  const ordered = [
    ...files.filter((f) => f.role === "parameters"),
    ...files.filter((f) => f.role === "module"),
    ...files.filter((f) => f.role === "entry"),
  ];

  const parts = [];
  const lineOffsets = {};
  let line = 1;
  const append = (part) => {
    parts.push(part);
    line += lineCount(part);
  };

  append(head(extensions));
  append(`<script>${preamble(nonce)}</script>`);

  for (const file of ordered) {
    // JavaScript runs; anything else (a shader, a stylesheet) is exposed as a
    // string constant named after the file.
    const body =
      file.language === "javascript"
        ? `<script>\n${file.content || ""}\n</script>`
        : `<script>\nwindow[${JSON.stringify(
            file.name.replace(/\.[^.]+$/, "")
          )}] = ${JSON.stringify(file.content || "")};\n</script>`;
    lineOffsets[file.id] = line + 1;
    append(body);
  }

  append(`<script>${POSTAMBLE}</script>`);
  append("</body>");
  append("</html>");

  return { html: parts.join("\n"), lineOffsets };
}
