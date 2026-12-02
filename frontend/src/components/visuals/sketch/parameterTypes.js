// Copied from MindHive (frontend/components/Visuals/Helpers/bindings.js), which
// reads the same declarations. Keep the two in step.
//
// A parameter is declared in parameters.js as `{ type, label, default, ... }`:
//
//   number    { default, min, max, step }
//   boolean   { default }
//   trigger   { }                         a button; its value counts the presses
//   text      { default }
//   color     { default: "#rrggbb" }
//   vector2   { default: [x, y], min, max }
//   vector3   { default: [x, y, z], min, max }

const VECTOR_SIZES = { vector2: 2, vector3: 3 };

// What an author picks from, in the order they are offered. `trigger` is not
// offered in YQ for now; one declared elsewhere still works.
export const KIND_LABELS = {
  number: "Number",
  boolean: "Slider",
  text: "Text",
  color: "Color",
  vector2: "2D Vector",
  vector3: "3D Vector",
};

const toNumber = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);

/** How many channels a stream feeds a type: one for a number, one per axis for a vector. Nothing else takes one. */
export const streamSize = (type) => (type === "number" ? 1 : VECTOR_SIZES[type]);

/**
 * The points of an output (`Pipeline.describe()`: a set of channels that belong
 * together, like one landmark's x, y and z) that a vector of `type` can read. A
 * point with more channels than the vector has axes still fits and feeds its
 * first ones: a 2D vector takes a landmark's x and y. Each comes back with
 * exactly the indices the vector reads.
 */
export function pointsFor(points, type) {
  const size = VECTOR_SIZES[type];
  return (points || [])
    .filter((point) => point.indices.length >= size)
    .map((point) => ({ ...point, indices: point.indices.slice(0, size) }));
}

/**
 * Brings what a sketch passed to `yq.declareParameters` into one of the kinds
 * above, each with a default that fits it. Older spellings are read rather than
 * rejected: `integer` is a number with `step: 1`, `string` is text, and a
 * `category` — no longer offered — is shown as text. Anything unknown is a number.
 *
 * @param {Record<string, object>} raw
 * @returns {Record<string, object>}
 */
export function normalizeDeclarations(raw) {
  return Object.fromEntries(
    Object.entries(raw || {}).map(([key, entry]) => [key, normalizeDeclaration(entry)])
  );
}

function normalizeDeclaration(entry) {
  const declaration = entry && typeof entry === "object" ? { ...entry } : {};
  let type = declaration.type ?? "number";

  if (type === "integer") {
    type = "number";
    declaration.step = declaration.step ?? 1;
  } else if (type === "string" || type === "category") {
    type = "text";
  }

  if (type === "boolean") {
    declaration.default = !!declaration.default;
  } else if (type === "trigger") {
    declaration.default = 0;
  } else if (type === "text") {
    declaration.default = String(declaration.default ?? "");
  } else if (type === "color") {
    declaration.default = hexColor(declaration.default);
  } else if (VECTOR_SIZES[type]) {
    const given = Array.isArray(declaration.default) ? declaration.default : [];
    declaration.default = Array.from({ length: VECTOR_SIZES[type] }, (_, index) =>
      toNumber(given[index])
    );
  } else {
    type = "number";
    declaration.default = Number.isFinite(Number(declaration.default))
      ? Number(declaration.default)
      : toNumber(declaration.min);
  }

  return { ...declaration, type };
}

// The color input only takes `#rrggbb`, so any other spelling is black.
function hexColor(value) {
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(value);
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  return /^#[0-9a-f]{6}$/i.test(value) ? value : "#000000";
}

const CLEARED = { min: undefined, max: undefined, step: undefined };

/**
 * The declaration fields that make `declaration` a `kind` instead, for
 * `updateParameter`. Fields that only belong to the old kind are `undefined`,
 * which removes them from the file. What still means something carries over: a
 * range between numbers and vectors, a number's magnitude, a text, a `#rrggbb`.
 * Anything else gets the kind's neutral value rather than a guess.
 *
 * @param {object} declaration - The normalized declaration being changed.
 * @param {string} kind - A key of `KIND_LABELS`.
 * @returns {Record<string, any>}
 */
export function retype(declaration, kind) {
  const given = declaration?.default;
  const ranged = declaration?.type === "number" || !!VECTOR_SIZES[declaration?.type];
  const range = { min: ranged ? declaration.min ?? 0 : 0, max: ranged ? declaration.max ?? 1 : 1 };

  if (kind === "number") {
    return { ...CLEARED, ...range, type: "number", default: toNumber(given) };
  }
  if (kind === "boolean") return { ...CLEARED, type: "boolean", default: false };
  if (kind === "trigger") return { ...CLEARED, type: "trigger", default: undefined };
  if (kind === "text") {
    return { ...CLEARED, type: "text", default: typeof given === "string" ? given : "" };
  }
  if (kind === "color") {
    return { ...CLEARED, type: "color", default: hexColor(given) };
  }

  return {
    ...CLEARED,
    ...range,
    type: kind,
    default: Array.from({ length: VECTOR_SIZES[kind] }, (_, index) =>
      toNumber(Array.isArray(given) ? given[index] : 0)
    ),
  };
}
