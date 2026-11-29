import { PopupComponent } from "./popup_component";
import { useSelector, useDispatch } from "react-redux";
import React, { useEffect } from "react";
import { selectParamValues } from "../../utility/selectors";
import { useSearchParams, useParams } from "react-router-dom";
import { EventMarkerStream } from "../../../devices/stream functions/event_markers";
import { SketchFrame } from "../../sketch/SketchFrame";
import { normalizeDeclarations } from "../../sketch/parameterTypes";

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

  // A rebuilt sketch is a fresh run, so the last run's errors go with it.
  useEffect(() => setErrors([]), [files]);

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
      extensions={extensions}
      params={params}
      onLog={onLog}
      onEvent={(payload) => eventStream.streamEventMarkers(payload)}
      onDeclare={(parameters) =>
        dispatch({ type: "params/declare", payload: normalizeDeclarations(parameters) })
      }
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
