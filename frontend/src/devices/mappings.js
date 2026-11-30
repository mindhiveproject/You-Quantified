// A parameter's mapping in the store is `"Manual"` or `[device, key]`: the
// device's store entry and the key of the value in it. A linked source's entry
// is named by the source's id, and its keys are `channelKey`s ("<output>::<channel
// index>"), so a mapping can name one before the source has connected. A vector
// reads one channel per axis, so its key lists them: "<output>::48,49,50".
//
// A visual saves the mapping the way MindHive does, as
// `{ kind: "stream", sourceId, output, channel }`, or `channels` for a vector,
// so the same parameter maps to the same stream in both. Anything else (a
// recording) isn't saved.

import { outputKey } from "./outputs";
import { streamSize } from "../components/visuals/sketch/parameterTypes";

/** The mapping as the visual saves it, or null when it isn't a linked source's. */
export function toSaved(mapping, sources) {
  if (mapping === "Manual" || !sources.some(({ id }) => id === mapping[0])) return null;
  const [sourceId, key] = mapping;
  const at = key.lastIndexOf("::");
  const channels = key.slice(at + 2).split(",").map(Number);
  return {
    kind: "stream",
    sourceId,
    output: key.slice(0, at),
    ...(channels.length > 1 ? { channels } : { channel: channels[0] }),
  };
}

/** A saved mapping as the store holds it. */
export function fromSaved(saved) {
  if (saved?.kind !== "stream") return "Manual";
  const channels = saved.channels ?? [saved.channel];
  return [saved.sourceId, `${saved.output}::${channels.join()}`];
}

/** The store keys a mapping's key reads, one per channel. A recording's key is its one label. */
export function streamKeys(key) {
  const at = key.lastIndexOf("::");
  if (at < 0) return [key];
  return key
    .slice(at + 2)
    .split(",")
    .map((index) => `${key.slice(0, at)}::${index}`);
}

/** Whether a mapping reads as many channels as a parameter of `type` takes. */
export function fitsType(mapping, type) {
  return streamKeys(mapping[1]).length === streamSize(type);
}

/**
 * The label of what a key names, among a source's outputs: a channel, or for a
 * vector the point whose channels it reads (a point wider than the vector is
 * read from its start).
 */
export function channelLabel(outputs, key) {
  const at = key.lastIndexOf("::");
  const output = outputs.find((entry) => outputKey(entry) === key.slice(0, at));
  const indices = key.slice(at + 2).split(",").map(Number);
  if (indices.length === 1) {
    return output?.channels.find((channel) => channel.index === indices[0])?.label;
  }
  return output?.points?.find((point) => indices.every((index, i) => point.indices[i] === index))
    ?.label;
}
