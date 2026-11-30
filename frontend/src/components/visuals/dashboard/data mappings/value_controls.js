import React, { useEffect, useState } from "react";

// A number field that keeps what is being typed, so clearing it to retype
// doesn't snap to 0. Only a complete number is passed on.
function NumberInput({ value, onChange, ...props }) {
  const [text, setText] = useState(String(value));

  useEffect(() => {
    if (Number(text) !== value) setText(String(value));
  }, [value]);

  return (
    <input
      type="number"
      className="no-spin"
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        if (e.target.value !== "") onChange(Number(e.target.value));
      }}
      {...props}
    />
  );
}

export const AXES = ["x", "y", "z"];

// The box on a parameter's card that shows its value and takes a new one: one
// control per type.
export function ValueBox({ declaration, value, onChange }) {
  const { type } = declaration;
  const range = { min: declaration.min, max: declaration.max, step: declaration.step ?? 0.01 };

  if (type === "trigger") {
    return (
      <button type="button" className="value-box action" onClick={() => onChange(value + 1)}>
        <small>Pressed {value}</small>
        <span>Trigger</span>
      </button>
    );
  }

  if (type === "boolean") {
    return (
      <label className="value-box boolean">
        <small>Value</small>
        <div className="d-flex align-items-center gap-1">
          <input
            type="checkbox"
            className="visually-hidden"
            checked={value}
            onChange={(e) => onChange(e.target.checked)}
          />
          <span className="check-square" />
          {value ? "True" : "False"}
        </div>
      </label>
    );
  }

  if (type === "color") {
    return (
      <label className="value-box">
        <small>Value</small>
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} />
      </label>
    );
  }

  if (type === "text") {
    return (
      <label className="value-box wide">
        <small>Value</small>
        <input
          type="text"
          autoComplete="off"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
    );
  }

  if (type === "number") {
    return (
      <label className="value-box">
        <small>Value</small>
        <NumberInput value={value} onChange={onChange} {...range} />
      </label>
    );
  }

  // A vector is a box for each axis, named by it.
  return value.map((component, index) => (
    <label key={AXES[index]} className="value-box">
      <small>{AXES[index].toUpperCase()}</small>
      <NumberInput
        value={component}
        onChange={(next) => onChange(value.map((old, i) => (i === index ? next : old)))}
        {...range}
      />
    </label>
  ));
}

// The sliders for the same value, in the tuning popup: one for a number, one per
// axis for a vector. Nothing else is tuned by dragging.
export function ValueSliders({ declaration, value, onChange }) {
  const { type } = declaration;
  const range = { min: declaration.min ?? 0, max: declaration.max ?? 1, step: declaration.step ?? 0.01 };

  if (type === "number") {
    return (
      <input
        type="range"
        className="form-range"
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        {...range}
      />
    );
  }

  if (type.startsWith("vector")) {
    return value.map((component, index) => (
      <div key={AXES[index]} className="d-flex align-items-center gap-3">
        <span>{AXES[index].toUpperCase()}</span>
        <input
          type="range"
          className="form-range"
          value={component}
          onChange={(e) =>
            onChange(value.map((old, i) => (i === index ? Number(e.target.value) : old)))
          }
          {...range}
        />
      </div>
    ));
  }

  return null;
}
