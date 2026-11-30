import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useMutation } from "@apollo/client/react";
import clsx from "clsx";
import {
  deviceRuntime,
  useCameraStream,
  useInputStatus,
  useSourceOutputs,
} from "../../../../devices/runtime";
import { UPDATE_INPUT_BINDINGS } from "../../../../queries/dataSources";
import { needsCamera } from "../../../../devices/receivers";
import { blockInputs, channelKey } from "../../../../devices/outputs";
import { connectionText } from "./connection_text";

// One linked data source: whether it's streaming, a row per device input to
// connect, and the outputs it streams. Connections live in the device runtime,
// so the card can unmount without dropping them. Unlinking is in the link modal.
export function SourceCard({ source, isEditable }) {
  const { block } = source;
  const isStreaming = useSyncExternalStore(deviceRuntime.subscribe, () =>
    blockInputs(block).every(
      ({ id }) => deviceRuntime.inputStatus[`${source.id}/${id}`]?.state === "connected",
    ),
  );

  return (
    <div className="source-card">
      <div className="d-flex justify-content-between align-items-center gap-3">
        <div>
          <h3 className="title">{source.label || block.title}</h3>
          {block.description && <p className="m-0">{block.description}</p>}
        </div>
        <span className={clsx("stream-status", isStreaming && "streaming")}>
          {isStreaming ? (
            <span className="material-symbols-outlined">graphic_eq</span>
          ) : (
            <span className="svg-icon icon-eq-inactive" />
          )}
          {isStreaming ? "Streaming" : "Not streaming"}
        </span>
      </div>
      <Section title="Inputs">
        {blockInputs(block).map((input) => (
          <InputRow key={input.id} source={source} input={input} isEditable={isEditable} />
        ))}
      </Section>
      <Section title="Outputs">
        <OutputChips source={source} />
      </Section>
    </div>
  );
}

// A heading that folds what's under it, with an optional line describing it.
export function Section({ title, subtitle, large, children }) {
  const [open, setOpen] = useState(true);

  return (
    <div className="d-flex flex-column gap-2">
      <h4 className="section-heading">
        <button
          className={clsx("section-toggle", large && "large", !open && "closed")}
          onClick={() => setOpen(!open)}
          aria-expanded={open}
        >
          <span>
            <span className="section-title">{title}</span>
            {subtitle && <span className="subtitle">{subtitle}</span>}
          </span>
          <span className="material-symbols-outlined">arrow_drop_down</span>
        </button>
      </h4>
      {open && children}
    </div>
  );
}

// A device or a catalog entry, with its actions to the right and anything
// else, like a camera preview, underneath.
export function DeviceRow({ title, subtitle, subtitleClass, className, actions, children }) {
  return (
    <div className={clsx("device-row", className)}>
      <div className="d-flex justify-content-between align-items-center gap-3">
        <div className="text-truncate">
          <span className="title text-truncate">{title}</span>
          <span className={clsx("subtitle text-truncate", subtitleClass)}>{subtitle}</span>
        </div>
        <div className="d-flex gap-2 flex-shrink-0">{actions}</div>
      </div>
      {children}
    </div>
  );
}

// The line under an input's name is the device's name once it connects.
const SUBTITLE_COLOR = {
  connected: "text-primary",
  lost: "text-danger",
  failed: "text-danger",
};

// Clicking a held input disconnects it, whatever its button says.
const BUTTON_TEXT = {
  disconnected: "Connect",
  awaiting: "Connect",
  failed: "Connect",
  connected: "Connected",
  lost: "Disconnect",
};

function InputRow({ source, input, isEditable }) {
  const status = useInputStatus(source.id, input.id);
  const state = status?.state ?? "disconnected";
  // A lost device is still held until it's disconnected; some come back.
  const held = state === "connected" || state === "lost";
  const text = connectionText[state];

  function toggle() {
    if (held) deviceRuntime.disconnect(source.id, input.id);
    else deviceRuntime.connect(source, input.id);
  }

  return (
    <DeviceRow
      title={input.label}
      subtitle={status?.error || status?.device || text.text || "No device connected"}
      subtitleClass={clsx("small", SUBTITLE_COLOR[state])}
      actions={
        <button
          className={`btn btn-48 ${state === "connected" ? "btn-outline-primary" : "btn-outline-dark"}`}
          onClick={toggle}
          disabled={state === "awaiting"}
          title={held ? "Disconnect" : undefined}
        >
          <span className="material-symbols-outlined">graphic_eq</span>
          {BUTTON_TEXT[state]}
        </button>
      }
    >
      {!held && LINK_DEVICES.has(input.device) && (
        <LinkSetting source={source} input={input} isEditable={isEditable} />
      )}
      {!held && needsCamera(input.device) && <CameraSetting />}
      {held && needsCamera(input.device) && (
        <CameraPreview sourceId={source.id} inputId={input.id} />
      )}
    </DeviceRow>
  );
}

// Inputs reached over a link this visual has to name. What is chosen is saved
// as the visual's `inputBindings[input.id].options`, laid over the block's own
// input options when the input connects.
const LINK_DEVICES = new Set(["lsl", "remote", "arduino"]);

