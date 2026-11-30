// Maps a data source block input's `device` type to a live yq-data receiver.
// yq-data touches Web Bluetooth, AudioWorklet and getUserMedia, so it is only
// ever imported dynamically from here.

// Receivers that read pixels off a shared <video> element instead of owning a
// connection. The runtime opens one camera (VideoReceiver) for all of them.
const CAMERA_RECEIVERS = new Set(["face_landmark", "face_emotion", "pose", "rppg"]);

export function needsCamera(receiverType) {
  return CAMERA_RECEIVERS.has(receiverType);
}

// What yq-data's FaceOverlay draws over the camera preview for a block input.
// The geometry it reads is only emitted when the input's options ask for it
// (`emitLandmarks`, `emitFaceBox`).
const OVERLAY_LAYERS = {
  face_landmark: { box: false, landmarks: false, connections: "mesh" },
  face_emotion: { box: true, label: true, landmarks: false, connections: "contours" },
  pose: { box: false, label: false, landmarks: true, connections: "contours" },
};

export function overlayLayers(input) {
  // Two meshes on one preview are unreadable; their contours are not.
  if (input?.device === "face_landmark" && input.options?.numFaces > 1) {
    return { box: false, landmarks: false, connections: "contours" };
  }
  return OVERLAY_LAYERS[input?.device];
}

// Cortex client credentials identify this app to EMOTIV, not the wearer.
function emotivCredentials() {
  const clientId = process.env.REACT_APP_CORTEX_CLIENT_ID;
  const clientSecret = process.env.REACT_APP_CORTEX_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error(
      "EMOTIV is not configured: set REACT_APP_CORTEX_CLIENT_ID and REACT_APP_CORTEX_CLIENT_SECRET.",
    );
  }
  return {
    clientId,
    clientSecret,
    license: process.env.REACT_APP_CORTEX_LICENSE,
    debit: 100,
  };
}

// A block input is `{ id, device, label, required, options? }`: `device` is a
// yq-data receiver type and `options` its stored options. `binding` is this
// visual's saved choice for the input (`inputBindings[input.id]`), whose
// `options` — a relay address, an Arduino link — are laid over the block's.
// What only the app can supply comes last: the <video> element, and EMOTIV's
// app credentials, which never belong in a block.
export async function createReceiver(input, binding, { videoElement } = {}) {
  if (input.device === "muse" && !navigator.bluetooth) {
    throw new Error("This browser can't use Bluetooth. Try Chrome or Edge.");
  }
  const yq = await import("@mindhive_science/yq-data");
  const options = { ...(input.options || {}), ...(binding?.options || {}) };
  if (input.device === "emotiv") Object.assign(options, emotivCredentials());
  return yq.createReceiver(input.device, { ...options, videoElement });
}

// Every receiver connects with no arguments; EMOTIV subscribes to raw EEG and
// motion by default, and band power is derived by the graph, as for Muse.
export async function connectReceiver(receiverType, receiver) {
  if (!CAMERA_RECEIVERS.has(receiverType)) return start(receiver);
  await withoutAmdLoader(() => start(receiver));
}

async function start(receiver) {
  await receiver.connect();
  await receiver.startStream?.();
}

// MediaPipe loads its wasm glue as a plain <script>, which registers itself
// with `define` when a global AMD loader exists. The Monaco editor installs
// one, and it rejects the second such script ("Can only have one anonymous
// define call per script file"), so a second camera receiver would fail.
// Hide the loader while MediaPipe loads; several receivers may overlap.
let amdHolds = 0;
let amdDefine;
async function withoutAmdLoader(run) {
  if (amdHolds++ === 0) {
    amdDefine = window.define;
    window.define = undefined;
  }
  try {
    await run();
  } finally {
    if (--amdHolds === 0) window.define = amdDefine;
  }
}
