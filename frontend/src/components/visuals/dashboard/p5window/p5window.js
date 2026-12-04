import { PopupComponent } from "./popup_component";
import { useSelector, useDispatch } from "react-redux";
import React, { useEffect, useMemo, useRef } from "react";
import { selectParamValues } from "../../utility/selectors";
import { useSearchParams, useParams } from "react-router-dom";
import { EventMarkerStream } from "../../../devices/stream functions/event_markers";
import { deviceRuntime } from "../../../../devices/runtime";
import { SketchFrame } from "../../sketch/SketchFrame";
import { normalizeDeclarations } from "../../sketch/parameterTypes";
import { readRun } from "../../sketch/declaration";

export function VisualsWindow({
  files,
  popupVisuals,
  setPopupVisuals,
  isStopped,
  setErrors,
  extensions,
}) {
  // Window with the visuals. It loads and manages the React components that enter
  const params = useSelector(selectParamValues);
  const dispatch = useDispatch();

  const { visID } = useParams();
  const eventStream = new EventMarkerStream(visID);

  const [searchParams] = useSearchParams();
  const isRunning = !isStopped && searchParams.get("execute") !== "false";

  const { runKey, defaults } = useMemo(() => readRun(files), [files]);

  // A rebuilt sketch is a fresh run, so the last run's errors go with it.
  useEffect(() => setErrors([]), [runKey]);

  // A default that changes in the code, from a knob here or a collaborator's,
  // is declared again for the running sketch.
  const declared = useSelector((state) => state.declared);
  const lastDefaults = useRef(defaults);
  useEffect(() => {
    const before = lastDefaults.current;
    lastDefaults.current = defaults;
    const changed = Object.keys(defaults).filter(
      (name) =>
        declared[name] &&
        name in before &&
        JSON.stringify(before[name]) !== JSON.stringify(defaults[name])
    );
    if (changed.length === 0) return;
    const entries = changed.map((name) => [name, { ...declared[name], default: defaults[name] }]);
    dispatch({
      type: "params/declare",
      payload: normalizeDeclarations(Object.fromEntries(entries)),
    });
  }, [defaults]);

  // Stopping tears the sketch down, and the markers it was sending with it.
  useEffect(() => {
    if (!isRunning) return undefined;
    return () => eventStream.unmountEventMarkers();
  }, [isRunning, visID]);

  function onLog(log) {
    if (log.type === "error") console.error("Error from visual:", log);
    setErrors((logs) => [...logs, log].slice(-50));
  }

  // Stopping unmounts the iframe entirely, so the sketch is torn down rather than paused
  const visual = isRunning && (
    <SketchFrame
      files={files}
      runKey={runKey}
      extensions={extensions}
      params={params}
      onLog={onLog}
      onEvent={(payload) => eventStream.streamEventMarkers(payload)}
      onDeclare={(parameters) =>
        dispatch({ type: "params/declare", payload: normalizeDeclarations(parameters) })
      }
      onWrite={(actuator, values) => deviceRuntime.write(actuator, values)}
    />
  );

  return (
    <div className={`${popupVisuals ? "d-none" : "h-100 w-100"}`}>
      {!popupVisuals && <div className="w-100 h-100">{visual}</div>}
      {popupVisuals && (
        <PopupComponent setPopupVisuals={setPopupVisuals}>
          <div className="h-100 w-100">{visual}</div>
        </PopupComponent>
      )}
    </div>
  );
}