function LinkSetting({ source, input, isEditable }) {
  const [save] = useMutation(UPDATE_INPUT_BINDINGS);
  const bindings = source.inputBindings || {};
  const [options, setOptions] = useState(() => ({
    ...(input.options || {}),
    ...(deviceRuntime.bindingFor(source, input.id).options || {}),
  }));
  const patch = (next) => {
    setOptions({ ...options, ...next });
    // Someone else's visual keeps the choice only while it is open.
    if (!isEditable) {
      deviceRuntime.setUnsavedOptions(source.id, input.id, next);
      return;
    }
    const current = bindings[input.id] || {};
    save({
      variables: {
        id: source.id,
        inputBindings: {
          ...bindings,
          [input.id]: { ...current, options: { ...(current.options || {}), ...next } },
        },
      },
    });
  };

  if (input.device === "arduino") {
    return (
      <select
        className="form-select"
        aria-label={`How ${input.label} is connected`}
        value={options.link ?? "serial"}
        onChange={(event) => patch({ link: event.target.value })}
      >
        <option value="serial">USB cable (serial)</option>
        <option value="bluetooth">Bluetooth</option>
      </select>
    );
  }
  const key = input.device === "lsl" ? "address" : "url";
  return (
    <AddressField
      label={input.device === "lsl" ? "LSL relay address" : "Stream address"}
      placeholder={input.device === "lsl" ? "ws://localhost:8080" : "ws://"}
      value={options[key] ?? ""}
      onSave={(value) => patch({ [key]: value || undefined })}
    />
  );
}

// Which camera the vision inputs use. They share one camera, so the choice is
// the runtime's, and it can only change while that camera is closed. Browsers
// hide camera names until a camera has been opened, so the choice appears once
// a connection has granted that.
function CameraSetting() {
  const [cameras, setCameras] = useState([]);
  const [cameraId, setCameraId] = useState(deviceRuntime.cameraId ?? "");
  const open = useCameraStream() !== null;

  useEffect(() => {
    import("@mindhive_science/yq-data")
      .then(({ VideoReceiver }) => VideoReceiver.listCameras())
      .then(setCameras);
  }, []);

  if (!cameras.some((camera) => camera.label)) return null;

  return (
    <select
      className="form-select"
      aria-label="Camera"
      value={cameraId}
      disabled={open}
      onChange={(event) => {
        deviceRuntime.cameraId = event.target.value || undefined;
        setCameraId(event.target.value);
      }}
    >
      <option value="">Default camera</option>
      {cameras.map((camera) => (
        <option key={camera.deviceId} value={camera.deviceId}>
          {camera.label}
        </option>
      ))}
    </select>
  );
}

// A text field that saves when it loses focus, not on every keystroke.
function AddressField({ label, placeholder, value, onSave }) {
  const [draft, setDraft] = useState(value);
  return (
    <input
      className="form-control form-control-sm"
      aria-label={label}
      placeholder={placeholder}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => draft.trim() !== value && onSave(draft.trim())}
    />
  );
}

// The shared camera, with the input's face geometry drawn over it. The canvas
// covers the video exactly: yq-data maps its normalized coordinates onto it
// using the video's size and object-fit.
function CameraPreview({ sourceId, inputId }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const stream = useCameraStream();

  useEffect(() => {
    videoRef.current.srcObject = stream;
  }, [stream]);

  useEffect(() => {
    let closed = false;
    let detach = () => {};
    deviceRuntime
      .attachOverlay(sourceId, inputId, canvasRef.current, videoRef.current)
      .then((stop) => (closed ? stop() : (detach = stop)));
    return () => {
      closed = true;
      detach();
    };
  }, [sourceId, inputId]);

  return (
    <div className="position-relative border border-dark">
      <video
        ref={videoRef}
        muted
        autoPlay
        playsInline
        className="w-100 d-block"
        style={{ objectFit: "cover" }}
      />
      <canvas
        ref={canvasRef}
        className="position-absolute top-0 start-0 w-100 h-100"
        style={{ pointerEvents: "none" }}
      />
    </div>
  );
}

// A face landmarker alone streams 52 blendshapes; past this many the list
// stops being a summary.
const OUTPUTS_SHOWN = 20;

// Every channel a block streams, which is what parameters can be mapped to.
export function OutputChips({ source }) {
  const [showAll, setShowAll] = useState(false);
  const outputs = useSourceOutputs(source);
  const channels = outputs.flatMap((output) =>
    output.channels.map((channel) => ({
      key: channelKey(output, channel.index),
      label: channel.label,
    })),
  );
  const shown = showAll ? channels : channels.slice(0, OUTPUTS_SHOWN);

  // Relays and Arduinos announce what they stream only once connected.
  if (channels.length === 0) {
    return (
      <p className="m-0">
        Connect to a device to read its outputs.
        {blockInputs(source.block).some((input) => input.device === "arduino") && (
          <>
            {" "}
            Use our{" "}
            <a href="https://github.com/mindhiveproject/yq-arduino" target="_blank" rel="noreferrer">
              yq-arduino package
            </a>{" "}
            on your board.
          </>
        )}
      </p>
    );
  }

  return (
    <div className="d-flex flex-wrap gap-2">
      {shown.map(({ key, label }) => (
        <span key={key} className="tag">
          {label}
        </span>
      ))}
      {channels.length > OUTPUTS_SHOWN && (
        <button className="tag" onClick={() => setShowAll(!showAll)}>
          {showAll ? "Show less" : `${channels.length - OUTPUTS_SHOWN} more`}
        </button>
      )}
    </div>
  );
}
