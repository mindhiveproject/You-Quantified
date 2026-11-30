import Editor from "@monaco-editor/react";
import downloadCode from "../../../../utility/code_download";
import { useTheme } from "../../../../utility/theme";
import { useOutsideAlerter } from "../../../../utility/outsideClickDetection";
import { useState, useRef, useEffect } from "react";
import { ExtensionsModal } from "./extensions_modal";
import { MonacoBinding } from "y-monaco";
import {
  useHocuspocusAwareness,
  useHocuspocusProvider,
  useHocuspocusConnectionStatus,
} from "@hocuspocus/provider-react";

// Code Editor Made Using monaco-editor/react
// It has the advantage of using the same editor as VSCode
// Includes syntax highlighting and intellisense

/*
Maybe move collaborative code here
function useCollabMonaco() {
  
}*/

// Monaco has no GLSL mode.
const MONACO_LANGUAGES = { glsl: "plaintext" };

// "sketch.js" is the name "sketch" and the extension ".js".
const stemOf = (name) => name.slice(0, name.lastIndexOf("."));
const extensionOf = (name) => name.slice(name.lastIndexOf("."));

// `text` is the file's Y.Text, or null when the room refused us and `content`
// is shown read-only instead.
export function CodeEditor({ text, content, language, isEditable }) {
  const monacoLanguage = MONACO_LANGUAGES[language] ?? language;
  const [theme] = useTheme();
  const editorTheme = theme === "dark" ? "vs-dark" : "light";
  const settings = {
    minimap: {
      enabled: false,
    },
  };

  if (!isEditable || !text) {
    settings["readOnly"] = true;
  } else {
    settings["readOnly"] = false;
  }

  const provider = useHocuspocusProvider();
  const users = useHocuspocusAwareness();
  const bindingRef = useRef(null);
  const cleanupRef = useRef(null);

  useEffect(() => {
    return () => cleanupRef.current?.();
  }, []);

  const handleMount = (editor) => {
    

    const styleEl = document.createElement("style");
    document.head.appendChild(styleEl);

    const updateRemoteCursorStyles = () => {
      let rules = "";
      provider.awareness.getStates().forEach((state, clientId) => {
        const color = state?.user?.color;
        if (!color) return;
        rules += `
          .yRemoteSelection-${clientId} {
            background-color: ${color};
            opacity: 0.2;
          }
          .yRemoteSelectionHead-${clientId} {
            position: absolute;
            border-left: ${color} solid 2px;
            border-top: ${color} solid 2px;
            border-bottom: ${color} solid 2px;
            height: 100%;
            box-sizing: border-box;
          }
          .yRemoteSelectionHead-${clientId}::after {
            position: absolute;
            top: -1.6em;
            left: -2px;
            content: "${state?.user?.name}";
            background-color: ${color};
            color: black;
            border-radius: 4px;
            border-radius: 0px;
            font-size: 12px;
            font-style: normal;
            font-weight: 600;
            line-height: normal;
            padding: 0.1rem 0.3rem;
            user-select: none;
            white-space: nowrap;
          }
        `;
      });
      styleEl.textContent = rules;
    };


    provider.awareness.on("update", updateRemoteCursorStyles);
    updateRemoteCursorStyles();

    bindingRef.current = new MonacoBinding(
      text,
      editor.getModel(),
      new Set([editor]),
      provider.awareness,
    );

    cleanupRef.current = () => {
      provider.awareness.off("update", updateRemoteCursorStyles);
      styleEl.remove();
      bindingRef.current?.destroy();
      bindingRef.current = null;
    };
  };

  if (!text) {
    return (
      <Editor theme={editorTheme} defaultLanguage={monacoLanguage} value={content} options={settings} />
    );
  }

  return (
    <Editor
      onMount={handleMount}
      theme={editorTheme}
      defaultLanguage={monacoLanguage}
      options={settings}
    />
  );
}

