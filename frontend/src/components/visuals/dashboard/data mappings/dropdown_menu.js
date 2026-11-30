import React, { useState } from "react";
import { useSelector } from "react-redux";
import PopupButton from "../popup";
import { useSourceOutputs } from "../../../../devices/runtime";
import { channelKey, outputKey } from "../../../../devices/outputs";
import { channelLabel } from "../../../../devices/mappings";
import { pointsFor } from "../../sketch/parameterTypes";

// The streams a parameter can be mapped to: the outputs of the sources linked
// to the visual, which are listed whether or not they are connected, and any
// recordings that were loaded. A number reads a channel; a vector reads a point
// (a landmark's x, y and z), which recordings don't have.
export function ParameterDropDown({ parameter, type, dataMappings, changeSource, sources }) {
  const mapping = dataMappings[parameter.name];
  const isManual = mapping === "Manual";
  const source = isManual ? undefined : sources.find(({ id }) => id === mapping[0]);

  function selectNewSource(sourceName, close) {
    changeSource(sourceName, parameter.name, true);
    close();
  }

  return (
    <div>
      <PopupButton
        buttonClass="mapping-btn"
        button={
          isManual ? (
            <>
              <small>Mapping</small>
              <span>Not mapped</span>
            </>
          ) : source ? (
            <MappedLabel source={source} mapping={mapping} />
          ) : mapping[1].includes("::") ? (
            <>
              <small>Mapping</small>
              <span>Missing source</span>
            </>
          ) : (
            <>
              <small>{mapping[0]}</small>
              <span>{mapping[1]}</span>
            </>
          )
        }
        heading="Mapping"
      >
        {(close) => (
          <MappingModal
            type={type}
            mapping={mapping}
            sources={sources}
            selectNewSource={(sourceName) => selectNewSource(sourceName, close)}
          />
        )}
      </PopupButton>
    </div>
  );
}

// What a mapped source's channel is called, which the store doesn't know: only
// the source's outputs do.
function MappedLabel({ source, mapping }) {
  const outputs = useSourceOutputs(source);
  return (
    <>
      <small>{source.label || source.block.title}</small>
      <span>{channelLabel(outputs, mapping[1]) ?? "Missing output"}</span>
    </>
  );
}

function MappingModal({ type, mapping, sources, selectNewSource }) {
  const [filter, setFilter] = useState("");
  const lowerFilter = filter.toLowerCase();
  const isManual = mapping === "Manual";

  // Recordings are the store entries with something to play.
  const deviceMeta = useSelector((state) => state.deviceMeta);
  const dataStream = useSelector((state) => state.dataStream);
  const recordings = Object.keys(deviceMeta)
    .filter((id) => type === "number" && "playing" in deviceMeta[id])
    .map((id) => ({
      id,
      keys: Object.keys(dataStream[id] ?? {}).filter((key) => key !== "timestamp"),
    }));

  // Without anything linked there is nothing to search: only the way back to
  // manual, and where to link one.
  if (sources.length === 0 && recordings.length === 0) {
    return (
      <div>
        <ManualButton isManual={isManual} selectNewSource={selectNewSource} />
        <p className="mt-2 mb-0">
          Go to the data sources tab to link a data source and map it to this parameter.
        </p>
      </div>
    );
  }

  const matches = (...names) => !lowerFilter || names.some((n) => n.toLowerCase().includes(lowerFilter));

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
          <ManualButton isManual={isManual} selectNewSource={selectNewSource} mt />
        )}
        {sources.map((source) => (
          <SourceStreams
            key={source.id}
            type={type}
            source={source}
            matches={matches}
            mapping={mapping}
            selectNewSource={selectNewSource}
          />
        ))}
        {recordings.map(({ id, keys }) => {
          const shown = keys.filter((key) => matches(key, id));
          if (shown.length === 0) return null;
          return (
            <StreamGroup key={id} name={id}>
              {shown.map((key) => (
                <StreamButton
                  key={key}
                  label={key}
                  active={mapping[0] === id && mapping[1] === key}
                  onClick={() => selectNewSource([id, key])}
                />
              ))}
            </StreamGroup>
          );
        })}
      </div>
    </div>
  );
}

// A linked source and its outputs' channels, or for a vector their points. The
// source says when it isn't connected, since what it will send is still listed.
function SourceStreams({ type, source, matches, mapping, selectNewSource }) {
  const outputs = useSourceOutputs(source);
  const connected = useSelector((state) => state.deviceMeta[source.id]?.connected);
  const name = source.label || source.block.title;
  const isVector = type !== "number";

  const all = outputs.flatMap((output) =>
    isVector
      ? pointsFor(output.points, type).map((point) => ({
          label: point.label,
          key: `${outputKey(output)}::${point.indices.join()}`,
        }))
      : output.channels.map((channel) => ({
          label: channel.label,
          key: channelKey(output, channel.index),
        })),
  );
  const choices = all.filter(({ label }) => matches(label, name));
  // A search only shows the sources it finds something in.
  if (choices.length === 0 && !matches(name)) return null;

  return (
    <StreamGroup name={name} note={connected ? null : "(Not connected)"}>
      {isVector && all.length === 0 && (
        <small className="text-body-secondary">No grouped outputs to map to a vector.</small>
      )}
      {choices.map(({ label, key }) => (
        <StreamButton
          key={key}
          label={label}
          active={mapping[0] === source.id && mapping[1] === key}
          onClick={() => selectNewSource([source.id, key])}
        />
      ))}
    </StreamGroup>
  );
}

function StreamGroup({ name, note, children }) {
  return (
    <div className="mt-2">
      <div className="pb-1 mb-1" style={{ borderBottom: "1px solid var(--yq-gray-300)" }}>
        <strong>{name}</strong>
        {note && <span className="text-body-secondary"> {note}</span>}
      </div>
      {children}
    </div>
  );
}

function StreamButton({ label, active, onClick }) {
  return (
    <button
      className={`btn btn-sm text-start w-100 ${active ? "text-primary" : "text-body"}`}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

function ManualButton({ isManual, selectNewSource, mt }) {
  return (
    <button
      className={`btn btn-sm text-start w-100 ${mt ? "mt-2" : ""} ${isManual ? "text-primary" : "text-body"}`}
      onClick={() => selectNewSource("Manual")}
    >
      Manual
    </button>
  );
}
