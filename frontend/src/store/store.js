import { configureStore } from "@reduxjs/toolkit";
import { fitsType, fromSaved } from "../devices/mappings";

const initialState = {
  params: {},
  // What the sketch declared for each parameter: its type and default.
  declared: {},
  dataStream: {},
  deviceMeta: {},
};


// `value` is only set once something moves it (a knob, a stream); until then
// the parameter is at its declared default. The mapping, `normalize` and
// `rangeOverride` start as the visual saved them; a mapping chosen in this
// session by someone who can't save one is remembered for the session.
function initialParamState({ name, mapping: saved, normalize = false, rangeOverride = null }) {
  let mapping = fromSaved(saved);
  const stored = sessionStorage.getItem(`mapping_${name}`);
  if (mapping === "Manual" && stored) {
    try {
      mapping = JSON.parse(stored);
    } catch (e) {
      // invalid data, ignore
    }
  }
  return { value: undefined, mapping, normalize, rangeOverride };
}

// React Redux Store to manage the data that moves throghout the entire app
function rootReducer(state = initialState, action) {
  switch (action.type) {
    case "params/update":
      // Logic to handle parameter updates
      return {
        ...state,
        params: {
          ...state.params,
          [action.payload.name]: {
            ...state.params[action.payload.name],
            value: action.payload.value,
          },
        },
      };

    case "params/sync": {
      const names = action.payload.map(({ name }) => name);
      const current = Object.keys(state.params);

      const unchanged =
        names.length === current.length &&
        names.every((name) => name in state.params);
      if (unchanged) return state;

      return {
        ...state,
        params: action.payload.reduce((acc, entry) => {
          acc[entry.name] = state.params[entry.name] ?? initialParamState(entry);
          return acc;
        }, {}),
      };
    }

    case "params/declare": {
      const params = { ...state.params };
      for (const [name, { type }] of Object.entries(action.payload)) {
        if (!(name in params)) continue;
        // A new default replaces a value set by hand, and a stream only keeps
        // feeding a type that takes as many channels as it maps.
        const { mapping } = params[name];
        if (mapping === "Manual" || !fitsType(mapping, type)) {
          params[name] = { ...params[name], mapping: "Manual", value: undefined };
        }
      }
      return { ...state, declared: { ...state.declared, ...action.payload }, params };
    }

    case "params/updateMappings": {
      const paramName = action.payload.name;
      const newMapping = action.payload.mapping;
      const userSelected = action.payload.userSelected || false;

      if (userSelected) {
        sessionStorage.setItem(
          `mapping_${paramName}`,
          JSON.stringify(newMapping)
        );
      }

      return {
        ...state,
        params: {
          ...state.params,
          [paramName]: {
            ...state.params[paramName],
            mapping: newMapping,
            // Back to manual, the parameter is at its default again.
            ...(newMapping === "Manual" ? { value: undefined } : {}),
          },
        },
      };
    }

    case "params/updateScaling": {
      const { name, ...fields } = action.payload;
      return {
        ...state,
        params: { ...state.params, [name]: { ...state.params[name], ...fields } },
      };
    }

    case "devices/create":
      // Logic to handle creation of a new device
      return {
        ...state,
        deviceMeta: {
          ...state.deviceMeta,
          [action.payload.id]: action.payload.metadata,
        },
        dataStream: {
          ...state.dataStream,
          [action.payload.id]: {},
        },
      };

    case "devices/remove": {
      const { [action.payload.id]: _meta, ...deviceMeta } = state.deviceMeta;
      const { [action.payload.id]: _data, ...dataStream } = state.dataStream;
      return { ...state, deviceMeta, dataStream };
    }

    case "devices/updateMetadata":
      // This logic is especially useful in a device that may disconnect like the emotiv
      // It is also useful for handling pre-recorded files

      return {
        ...state,
        deviceMeta: {
          ...state.deviceMeta,
          [action.payload.id]: {
            ...state.deviceMeta[action.payload.id],
            [action.payload.field]: action.payload.data,
          },
        },
      };

    case "devices/streamUpdate":
      // Logic to handle device stream updates

      return {
        ...state,
        dataStream: {
          ...state.dataStream,
          [action.payload.id]: {
            ...action.payload.data,
            timestamp: Date.now(),
          },
        },
      };

    default:
      return state;
  }
}

const store = configureStore({ reducer: rootReducer });

export default store;
