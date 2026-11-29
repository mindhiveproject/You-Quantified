import React, { useState, useMemo, useEffect, useRef } from "react";
import { useSelector, shallowEqual } from "react-redux";
import PopupButton from "../popup";

export function ParameterDropDown({ parameter, dataMappings, changeSource }) {
  const savedKeys = useRef({});
  const mapping = dataMappings[parameter.name];
  const isManual = mapping === "Manual";
  const display =
    isManual
      ? { Device: "Mapping", Metric: "Manual" }
      : { Device: mapping[0], Metric: mapping[1] };

  const [currentKeys, setCurrentKeys] = useState({});

  const deviceKeys = useSelector(
    (state) => Object.keys(state.dataStream),
    shallowEqual,
  );

  const dataStream = useSelector((state) => state.dataStream);

  function selectNewSource(sourceName, close) {
    changeSource(sourceName, parameter.name, true);
    close();
  }

  // Cleanup: reset mapping to Manual on unmount / parameter change
  useEffect(() => {
    return () => {
      changeSource("Manual", parameter.name);
    };
  }, [parameter.name]);

  useEffect(() => {
    for (const dev of deviceKeys) {
      const currKeys = Object.keys(dataStream[dev] ?? {});
      const existing = savedKeys.current[dev] ?? [];
      const newVals = currKeys.filter((k) => !existing.includes(k));
      if (newVals.length > 0 || !savedKeys.current[dev]) {
        savedKeys.current[dev] = [...existing, ...newVals];
      }
    }

    setCurrentKeys(
      Object.entries(savedKeys.current).map(([device, data]) => ({
        device,
        data: data.filter((key) => key !== "timestamp"),
      })),
    );
  }, [dataStream, deviceKeys]);

  return (
    <div>
      <PopupButton
        buttonClass="mapping-btn"
        button={
          <>
            <small>{display.Device}</small>
            <span>{isManual ? "Not mapped" : display.Metric}</span>
          </>
        }
        heading="Mapping"
      >
        {(close) => (
          <MappingModal
            display={display}
            updatedClaves={currentKeys}
            selectNewSource={(sourceName) => selectNewSource(sourceName, close)}
          />
        )}
      </PopupButton>
    </div>
  );
}

function MappingModal({ display, updatedClaves, selectNewSource }) {
  const [filter, setFilter] = useState("");
  const isManual = display.Device === "Mapping" && display.Metric === "Manual";
  const lowerFilter = filter.toLowerCase();

  const filteredClaves = useMemo(() => {
    if (!lowerFilter) return updatedClaves;
    return updatedClaves
      .filter((option) => !option.device.includes("event_markers"))
      .map((option) => ({
        ...option,
        data: option.data.filter(
          (d) =>
            d.toLowerCase().includes(lowerFilter) ||
            option.device.toLowerCase().includes(lowerFilter),
        ),
      }))
      .filter((option) => option.data.length > 0);
  }, [updatedClaves, lowerFilter]);

  return (
    <div className="d-flex flex-column">
      <input
        type="text"
        className="form-control"
        placeholder="Search streams"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        autoFocus
      />
      <div style={{ maxHeight: "40vh", overflowY: "auto" }}>
        {!lowerFilter && (
          <button
            className={`btn btn-sm text-start mt-2 w-100 ${isManual ? "text-primary" : "text-dark"}`}
            onClick={() => selectNewSource("Manual")}
          >
            Manual
          </button>
        )}
        {filteredClaves.map((option) => {
          if (!lowerFilter && option.device.includes("event_markers"))
            return null;
          if (option.data.length === 0) return null;

          return (
            <div key={option.device} className="mt-2">
              <div
                className="px-2 pb-1 mb-1"
                style={{ borderBottom: "1px solid rgba(0,0,0,0.15)" }}
              >
                <strong>{option.device}</strong>
              </div>
              {option.data.map((data) => {
                const isActive =
                  display.Device === option.device && display.Metric === data;
                return (
                  <button
                    key={data}
                    className={`btn btn-sm text-start w-100 ${isActive ? "text-primary" : "text-dark"}`}
                    onClick={() => selectNewSource([option.device, data])}
                  >
                    {data}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
