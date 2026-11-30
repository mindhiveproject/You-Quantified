import React, { useState } from "react";
import { useSelector, useDispatch } from "react-redux";
import PopupButton from "../popup";
import { DataManualSlider, DataAutoSlider } from "./sliders";
import { ParameterDropDown } from "./dropdown_menu";
import { selectDataMappings } from "../../utility/selectors";
import { streamKeys, toSaved } from "../../../../devices/mappings";
import { streamSize } from "../../sketch/parameterTypes";

// Fix the problem where data doesn't get auto mapped when you enter
// Change the buffer length in the auto slider

function ParameterManager({ parameter, dataMappings, custom, changeDeclaration, saveScaling }) {
  // Manages if parameters are managed manually or automatically
  const manual = dataMappings[parameter.name] === "Manual";

  return (
    <div key={parameter.name}>
      {manual ? (
        <DataManualSlider
          parameter={parameter.name}
          custom={custom}
          changeDeclaration={changeDeclaration}
        />
      ) : (
        <DataAutoSlider
          parameter={parameter.name}
          dataMappings={dataMappings}
          custom={custom}
          saveScaling={saveScaling}
        />
      )}
    </div>
  );
}

const STATUS_TEXT = {
  streaming: "Streaming",
  disconnected: "Not connected",
  unmapped: "Not mapped",
};

function DataCard({
  visParameter,
  dataMappings,
  custom,
  deleteParameter,
  visInfo,
  updateParameter,
  changeDeclaration,
  sources,
}) {
  // Represents an individual parameter

  const dispatch = useDispatch();

  const mapping = dataMappings[visParameter.name];
  const isMapped = mapping !== "Manual";
  // Only a number or a vector takes the values of a stream.
  const type = useSelector((state) => state.declared[visParameter.name]?.type ?? "number");
  // A device that dropped keeps its last values in the stream, so its
  // connection has to be checked too. A vector streams once every axis has a value.
  const isStreaming = useSelector(
    (state) =>
      isMapped &&
      state.deviceMeta[mapping[0]]?.connected &&
      streamKeys(mapping[1]).every((key) => state.dataStream?.[mapping[0]]?.[key] !== undefined),
  );
  const status = !isMapped ? "unmapped" : isStreaming ? "streaming" : "disconnected";

  function changeSource(sourceName, paramName, userSelected = false) {
    dispatch({
      type: "params/updateMappings",
      payload: {
        name: paramName,
        mapping: sourceName,
        userSelected,
      },
    });
    // A linked source's stream is saved with the visual.
    if (userSelected && custom) {
      updateParameter(visParameter, { mapping: toSaved(sourceName, sources) });
    }
  }

  return (
    <div className={`mapping-card ${status}`}>
      <div className="d-flex align-items-center gap-2 text-truncate">
        {isStreaming ? (
          <span className="material-symbols-outlined">graphic_eq</span>
        ) : (
          <span className="svg-icon icon-eq-inactive" />
        )}
        <div className="text-truncate">
          <small>{STATUS_TEXT[status]}</small>
          {custom ? (
            <PopupButton
              buttonClass="name"
              title="Edit parameter"
              button={visParameter.name}
              heading="Edit Parameter"
              subtitle={`Rename or delete ${visParameter.name}`}
            >
              {(close) => (
                <NameForm
                  visInfo={visInfo}
                  initialName={visParameter.name}
                  confirmLabel="Save"
                  icon="check"
                  onConfirm={(name) => {
                    updateParameter(visParameter, { name });
                    close();
                  }}
                  onDelete={
                    visInfo.parameters.length > 1
                      ? () => deleteParameter(visParameter.name)
                      : undefined
                  }
                />
              )}
            </PopupButton>
          ) : (
            <span className="name">{visParameter.name}</span>
          )}
        </div>
      </div>
      <div className="d-flex flex-shrink-0">
        {streamSize(type) && (
          <ParameterDropDown
            changeSource={changeSource}
            parameter={visParameter}
            type={type}
            dataMappings={dataMappings}
            sources={sources}
          />
        )}
        <ParameterManager
          parameter={visParameter}
          dataMappings={dataMappings}
          custom={custom}
          changeDeclaration={changeDeclaration}
          saveScaling={(fields) => updateParameter(visParameter, fields)}
        />
      </div>
    </div>
  );
}

