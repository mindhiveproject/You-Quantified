import {
  addParameter,
  removeParameter,
  renameParameter,
  separateDefaults,
  updateParameter,
} from "./parametersFile";

// YQ's dashboard keeps editing the parameter list (`Visual.parameters`); the
// declaration in parameters.js has to follow, since that is what MindHive's
// Parameters tab and the sketch's `yq.params` read.

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

// A name is the key, quoted unless it is an identifier, because YQ sketches
// read `data["Eye Blink"]`. Same as the migration (keystone/collab/visualFiles.js).
const keyFor = (name) => (IDENTIFIER.test(name) ? name : JSON.stringify(name));

// Every YQ parameter is a number the dashboard scales into 0–1.
const declarationFor = (name) => ({
  type: "number",
  label: name,
  default: 0,
  min: 0,
  max: 1,
});

/**
 * Applies a change to the parameter list to the declaration's source. The
 * dashboard edits the list in place: a rename keeps its index, a delete filters
 * it out, and an add appends.
 */
export function syncDeclaration(source, before, after) {
  const was = before.map(({ name }) => name);
  const now = after.map(({ name }) => name);

  if (was.length === now.length) {
    return was.reduce((next, name, i) => {
      if (name === now[i]) return next;
      const renamed = renameParameter(next, name, keyFor(now[i]));
      return updateParameter(renamed, now[i], { label: now[i] }) ?? renamed;
    }, source);
  }

  let next = source;
  for (const name of was) {
    if (!now.includes(name)) next = removeParameter(next, name);
  }
  for (const name of now) {
    if (!was.includes(name)) next = addParameter(next, keyFor(name), declarationFor(name));
  }
  return next;
}

/**
 * What the sketch's run depends on. `runKey` is everything in the files but the
 * declared `defaults`, which a running sketch can be sent without starting over.
 */
export function readRun(files) {
  let defaults = {};
  const run = files.map(({ id, name, role, language, content }) => {
    if (role !== "parameters") return [id, name, role, language, content];
    const separated = separateDefaults(content);
    defaults = separated.defaults;
    return [id, name, role, language, separated.rest];
  });
  return { runKey: JSON.stringify(run), defaults };
}

/**
 * Replaces a Y.Text's content with `next`, as one edit over the part that
 * differs, so a collaborator's caret outside it stays put.
 */
export function replaceText(text, next) {
  const current = text.toString();
  if (current === next) return;
  let start = 0;
  while (start < current.length && current[start] === next[start]) start += 1;
  let end = 0;
  while (
    end < current.length - start &&
    end < next.length - start &&
    current[current.length - 1 - end] === next[next.length - 1 - end]
  ) {
    end += 1;
  }
  text.doc.transact(() => {
    text.delete(start, current.length - start - end);
    text.insert(start, next.slice(start, next.length - end));
  });
}
