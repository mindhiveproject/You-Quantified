import React, {
  useContext,
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
} from "react";
import { useFullScreenHandle } from "react-full-screen";
import { VisTopBar } from "./top_bar";
import { VisualScreen } from "./visual_screen";
import { SideNav } from "./side_nav";
import { UserContext } from "../../../App";
import { useDispatch } from "react-redux";
import { useMutation } from "@apollo/client/react";
import {
  CHANGE_VISUAL,
  CREATE_VISUAL_CODE_FILE,
  RENAME_VISUAL_CODE_FILE,
  DELETE_VISUAL_CODE_FILE,
} from "../../../queries/visuals";
import {
  useHocuspocusProvider,
  useHocuspocusEvent,
} from "@hocuspocus/provider-react";
import {
  prosemirrorJSONToYXmlFragment,
  yXmlFragmentToProseMirrorRootNode,
} from "@tiptap/y-tiptap";
import { extensions } from "./docs/main";
import { getSchema } from "@tiptap/core";
import { userColor } from "../../../utility/user_colors";
import { deviceRuntime } from "../../../devices/runtime";
import { useLinkedSources } from "./data sources/useLinkedSources";
import { replaceText, syncDeclaration } from "../sketch/declaration";
import { updateParameter } from "../sketch/parametersFile";

const SAVE_DEBOUNCE_MS = 5000;

// What a file added here is, by its extension. Anything else is treated as
// JavaScript; the runtime hands the other languages to the sketch as strings.
const LANGUAGES = {
  js: "javascript",
  frag: "glsl",
  vert: "glsl",
  glsl: "glsl",
  css: "css",
  html: "html",
};

const docsToJSON = (fragment) =>
  yXmlFragmentToProseMirrorRootNode(fragment, getSchema(extensions)).toJSON();

