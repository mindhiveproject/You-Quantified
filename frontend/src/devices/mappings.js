// A parameter's mapping in the store is `"Manual"` or `[device, key]`: the
// device's store entry and the key of the value in it. A linked source's entry
// is named by the source's id, and its keys are `channelKey`s ("<output>::<channel
// index>"), so a mapping can name one before the source has connected.
//
// A visual saves the mapping the way MindHive does, as
// `{ kind: "stream", sourceId, output, channel }`, so the same parameter maps
// to the same stream in both. Anything else (a recording) isn't saved.

import { outputKey } from "./outputs";

/** The mapping as the visual saves it, or null when it isn't a linked source's. */
export function toSaved(mapping, sources) {
  if (mapping === "Manual" || !sources.some(({ id }) => id === mapping[0])) return null;
  const [sourceId, key] = mapping;
  const at = key.lastIndexOf("::");
  return {
    kind: "stream",
    sourceId,
    output: key.slice(0, at),
    channel: Number(key.slice(at + 2)),
  };
}

/** A saved mapping as the store holds it. A vector's (`channels`) isn't read here. */
export function fromSaved(saved) {
  if (saved?.kind !== "stream" || saved.channel === undefined) return "Manual";
  return [saved.sourceId, `${saved.output}::${saved.channel}`];
}

/** The label of the channel a key names, among a source's outputs. */
export function channelLabel(outputs, key) {
  const at = key.lastIndexOf("::");
  const output = outputs.find((entry) => outputKey(entry) === key.slice(0, at));
  return output?.channels.find((channel) => channel.index === Number(key.slice(at + 2)))?.label;
}