export default function CodePane({
  visName,
  files,
  fileText,
  setters,
  isEditable,
  extensions,
  errors,
  setErrors,
  setExtensions,
}) {
  // This is the component that contains the code pane
  const [showExtensions, setShowExtensions] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  // The file popup, "add" or "rename", or null when it is closed.
  const [filePopup, setFilePopup] = useState(null);
  const [selectedId, setSelectedId] = useState(null);

  const extensionsRef = useRef(null);
  const errorsRef = useRef(null);
  const filePopupRef = useRef(null);

  useOutsideAlerter(extensionsRef, setShowExtensions);
  useOutsideAlerter(errorsRef, setShowErrors);
  useOutsideAlerter(filePopupRef, () => setFilePopup(null));

  // The parameter declaration is edited from the Parameters tab, not here.
  const tabs = files.filter(({ role }) => role !== "parameters");
  const entryFile = files.find(({ role }) => role === "entry");
  const selected = tabs.find(({ id }) => id === selectedId) ?? entryFile;
  const isEntry = selected?.id === entryFile?.id;

  async function addFile(name) {
    setFilePopup(null);
    const created = await setters.addFile(name);
    setSelectedId(created.id);
  }

  function renameFile(name) {
    setFilePopup(null);
    setters.renameFile(selected.id, name);
  }

  function deleteFile() {
    if (!confirm(`Are you sure you want to delete ${selected.name}?`)) return;
    setSelectedId(null);
    setters.removeFile(selected.id);
  }

  return (
    <div className="h-100 d-flex flex-column">
      <div className="menu-bar-code d-flex justify-content-between align-items-center ps-3">
        <div
          className="d-flex align-items-center gap-3 position-relative"
          style={{ minWidth: 0 }}
        >
          <span className="material-symbols-outlined">folder_code</span>
          <div className="d-flex align-items-center gap-2" style={{ minWidth: 0 }}>
            <div className="code-tabs d-flex align-items-center gap-2" role="tablist">
              {tabs.map((file) => (
                <button
                  key={file.id}
                  role="tab"
                  aria-selected={file.id === selected?.id}
                  className={`code-tab ${file.id === selected?.id ? "active" : ""}`}
                  onClick={() => setSelectedId(file.id)}
                >
                  {file.name}
                </button>
              ))}
            </div>
            {isEditable && (
              <button
                className="code-tab square"
                title="New file"
                aria-label="New file"
                onClick={() => setFilePopup("add")}
              >
                <span className="material-symbols-outlined">add</span>
              </button>
            )}
          </div>
          {filePopup === "add" && (
            <FilePopup
              popupRef={filePopupRef}
              className="left"
              title="New File"
              subtitle="Separate your code into multiple files"
              extension=".js"
              confirmLabel="Add"
              icon="add"
              onConfirm={addFile}
              onCancel={() => setFilePopup(null)}
            />
          )}
        </div>
        <div className="d-flex align-self-center position-relative">
          {isEditable && (
            <>
              {/* A disabled button gets no hover, so its reason sits on the span. */}
              <span
                className="d-flex"
                title={isEntry ? "The main sketch can't be deleted" : "Delete this file"}
              >
                <button
                  className="btn btn-link small-bar-button-dark"
                  aria-label={isEntry ? "The main sketch can't be deleted" : "Delete this file"}
                  disabled={isEntry}
                  onClick={deleteFile}
                >
                  <span className="material-symbols-outlined">delete</span>
                </button>
              </span>
              <div className="position-relative">
                <button
                  className="btn btn-link small-bar-button-dark"
                  title="Rename this file"
                  aria-label="Rename this file"
                  onClick={() => setFilePopup("rename")}
                >
                  <span className="material-symbols-outlined">edit_square</span>
                </button>
                {filePopup === "rename" && (
                  <FilePopup
                    popupRef={filePopupRef}
                    title="Rename File"
                    subtitle={`Choose a new name for ${selected.name}`}
                    initialName={stemOf(selected.name)}
                    extension={extensionOf(selected.name)}
                    confirmLabel="Rename"
                    icon="edit_square"
                    onConfirm={renameFile}
                    onCancel={() => setFilePopup(null)}
                  />
                )}
              </div>
            </>
          )}
          <button
            className="btn btn-link small-bar-button-dark"
            title="Download this file"
            aria-label="Download this file"
            onClick={() => downloadCode(`${visName} ${selected.name}`, selected.content ?? "")}
          >
            <span className="material-symbols-outlined">download</span>
          </button>
          {isEditable && (
            <div className="d-flex align-items-center">
              <div className="tool-divider" />
              <button
                className="btn btn-link small-bar-button-dark"
                onClick={() => setShowExtensions(true)}
              >
                <span className="material-symbols-outlined">deployed_code</span>
              </button>
              <button
                className="btn btn-link small-bar-button-dark position-relative"
                onClick={() => setShowErrors(true)}
              >
                <span
                  className={`material-symbols-outlined ${errors.some((e) => e?.type === "error") ? "text-danger" : ""}`}
                >
                  terminal
                </span>
                {errors.length > 0 && (
                  <span
                    className={`position-absolute top-50 start-0 translate-middle badge rounded-pill ${errors.some((e) => e?.type === "error") ? "bg-danger" : "bg-secondary"}`}
                    style={{ fontSize: "9px" }}
                  >
                    {errors.length == 50 ? "50+" : errors.length}
                  </span>
                )}
              </button>
            </div>
          )}
          {showExtensions && (
            <div ref={extensionsRef} className="extensions-popup">
              <ExtensionsModal
                extensions={extensions}
                setExtensions={setExtensions}
                setShowExtensions={setShowExtensions}
              />
            </div>
          )}
          {showErrors && (
            <div ref={errorsRef} className="extensions-popup">
              <ErrorsModal
                setShowErrors={setShowErrors}
                errors={errors}
                setErrors={setErrors}
              />
            </div>
          )}
        </div>
      </div>
      <div className="h-100">
        {selected && (
          // Keyed so a different file gets a fresh editor and binding.
          <CodeEditor
            key={selected.id}
            text={fileText(selected.id)}
            content={selected.content}
            language={selected.language}
            isEditable={isEditable}
          />
        )}
      </div>
    </div>
  );
}