export default function MainView({ visID, queryData, refetch }) {

  const { currentUser } = useContext(UserContext);
  const [currentScreen, setCurrentScreen] = useState({
    left: queryData?.docsVisible ? "docs" : "dashboard",
  });
  const [popupVisuals, setPopupVisuals] = useState(false);
  const [isStopped, setIsStopped] = useState(false);
  const fullScreenHandle = useFullScreenHandle();
  const provider = useHocuspocusProvider();

  const isOwner =
    queryData?.author?.id === currentUser?.id || currentUser?.isAdmin;

  const isEditable =
    isOwner ||
    queryData?.collaborators?.some(({ id }) => id == currentUser?.id);

  const linkedSources = useLinkedSources(visID, isEditable);

  // The devices belong to this project: leaving it disconnects them.
  useEffect(() => () => deviceRuntime.closeProject(), []);

  const [visMetadata, _setVisMetadata] = useState(queryData);
  const saveTimeout = useRef(null);

  const dispatch = useDispatch();
  const [changeVisMetadata, mutationData] = useMutation(CHANGE_VISUAL, {
    variables: { where: { id: visID } },
  });

  // ── Code files ─────────────────────────────────────────────────────────────
  //
  // The visual's code is MindHive's: VisualCodeFile rows (parameters.js, which
  // declares the parameters, and the sketch.js entry), each edited live as a
  // Y.Text named `file:<id>` in this room. The collab server seeds the texts
  // from the rows and writes them back on store, and migrates a YQ-era visual
  // the first time its room loads (keystone/collab/visualFiles.js) — so
  // nothing here saves code.

  // "connecting", "synced", or "offline" when the room refused us.
  const [room, setRoom] = useState(provider.isSynced ? "synced" : "connecting");
  const [files, setFiles] = useState([]);

  const fileRows = useMemo(
    () => [...(queryData?.codeFiles || [])].sort((a, b) => a.order - b.order),
    [queryData?.codeFiles]
  );

  const fileText = useCallback(
    (fileId) => provider.document.getText(`file:${fileId}`),
    [provider]
  );

  useEffect(() => {
    if (room === "offline") {
      setFiles(fileRows);
      return undefined;
    }
    if (room !== "synced") return undefined;
    // A YQ-era visual is given its files as its room loads, after the query ran.
    if (fileRows.length === 0) {
      refetch();
      return undefined;
    }
    const texts = fileRows.map((row) => fileText(row.id));
    const read = () =>
      setFiles(fileRows.map((row, i) => ({ ...row, content: texts[i].toString() })));
    read();
    texts.forEach((text) => text.observe(read));
    return () => texts.forEach((text) => text.unobserve(read));
  }, [room, fileRows, fileText, refetch]);

  const [createCodeFile] = useMutation(CREATE_VISUAL_CODE_FILE);
  const [renameCodeFile] = useMutation(RENAME_VISUAL_CODE_FILE);
  const [deleteCodeFile] = useMutation(DELETE_VISUAL_CODE_FILE);

  // Everything added here is a module: the sketch and the parameter declaration
  // are the roles the runtime and the Parameters tab look for, one of each.
  // Resolves with the new row so the editor can select it.
  async function addFile(name) {
    const extension = name.split(".").pop().toLowerCase();
    const order = Math.max(0, ...files.map((file) => file.order)) + 1;
    const { data } = await createCodeFile({
      variables: {
        data: {
          visual: { connect: { id: visID } },
          name,
          language: LANGUAGES[extension] || "javascript",
          role: "module",
          order,
          content: "",
        },
      },
    });
    await refetch();
    return data.createVisualCodeFile;
  }

  function renameFile(fileId, name) {
    renameCodeFile({ variables: { id: fileId, name } });
  }

  async function removeFile(fileId) {
    await deleteCodeFile({ variables: { id: fileId } });
    refetch();
  }

  function setDocsVisibility(input) {
    changeVisMetadata({ variables: { data: { docsVisible: input } } });
  }

  function changeParameters(input) {
    // MindHive's Parameters tab and the sketch read the declaration, so it
    // follows every change to the list.
    const declaration = files.find(({ role }) => role === "parameters");
    if (declaration) {
      replaceText(
        fileText(declaration.id),
        syncDeclaration(declaration.content, visMetadata.parameters, input)
      );
    }
    _setVisMetadata({ ...visMetadata, parameters: input });
    changeVisMetadata({ variables: { data: { parameters: input } } });
  }

  // Changes fields of one parameter's declaration in the sketch's code: its
  // type, its default. Read from the text itself, so edits made a moment apart
  // never undo each other. An entry that isn't a plain object literal (a
  // computed one) can't be edited safely and is left alone.
  function changeDeclaration(name, patch) {
    const declaration = files.find(({ role }) => role === "parameters");
    if (!declaration) return;
    const text = fileText(declaration.id);
    const next = updateParameter(text.toString(), name, patch);
    if (next !== null) replaceText(text, next);
  }

  function setExtensions(input) {
    _setVisMetadata({ ...visMetadata, extensions: input });
    changeVisMetadata({ variables: { data: { extensions: input } } });
  }

  // ── Docs ───────────────────────────────────────────────────────────────────

  const seedDocs = useCallback(() => {
    const ytiptap = provider.document.getXmlFragment("docs");
    if (ytiptap.length === 0 && visMetadata?.docs) {
      console.log("Seeding docs from the backend");
      prosemirrorJSONToYXmlFragment(
        getSchema(extensions),
        visMetadata?.docs,
        ytiptap,
      );
    }
  }, [provider, visMetadata]);

  useHocuspocusEvent("synced", ({ state }) => {
    console.log("Websocket synced", state);
    setRoom("synced");
    seedDocs();
  });

  useHocuspocusEvent("authenticationFailed", ({ reason }) => {
    console.warn("Collaboration unavailable — read-only fallback:", reason);
    provider.configuration.websocketProvider.disconnect();
    setRoom("offline");
    seedDocs();
  });

  useEffect(() => {
    if (provider?.isSynced) seedDocs();
  }, [provider, seedDocs]);

  useEffect(() => {
    _setVisMetadata(queryData);
  }, [queryData]);


  useEffect(() => {
    if (visMetadata?.parameters) {
      dispatch({ type: "params/sync", payload: visMetadata.parameters });
    }
  }, [dispatch, visMetadata?.parameters]);

  function backupDocs() {
    changeVisMetadata({
      variables: {
        data: { docs: docsToJSON(provider.document.getXmlFragment("docs")) },
      },
    });
  }

  useEffect(() => {
    const ydocs = provider.document.getXmlFragment("docs");

    function scheduleBackup(_events, transaction) {
      if (!isEditable || !transaction.local) return;
      clearTimeout(saveTimeout.current);
      saveTimeout.current = setTimeout(backupDocs, SAVE_DEBOUNCE_MS);
    }

    ydocs.observeDeep(scheduleBackup);
    return () => {
      ydocs.unobserveDeep(scheduleBackup);
      clearTimeout(saveTimeout.current);
    };
  }, [provider, isEditable]);

  useEffect(() => {
    if (!currentUser?.id) return;
    provider.setAwarenessField("user", {
      name: currentUser.username,
      userID: currentUser.id,
      color: userColor(currentUser.id),
    });
  }, [provider, currentUser?.id, currentUser?.username]);

  const setters = {
    addFile,
    renameFile,
    removeFile,
    changeParameters,
    changeDeclaration,
    setDocsVisibility,
    setExtensions,
    setPopupVisuals,
  };

  if (!isEditable && visMetadata?.privacy === "private") {
    return (
      <div className="h-100 w-100 d-flex justify-content-center align-items-center">
        This visual has been made private by the user.
      </div>
    );
  }

  return (
    <div className="h-100">
      <VisTopBar
        visMetadata={visMetadata}
        sources={linkedSources.sources}
        isEditable={isEditable}
        isOwner={isOwner}
        popupVisuals={popupVisuals}
        setPopupVisuals={setPopupVisuals}
        fullScreenHandle={fullScreenHandle}
        mutationData={mutationData}
        changeVisMetadata={changeVisMetadata}
        isStopped={isStopped}
        setIsStopped={setIsStopped}
      />
      <div className="editor-main">
        <SideNav
          currentScreen={currentScreen}
          setCurrentScreen={setCurrentScreen}
          isDocsVisible={visMetadata?.docsVisible || isEditable}
        />
        <VisualScreen
          isEditable={isEditable}
          visMetadata={visMetadata}
          files={files}
          fileText={(fileId) => (room === "synced" ? fileText(fileId) : null)}
          isStopped={isStopped}
          popupVisuals={popupVisuals}
          currentScreen={currentScreen}
          fullScreenHandle={fullScreenHandle}
          setters={setters}
          linkedSources={linkedSources}
        />
      </div>
    </div>
  );
}
