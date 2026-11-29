import React, { useState, useEffect, useRef } from "react";
import { useSelector, useDispatch } from "react-redux";
import PopupButton from "../popup";
import { ValueBox, ValueSliders } from "./value_controls";
import { selectParamValues } from "../../utility/selectors";
import { KIND_LABELS, normalizeDeclarations, retype } from "../../sketch/parameterTypes";

// What a parameter is until its sketch declares it.
const UNDECLARED = { type: "number", default: 0, min: 0, max: 1 };

// How long the knob rests before its value is written as the new default.
const SAVE_DELAY = 500;

export function DataManualSlider({ parameter, custom, changeDeclaration }) {
  // This is the card's control when the parameter isn't connected to a stream.
  // Its value is the parameter's default: moving the knob moves the default,
  // which is saved to the sketch's declaration, so it is what the visual opens with.

  const dispatch = useDispatch();
  const declaration = useSelector((state) => state.declared[parameter]) ?? UNDECLARED;
  const value = useSelector(selectParamValues)[parameter] ?? declaration.default;
  const saveTimer = useRef(null);

  // Writes a change to the declaration into the sketch, and into the store so
  // the card follows without waiting for the sketch to declare itself again.
  function saveDeclaration(patch) {
    dispatch({
      type: "params/declare",
      payload: normalizeDeclarations({ [parameter]: { ...declaration, ...patch } }),
    });
    changeDeclaration(parameter, patch);
  }

  function setValue(next) {
    dispatch({ type: "params/update", payload: { name: parameter, value: next } });
    if (!custom) return;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => saveDeclaration({ default: next }), SAVE_DELAY);
  }

  return (
    <div className="d-flex">
      <ValueBox declaration={declaration} value={value} onChange={setValue} />
      <PopupButton
        end
        buttonClass="btn btn-dark btn-60 square"
        title="Tune value"
        button={<span className="material-symbols-outlined">discover_tune</span>}
        heading="Value"
        subtitle="Choose the data type and set the value"
      >
        {() => (
          <>
            {custom && (
              <select
                className="form-select mb-3"
                aria-label="Data type"
                value={declaration.type}
                onChange={(e) => saveDeclaration(retype(declaration, e.target.value))}
              >
                {Object.entries(KIND_LABELS).map(([kind, label]) => (
                  <option key={kind} value={kind}>
                    {label}
                  </option>
                ))}
              </select>
            )}
            <ValueSliders declaration={declaration} value={value} onChange={setValue} />
          </>
        )}
      </PopupButton>
    </div>
  );
}

const round = (value) => Math.round(value * 1000) / 1000;

function normalizeValue(value, min, max) {
  return (value - min) / (max - min);
}

export function DataAutoSlider({ dataMappings, parameter, custom, saveScaling }) {
  // This is the card's control when the parameter is connected to a stream. It
  // sets the range the stream's values are rescaled from, and fills the
  // parameter with them.

  const stream = useSelector((state) => state.dataStream);
  const select = dataMappings[parameter];

  const lastValidSource = useRef(undefined);

  const currentSource = stream?.[select[0]]?.[select[1]];

  useEffect(() => {
    if (currentSource !== undefined) {
      lastValidSource.current = currentSource;
    }
  }, [currentSource]);

  const source = currentSource !== undefined ? currentSource : lastValidSource.current ?? 0;

  const { normalize, rangeOverride } = useSelector((state) => state.params[parameter]);
  const declaration = useSelector((state) => state.declared[parameter]) ?? UNDECLARED;
  const dispatch = useDispatch();

  const min = rangeOverride?.min ?? declaration.min ?? 0;
  const max = rangeOverride?.max ?? declaration.max ?? 1;

  // This function is one of the most important functions since it updates the parameters
  useEffect(() => {
    dispatch({
      type: "params/update",
      payload: {
        name: parameter,
        value: normalize && min !== max ? normalizeValue(source, min, max) : source,
      },
    });
  }, [source, normalize, min, max]);

  // The settings are kept for this session, and for the visual when its author changes them.
  function setScaling(fields) {
    dispatch({ type: "params/updateScaling", payload: { name: parameter, ...fields } });
    if (custom) saveScaling(fields);
  }

  const [autoRanging, setAutoRanging] = useState(false);
  const AUTO_SET_DELAY = 3000; // Delay for autoset in milliseconds

  // The values seen while the range is being measured.
  const bufferRef = useRef([]);
  useEffect(() => {
    if (autoRanging) bufferRef.current.push(source);
  }, [source]);

  // Measures the range from what the stream sends for a few seconds
  function handleAutoSet() {
    bufferRef.current = [];
    setAutoRanging(true);

    setTimeout(() => {
      // A device that sent nothing has no range to measure.
      if (bufferRef.current.length > 0) {
        setScaling({
          rangeOverride: {
            min: round(Math.min(...bufferRef.current)),
            max: round(Math.max(...bufferRef.current)),
          },
        });
      }
      setAutoRanging(false);
    }, AUTO_SET_DELAY);
  }

  return (
    <div className="d-flex">
      <label className="value-box readonly">
        <small>Value</small>
        <input type="text" value={Math.round(source * 1000) / 1000} readOnly />
      </label>
      <PopupButton
        end
        buttonClass="btn btn-dark btn-60 square"
        title="Range"
        button={<span className="material-symbols-outlined">discover_tune</span>}
        heading="Range"
        subtitle="Rescale the data coming from your device"
      >
        {() => (
          <>
            <label className={`popup-setting ${normalize ? "mb-3" : ""}`}>
              <input
                type="checkbox"
                className="visually-hidden"
                checked={normalize}
                onChange={(e) => setScaling({ normalize: e.target.checked })}
              />
              <span className="check-square" />
              <div>
                <div className="fw-semibold">Normalize</div>
                <div>Remaps the values from the range below to 0 to 1.</div>
              </div>
            </label>
            {normalize && (
              <RangeForm
                min={min}
                max={max}
                autoRanging={autoRanging}
                onRange={(range) => setScaling({ rangeOverride: range })}
                onAuto={handleAutoSet}
              />
            )}
          </>
        )}
      </PopupButton>
    </div>
  );
}

// Min and max, kept as typed until the field is left, and only taken when they
// make a range.
function RangeForm({ min, max, autoRanging, onRange, onAuto }) {
  const [form, setForm] = useState({ min, max });

  // The range can change under the form, when it is measured.
  useEffect(() => setForm({ min, max }), [min, max]);

  function commit(field) {
    const typed = parseFloat(form[field]);
    const next = { min, max, [field]: typed };
    if (Number.isNaN(typed) || next.min === next.max) {
      setForm({ min, max });
    } else {
      onRange(next);
    }
  }

  return (
    <>
      <div className="d-flex gap-2 mb-3">
        {["min", "max"].map((field) => (
          <div key={field} className="flex-grow-1">
            <label className="form-label" htmlFor={`range-${field}`}>
              {field === "min" ? "Min" : "Max"}
            </label>
            <input
              type="text"
              className="form-control"
              id={`range-${field}`}
              autoComplete="off"
              inputMode="decimal"
              value={form[field]}
              disabled={autoRanging}
              onChange={(e) => setForm({ ...form, [field]: e.target.value })}
              onBlur={() => commit(field)}
            />
          </div>
        ))}
      </div>
      <button
        type="button"
        className="btn btn-outline-dark btn-48 w-100"
        onClick={onAuto}
        disabled={autoRanging}
      >
        {autoRanging ? "Measuring..." : "Set from the data"}
      </button>
    </>
  );
}