// Names a parameter, for adding one or renaming one. Deleting is offered
// where there is something to delete.
function NameForm({ visInfo, initialName = "", confirmLabel, icon, onConfirm, onDelete }) {
  const [name, setName] = useState(initialName);
  const valid = name === initialName || checkNameValidity(visInfo, name);

  function submit(event) {
    event.preventDefault();
    if (name !== initialName && valid) onConfirm(name);
  }

  return (
    <form onSubmit={submit}>
      <input
        type="text"
        className={`form-control ${valid ? "" : "is-invalid"}`}
        placeholder="Name"
        aria-label="Name"
        autoComplete="off"
        value={name}
        onChange={(e) => setName(e.target.value)}
        autoFocus
      />
      <div className="invalid-feedback">
        Names are unique, up to 20 characters, and don't use - # / ( ) =
      </div>
      <div className="d-flex gap-2 mt-4">
        {onDelete && (
          <button
            type="button"
            className="btn btn-outline-dark btn-48 px-4"
            onClick={onDelete}
          >
            Delete
          </button>
        )}
        <button
          type="submit"
          className="btn btn-secondary border-dark btn-48 flex-grow-1 ps-3 pe-4"
          disabled={!valid || name === initialName}
        >
          <span className="material-symbols-outlined">{icon}</span>
          {confirmLabel}
        </button>
      </div>
    </form>
  );
}

export default function DataManagement({
  changeParameters,
  changeDeclaration,
  sources,
  visInfo,
  custom,
}) {
  // Contains every parameter's card, based on the current visInfo

  const dataMappings = useSelector(selectDataMappings);

  function deleteParameter(paramName) {
    // Retrieve data from local storage and assign it to a new object

    const newMeta = JSON.parse(JSON.stringify(visInfo));
    newMeta.parameters = newMeta.parameters.filter(
      ({ name }) => name != paramName
    );

    changeParameters(newMeta.parameters);
  }

  function updateParameter(oldInfo, newInfo) {
    const newMeta = JSON.parse(JSON.stringify(visInfo));
    const oldParam = newMeta.parameters.find(
      ({ name }) => name === oldInfo.name
    );
    const updatedParam = { ...oldParam, ...newInfo };
    newMeta.parameters = newMeta.parameters.map((param) =>
      param.name === oldInfo.name ? updatedParam : param
    );
    changeParameters(newMeta.parameters);
  }

  if (Object.keys(dataMappings).length === 0) return <div>Loading...</div>;

  return (
    <div className="d-flex flex-column gap-2 mb-5">
      {visInfo?.parameters?.map((parameter) => (
        <DataCard
          visParameter={parameter}
          key={parameter.name}
          dataMappings={dataMappings}
          deleteParameter={deleteParameter}
          visInfo={visInfo}
          custom={custom}
          updateParameter={updateParameter}
          changeDeclaration={changeDeclaration}
          sources={sources}
        />
      ))}
    </div>
  );
}

export function NewParameterButton({ visInfo, changeParameters }) {
  return (
    <PopupButton
      buttonClass="btn btn-outline-dark btn-48"
      button={
        <>
          <span className="material-symbols-outlined">add</span>
          Add a new parameter
        </>
      }
      heading="New Parameter"
      subtitle="Add a value your sketch can read"
    >
      {(close) => (
        <NameForm
          visInfo={visInfo}
          confirmLabel="Add"
          icon="add"
          onConfirm={(name) => {
            changeParameters([...visInfo.parameters, { name }]);
            close();
          }}
        />
      )}
    </PopupButton>
  );
}

function checkNameValidity(visInfo, newParamName) {
  const blacklistedCharacters = ["-", "#", "/", "(", ")", "="];
  const currentProperties = visInfo.parameters.map(({ name }) => name);

  if (currentProperties.includes(newParamName)) {
    return false;
  } else if (newParamName == "") {
    return false;
  } else if (
    blacklistedCharacters.some((char) => newParamName.includes(char))
  ) {
    return false;
  } else if (newParamName.length > 20) {
    return false;
  } else {
    return true;
  }
}
