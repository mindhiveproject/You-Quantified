import { useEffect, useId, useRef, useState } from "react";

// A button that opens the dark popup the code header uses (`.extensions-popup`).
// It is a native popover, like the mapping menu: it renders in the top layer, so
// the panel's scroll container can't clip it, and the browser handles light
// dismiss and Escape. CSS anchor positioning places it under the button.
//
// `children` is called with `close` and only mounts while the popup is open, so
// its fields start fresh each time.
export default function PopupButton({
  button,
  buttonClass,
  title,
  heading,
  subtitle,
  end = false,
  children,
}) {
  const popoverRef = useRef(null);
  const id = useId();
  const anchorName = `--popup-${id.replace(/:/g, "")}`;
  const [open, setOpen] = useState(false);
  const close = () => popoverRef.current.hidePopover();

  // React 18 doesn't wire onToggle for popovers, so listen directly.
  useEffect(() => {
    const popover = popoverRef.current;
    const onToggle = (event) => setOpen(event.newState === "open");
    popover.addEventListener("toggle", onToggle);
    return () => popover.removeEventListener("toggle", onToggle);
  }, []);

  return (
    <>
      <button
        type="button"
        className={buttonClass}
        title={title}
        popovertarget={id}
        style={{ anchorName }}
      >
        {button}
      </button>
      <div
        id={id}
        popover="auto"
        ref={popoverRef}
        className={`extensions-popup popup-form anchored ${end ? "end" : ""}`}
        style={{ positionAnchor: anchorName }}
      >
        {open && (
          <>
            <div className={`d-flex justify-content-between align-items-start ${subtitle ? "mb-1" : "mb-3"}`}>
              <h4 className="mb-0">{heading}</h4>
              <button
                type="button"
                className="btn btn-link text-dark p-0"
                onClick={close}
                aria-label="Close"
              >
                <i className="bi bi-x fs-5"></i>
              </button>
            </div>
            {subtitle && <p className="mb-4">{subtitle}</p>}
            {children(close)}
          </>
        )}
      </div>
    </>
  );
}
