import { createSelector } from "reselect";

export const selectDataMappings = createSelector(
  [(state) => state.params],
  (data) => {
    return Object.keys(data).reduce((acc, obj) => {
      acc[obj] = data[obj].mapping;
      return acc;
    }, {});
  }
);

export const getDataStreamKeys = createSelector(
  [(state) => state.dataStream],
  (dataStreamObject) => {
    const returnItems = [];
    for (const valor in dataStreamObject) {
      let newObj = {};
      newObj["device"] = valor;
      newObj["data"] = Object.keys(dataStreamObject[valor]);
      returnItems.push(newObj);
    }
    return returnItems;
  }
);

// What the sketch reads: each parameter's value, or its declared default until
// something moves it. A parameter with neither is left out, so the sketch keeps
// the default it declared itself.
export const selectParamValues = createSelector(
  [(state) => state.params, (state) => state.declared],
  (params, declared) => {
    return Object.keys(params).reduce((acc, name) => {
      const value = params[name].value ?? declared[name]?.default;
      if (value !== undefined) acc[name] = value;
      return acc;
    }, {});
  }
);
