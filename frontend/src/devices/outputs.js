// A data source block is its yq-data graph. The graph names its receivers
// (`graph.receivers`: `{ [inputId]: { device, label, required, options } }`)
// and what leaves it (`graph.outputs`), so yq-data's `Pipeline.describe()`
// says what each output carries, before any device connects and after one
// announces more. That description is the only one: nothing is stored or
// hand-written alongside the graph. Same helpers as MindHive's
// lib/yqOutputs.js, since both read the same blocks.
//
// An output is `{ node, stream?, modality, valueType, samplingRate?, points?, channels }`.
// It is matched to packets by node and stream name rather than by stream ID,
// because a stream ID starts with the connected device's own runtime ID
// ("Muse-1A2B:eeg:raw"), which nobody can know before it connects.

// Blocks stored before their receivers moved into the graph list them as
// `block.inputs`; this reads either.
export function blockInputs(block) {
  const receivers = block?.graph?.receivers;
  if (receivers) return Object.entries(receivers).map(([id, receiver]) => ({ id, ...receiver }));
  return block?.inputs || [];
}

// The block's graph with its receivers in it, whichever way it was stored.
export function blockGraph(block) {
  const graph = block?.graph || { nodes: [], edges: [] };
  if (graph.receivers || !block?.inputs?.length) return graph;
  return {
    ...graph,
    receivers: Object.fromEntries(block.inputs.map(({ id, ...input }) => [id, input])),
  };
}

export function outputKey(output) {
  const stream = output.stream || output.streamID;
  return stream ? `${output.node}/${stream}` : output.node;
}

export function channelKey(output, channelIndex) {
  return `${outputKey(output)}::${channelIndex}`;
}

// The output a packet belongs to. `nodeId` is its key in `pipeline.outputs`;
// a packet carries its stream name in `metadata.name`.
export function findOutput(outputs, nodeId, packet) {
  return (outputs || []).find((output) => {
    if (output.node !== nodeId) return false;
    if (output.streamID) return output.streamID === packet.metadata?.streamID;
    return !output.stream || output.stream === packet.metadata?.name;
  });
}

// A stream ID is `deviceID:modality:stage[:name]`.
function modalityOf(streamID) {
  return streamID?.split(":")[1];
}

// `pipeline.describe()` as outputs. An output not known yet (a relay that has
// not announced) is left out until it is. The stream name is part of an
// output's key only where `graph.outputs` names it, or where one node carries
// several streams: the keys visuals have saved mappings under.
export function outputsFrom(graph, description) {
  const known = (description || []).filter((entry) => entry.channels?.length > 0);
  const perNode = new Map();
  known.forEach((entry) => perNode.set(entry.nodeId, (perNode.get(entry.nodeId) || 0) + 1));

  return known.map((entry) => {
    const named = (graph?.outputs || []).find(
      (o) => o.node === entry.nodeId && o.stream && o.stream === entry.stream,
    );
    const shared = perNode.get(entry.nodeId) > 1;
    const stream = named?.stream || (shared ? entry.stream : undefined);
    return {
      node: entry.nodeId,
      ...(stream ? { stream } : {}),
      ...(shared && !stream ? { streamID: entry.streamID } : {}),
      modality: modalityOf(entry.streamID),
      valueType: "numeric",
      ...(entry.samplingRate ? { samplingRate: entry.samplingRate } : {}),
      // A point stream's landmarks, each with the channels of its components.
      ...(entry.points ? { points: entry.points } : {}),
      channels: entry.channels.map((channel, index) => ({
        index: channel.index ?? index,
        label: channel.label ?? `Channel ${index + 1}`,
        ...(channel.unit ? { unit: channel.unit } : {}),
      })),
    };
  });
}