// Names a file, for adding one or renaming one: the dark popup the other
// header buttons open, under the tabs.
// The extension is fixed after the name, so people only type the name.
function FilePopup({
  popupRef,
  className = "",
  title,
  subtitle,
  initialName = "",
  extension,
  confirmLabel,
  icon,
  onConfirm,
  onCancel,
}) {
  const [name, setName] = useState(initialName);
  const typed = name.trim();

  function submit(event) {
    event.preventDefault();
    onConfirm(typed + extension);
  }

  return (
    <form
      ref={popupRef}
      className={`extensions-popup popup-form ${className}`}
      onSubmit={submit}
      onKeyDown={(event) => event.key === "Escape" && onCancel()}
    >
      <h4 className="mb-1">{title}</h4>
      <p className="mb-4">{subtitle}</p>
      <div className="input-group mb-4">
        <input
          type="text"
          className="form-control"
          placeholder="new_file"
          aria-label="File name"
          autoComplete="off"
          spellCheck={false}
          value={name}
          // The extension is added for them, so a typed one would double up.
          onChange={(event) => setName(event.target.value.replaceAll(".", ""))}
          autoFocus
        />
        <span className="input-group-text">{extension}</span>
      </div>
      <div className="d-flex gap-2">
        <button type="button" className="btn btn-outline-dark btn-48 px-4" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="submit"
          className="btn btn-secondary border-dark btn-48 flex-grow-1 ps-3 pe-4"
          disabled={!typed}
        >
          <span className="material-symbols-outlined">{icon}</span>
          {confirmLabel}
        </button>
      </div>
    </form>
  );
}

function ErrorsModal({ setShowErrors, errors, setErrors }) {
  return (
    <div>
      <div className="d-flex justify-content-between align-items-center mt-n3">
        <h5 className="mb-0">Console</h5>
        <div>
          {errors.length > 0 && (
            <button
              className="btn text-body btn-link p-0 me-2"
              onClick={() => setErrors([])}
              aria-label="Clear errors"
              title="Clear"
            >
              <span className="material-symbols-outlined">delete</span>
            </button>
          )}
          <button
            className="btn text-body btn-link p-0"
            onClick={() => setShowErrors(false)}
            aria-label="Close modal"
          >
            <i className="bi bi-x fs-5"></i>
          </button>
        </div>
      </div>
      <div className="mt-2" style={{ maxHeight: "300px", overflowY: "auto" }}>
        {errors.length === 0 ? (
          <p className="text-body">No logs</p>
        ) : (
          <div className="d-flex flex-column gap-1">
            {errors.toReversed().map((log, index) => (
              <LogItem key={index} log={log} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function LogItem({ log }) {
  const isError = log?.type === "error";

  if (isError) {
    // Detect Safari in the code editor
    const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);

    const errorMessage = log?.message || "Unknown error";
    const errorStack = log?.stack || "";

    const lineno = log?.lineno;
    const colno = log?.colno;
    const lineInfo = lineno
      ? ` (Line ${lineno}${colno ? `:${colno}` : ""})`
      : "";

    const isMaskedError =
      errorMessage === "Script error" ||
      errorMessage === "Script error." ||
      errorMessage === "Unknown error";

    return (
      <div className="text-danger small py-1">
        {isSafari && isMaskedError && (
          <div className="text-warning mb-1 small">
            <strong>Safari:</strong> Error details may be limited. Check browser
            console.
          </div>
        )}
        <div className="d-flex align-items-start">
          <span
            className="material-symbols-outlined me-2"
            style={{ fontSize: "16px" }}
          >
            error
          </span>
          <div className="flex-grow-1">
            <div>
              <strong>{errorMessage}</strong>
              {lineInfo && (
                <span className="text-warning ms-1">{lineInfo}</span>
              )}
            </div>
            {errorStack && (
              <details className="mt-1">
                <summary className="text-body small">Stack trace</summary>
                <pre className="text-body mt-1 mb-0 small">{errorStack}</pre>
              </details>
            )}
          </div>
        </div>
      </div>
    );
  }

  const logMessage = log?.message || String(log);
  return (
    <div className="text-body small py-1 d-flex align-items-start">
      <span
        className="material-symbols-outlined me-2"
        style={{ fontSize: "16px" }}
      >
        terminal
      </span>
      <div className="flex-grow-1">{logMessage}</div>
    </div>
  );
}
