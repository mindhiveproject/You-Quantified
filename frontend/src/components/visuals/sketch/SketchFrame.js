import React, { useEffect, useMemo, useRef } from "react";
import buildSketchDocument, { PROTOCOL } from "./buildSketchDocument";

/**
 * Runs a visual's code files in a sandboxed iframe and keeps its parameter
 * values fed. The same handshake as MindHive's P5Frame: the frame has an opaque
 * origin (no `allow-same-origin`), proves itself once with a per-frame nonce,
 * and is handed a private MessagePort that carries everything after that.
 *
 * @param {Array<{id, name, role, language, content}>} files
 * @param {string} runKey - Changes when the files need a new run. Other edits
 *   leave the sketch running.
 * @param {Array<{url: string}>} extensions - Libraries the visual loads.
 * @param {Record<string, any>} params - Current value per parameter name.
 * @param {(log: {message, type, stack?, lineno?, colno?}) => void} onLog
 * @param {(payload: object) => void} onEvent - The sketch called `sendEvent`.
 * @param {(parameters: object) => void} onDeclare - The sketch declared its parameters.
 * @param {(actuator: string, values: number | number[]) => void} onWrite - The
 *   sketch called `yq.write`.
 */
export function SketchFrame({
  files,
  runKey,
  extensions,
  params,
  onLog,
  onEvent,
  onDeclare,
  onWrite,
}) {
  const frameRef = useRef(null);
  const portRef = useRef(null);
  const paramsRef = useRef(params);
  paramsRef.current = params;
  // Read through a ref so inline handlers don't rebuild the connection.
  const handlers = useRef({ onLog, onEvent, onDeclare, onWrite });
  handlers.current = { onLog, onEvent, onDeclare, onWrite };

  // A fresh nonce per document, so a stale frame's messages are ignored.
  const { html, nonce, entryLine } = useMemo(() => {
    const value = crypto.randomUUID();
    const built = buildSketchDocument(files, value, extensions);
    const entry = files.find((file) => file.role === "entry");
    return {
      html: built.html,
      nonce: value,
      entryLine: entry ? built.lineOffsets[entry.id] : null,
    };
  }, [runKey, extensions]);

  useEffect(() => {
    let port = null;

    function onFrameMessage({ data }) {
      if (data?.protocol !== PROTOCOL) return;
      const { onLog, onEvent, onDeclare, onWrite } = handlers.current;
      if (data.type === "write") {
        onWrite(data.actuator, data.values);
      } else if (data.type === "event") {
        onEvent(data.payload ?? { [data.label]: data.value });
      } else if (data.type === "declare") {
        onDeclare(data.parameters);
      } else if (data.type === "log") {
        onLog({ message: data.message, type: data.level === "error" ? "error" : "log" });
      } else if (data.type === "error") {
        onLog({
          message: data.message,
          stack: data.stack,
          type: "error",
          // The document line, mapped back onto the sketch file.
          lineno: data.line && entryLine ? data.line - (entryLine - 1) : 0,
          colno: data.column || 0,
        });
      }
    }

    function onHello(event) {
      if (port || event.source !== frameRef.current?.contentWindow) return;
      const { data } = event;
      if (data?.protocol !== PROTOCOL || data.type !== "hello") return;
      if (data.nonce !== nonce) return;
      const channel = new MessageChannel();
      port = channel.port1;
      port.onmessage = onFrameMessage;
      event.source.postMessage({ protocol: PROTOCOL, type: "connect", nonce }, "*", [
        channel.port2,
      ]);
      port.postMessage({ protocol: PROTOCOL, type: "init", values: paramsRef.current });
      portRef.current = port;
    }

    // The frame says hello to the window it lives in, which is the popup's
    // when the visual is popped out.
    const host = frameRef.current.ownerDocument.defaultView;
    host.addEventListener("message", onHello);
    return () => {
      host.removeEventListener("message", onHello);
      port?.close();
      portRef.current = null;
    };
  }, [nonce, entryLine]);

  useEffect(() => {
    portRef.current?.postMessage({ protocol: PROTOCOL, type: "params", values: params });
  }, [params]);

  return (
    <iframe
      ref={frameRef}
      title="embedded-visualization"
      srcDoc={html}
      // `serial` lets a sketch drive a port itself, through Web Serial.
      allow="autoplay; encrypted-media; serial"
      sandbox="allow-scripts allow-downloads allow-popups allow-forms"
      referrerPolicy="no-referrer"
      className="h-100 w-100"
    />
  );
}
