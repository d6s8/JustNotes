import { useEffect, useRef, useState } from "react";
import { version as appVersion } from "../package.json";
import BackupSettings from "./BackupSettings";
import {
  decodeBackup,
  encodeBackup,
  type FolderIconName,
  type Library,
  type Note,
  type NoteFolder,
} from "./backup";

/* LUCIDE ICONS */
import { 
        Pin,
        RotateCcw,
        Star,
        Trash2,
        GripVertical,
        Settings as SettingsIcon,
        PenLine,
        Pencil,
        Files,
        ChevronLeft,
        ChevronRight,
        FileText,
        Folders,
        Check,
        MoreHorizontal,
        Search,
        ListChecks,
       } from "lucide-react";

/* FOLDER ICONS */
import {
        Folder,
        BriefcaseBusiness,
        GraduationCap,
        Lightbulb,
        ListTodo,
        CalendarDays,
        BookOpen,
        Code2,
        Heart,
        Plane,
        FolderPlus,
        } from "lucide-react"

import "./App.css";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";

import { useEditor, useEditorState, EditorContent } from "@tiptap/react";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import Placeholder from "@tiptap/extension-placeholder";

import {
  check,
  type Update,
} from "@tauri-apps/plugin-updater";
import { relaunch} from "@tauri-apps/plugin-process";

import { BubbleMenu } from "@tiptap/react/menus"

import {
  DndContext,
  closestCenter,
} from "@dnd-kit/core";

import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from "@dnd-kit/sortable";

import { CSS } from "@dnd-kit/utilities";
import { createPortal } from "react-dom";  

const libraryStorageKey = "justnotes-notes";

const initialNotes: Note[] = [
  {
    id: 1,
    title: "Welcome to JustNotes!",
    content: `
      <p>Welcome to <strong>JustNotes</strong> — a simple place for your thoughts, ideas, and plans.</p>

      <p><strong>Getting started</strong></p>

      <ul>
        <li><p>Create a note using the <strong>new note</strong> button.</p></li>
        <li><p>Pin notes to keep them at the top of the list.</p></li>
        <li><p>Add important notes to <strong>Starred</strong>.</p></li>
        <li><p>Select text to make it bold, italic, or underlined.</p></li>
        <li><p>Deleted notes can be restored from the Deleted tab.</p></li>
      </ul>

      <p><strong>Keyboard shortcuts</strong></p>

      <p>
      Ctrl + 1 — All notes<br>
      Ctrl + 2 — Starred<br>
      Ctrl + 3 — Deleted
      </p>

      <li>
        <p>
          Personalize JustNotes with eight themes in
          <strong>Settings</strong>. Blueberry Dark and Purpleish
          are inspired by color palettes
          from <strong>monkeytype.com</strong>.
        </p>
      </li>

      <p>That's all you need. Create your first note and make JustNotes yours!</p>

      <p>p.s.:
      <em> Спасибо за то, что пользуетесь JustNotes! </em><br> 
      <code> ♡ with love::Misa ♡ <code><br>
      <em> Мой телеграм: @JavaTheGod </em>
      </p>
    `,
    pinned: false,
    starred: false,
    deletedAt: null,
    order: 0,
    updatedAt: Date.now(),
    folderIds: []
  },
];

function loadLibrary(): Library {
  try {
    const savedNotes = localStorage.getItem(libraryStorageKey);
    if (!savedNotes) {
      return { notes: initialNotes, folders: loadLegacyFolders() };
    }

    // Older versions saved the notes array and the folders under separate keys.
    if (!savedNotes.trimStart().startsWith("[")) {
      return decodeBackup(savedNotes);
    }

    const parsedNotes: Note[] = JSON.parse(savedNotes);
    return {
      notes: parsedNotes.map((note, index) => ({
        ...note,
        order: note.order ?? index,
        pinned: note.pinned ?? false,
        starred: note.starred ?? false,
        deletedAt: note.deletedAt ?? null,
        folderIds: note.folderIds ?? [],
        updatedAt: note.updatedAt ?? Date.now(),
      })),
      folders: loadLegacyFolders(),
    };
  } catch {
    return { notes: initialNotes, folders: loadLegacyFolders() };
  }
}

function loadLegacyFolders(): NoteFolder[] {
  try {
    const savedFolders = localStorage.getItem("justnotes-folders");
    const parsedFolders: NoteFolder[] = savedFolders ? JSON.parse(savedFolders) : [];
    return parsedFolders.map((folder) => ({
      ...folder,
      noteOrder: folder.noteOrder ?? [],
      pinnedNoteIds: folder.pinnedNoteIds ?? [],
    }));
  } catch {
    return [];
  }
}

function getPlainText(html: string): string {
  const element = document.createElement("div");
  element.innerHTML = html.replace(
    /<\/(?:p|div|li|h[1-6]|blockquote|pre)>|<br\s*\/?>/gi,
    "$& ",
  );

  return element.textContent || element.innerText || "";
}

function formatUpdatedAt(updatedAt: number): string {
  const updatedDate = new Date(updatedAt);
  const today = new Date();

  if (updatedDate.toDateString() === today.toDateString()) {
    return "Modified today";
  }

  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);

  if (
    updatedDate.toDateString() === yesterday.toDateString()
  ) {
    return "Modified yesterday";
  }

  return `Modified ${updatedDate.toLocaleDateString(
    "en-US",
    {
      month: "short",
      day: "numeric",
      year: "numeric",
    }
  )}`;
}

type Filter = "all" | "starred" | "trash" | "settings" | "folder";

type Theme =
  | "dark"
  | "light"
  | "mocha"
  | "nord"
  | "blueberry-dark"
  | "paper"
  | "purpleish"
  | "deep-sea";

type UpdateStatus =
  | "idle"
  | "checking"
  | "available"
  | "downloading"
  | "upToDate"
  | "error";

function SortableNote({
  note,
  selectedNoteId,
  filter,
  isPinned,
  canReorder,
  bulkChecked,
  onSelect,
  onTogglePinned,
}: {
  note: Note;
  selectedNoteId: number;
  filter: Filter;
  isPinned: boolean;
  canReorder: boolean;
  bulkChecked?: boolean;
  onSelect: (id: number) => void;
  onTogglePinned: (id: number) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
  } = useSortable({ id: note.id, disabled: !canReorder });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };



  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`note-card-wrapper ${
        (bulkChecked ?? (note.id === selectedNoteId)) ? "active" : ""
      }`}
    >
      {bulkChecked !== undefined && (
        <input
          className="note-selection-checkbox"
          type="checkbox"
          aria-label={`Select ${note.title || "Untitled"}`}
          checked={bulkChecked}
          onChange={() => onSelect(note.id)}
        />
      )}
      <button
        className="drag-handle"
        hidden={!canReorder}
        {...attributes}
        {...listeners}
      >

      <GripVertical 
        size={16}
        strokeWidth={1.8} 
      />
      </button>

      <button
        className="note-card"
        onClick={() => onSelect(note.id)}
      >
        <strong>{note.title || "Untitled"}</strong>
        <span>
          {getPlainText(note.content).trim()
            ? formatUpdatedAt(note.updatedAt)
            : "empty note"}
        </span>
      </button>

      {filter !== "trash" && bulkChecked === undefined && (
        <button
          className={`pin-button ${
            isPinned ? "pinned" : ""
          }`}
          onClick={() => onTogglePinned(note.id)}
        > 
          <Pin
            size={16}
            strokeWidth={1.8}
            fill={isPinned ? "currentColor" : "none"}
          />
        </button>
      )}
    </div>
  );
}

function App() {
  const [initialLibrary] = useState(loadLibrary);
  const savedLibrary = useRef(initialLibrary);
  const [notes, setNotes] = useState(initialLibrary.notes);
  const [folders, setFolders] = useState(initialLibrary.folders);
  const [selectedNoteId, setSelectedNoteId] = useState(
    () => initialLibrary.notes.find((note) => note.deletedAt === null)?.id ?? 0,
  );

  const [filter, setFilter] = useState<Filter>("all");
  const [selectedFolderId, setSelectedFolderId] = useState<number | null>(null);
  const [noteSearch, setNoteSearch] = useState("");
  const noteSearchInput = useRef<HTMLInputElement>(null);
  const [bulkSelection, setBulkSelection] = useState<Set<number> | null>(null);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");

  const [isFolderModalOpen, setIsFolderModalOpen] = useState(false);
  
  const [
    isFolderModalClosing,
    setIsFolderModalClosing,
  ] = useState(false);

  const [folderName, setFolderName] = useState("");
  const [folderNameError, setFolderNameError] = useState("");
  const [selectedFolderIcon, setSelectedFolderIcon] = useState<FolderIconName>("folder");

  const [isFolderPickerOpen, setIsFolderPickerOpen] = useState(false);
  const [isFolderPickerClosing, setIsFolderPickerClosing] = useState(false);

  const [activeFolderMenuId, setActiveFolderMenuId] = useState<number | null>(null);
  const [editingFolderId, setEditingFolderId] = useState<number | null>(null);
  const [folderMenuPosition, setFolderMenuPosition] = useState({ top: 0, left: 0 });
  
  const [isFolderMenuClosing, setIsFolderMenuClosing] = useState(false);

  function closeFolderPicker() {
    if (!isFolderPickerOpen || isFolderPickerClosing) {
      return;
    }

    setIsFolderPickerClosing(true);

    window.setTimeout(() => {
      setIsFolderPickerOpen(false);
      setIsFolderPickerClosing(false);
    }, 140);
  }

  function closeFolderMenu() {
    if (
      activeFolderMenuId === null ||
      isFolderMenuClosing
    ) {
      return;
    }

    setIsFolderMenuClosing(true);

    window.setTimeout(() => {
      setActiveFolderMenuId(null);
      setIsFolderMenuClosing(false);
    }, 140);
  }

  const folderPickerRef = useRef<HTMLDivElement>(null);

  const selectedNote = notes.find(
    (note) => note.id === selectedNoteId
  );

  const selectedFolder = folders.find(
    (folder) => folder.id === selectedFolderId
  );

  const isSelectedNotePinned =
    selectedNote !== undefined &&
    filter === "folder" &&
    selectedFolder
      ? selectedFolder.pinnedNoteIds?.includes(
          selectedNote.id
        ) ?? false
      : selectedNote?.pinned ?? false;

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ underline: false }),
      Underline,
      TaskList,
      TaskItem,
      Placeholder.configure({
        placeholder: "What's on your mind today?",
      }),
    ],
    content: selectedNote?.content  ?? "",
    onUpdate: ({ editor }) => {
      if (!selectedNote) {
        return;
      }

      updateSelectedNote("content", editor.getHTML());
    },
  }, [selectedNoteId]);

  const isChecklistActive = useEditorState({
    editor,
    selector: ({ editor }) => editor?.isActive("taskList") ?? false,
  });

  const [theme, setTheme] = useState<Theme>(() => {
    const savedTheme = localStorage.getItem("justnotes-theme");
    if (savedTheme === "bouquet") return "deep-sea";
    if (savedTheme === "darling") return "paper";
    
    if (
      savedTheme === "light" ||
      savedTheme === "mocha" ||
      savedTheme === "nord" ||
      savedTheme === "blueberry-dark" ||
      savedTheme === "paper" ||
      savedTheme === "purpleish" ||
      savedTheme === "deep-sea"
    ) {
      return savedTheme;
    }

    return "dark";
  });

  const [
    confirmPermanentDelete,
    setConfirmPermanentDelete,
  ] = useState(() => {
    const savedValue = localStorage.getItem(
      "justnotes-confirm-permanent-delete"
    );

    return savedValue === null
      ? true
      : savedValue === "true";
  });

  const [
    pendingDeleteFolderId,
    setPendingDeleteFolderId,
  ] = useState<number | null>(null);

  const [
    isDeleteFolderModalClosing,
    setIsDeleteFolderModalClosing,
  ] = useState(false);

  const [pendingDeleteId, setPendingDeleteId] =
    useState<number | null>(null);

  const [availableUpdate, setAvailableUpdate] =
    useState<Update | null>(null);

  const [updateStatus, setUpdateStatus] =
    useState<UpdateStatus>("idle");

  useEffect(() => {
    localStorage.setItem("justnotes-theme", theme);

    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    localStorage.setItem(
      "justnotes-confirm-permanent-delete",
      String(confirmPermanentDelete)
    );
  }, [confirmPermanentDelete]);

  useEffect(() => {
    if (notes === savedLibrary.current.notes && folders === savedLibrary.current.folders) {
      return;
    }
    const library = { notes, folders };
    try {
      localStorage.setItem(libraryStorageKey, encodeBackup(library));
      savedLibrary.current = library;
    } catch {
      setSaveStatus("error");
      return;
    }

    if (saveStatus === "error") {
      setSaveStatus("saved");
      return;
    }
    if (saveStatus !== "saving") {
      return;
    }

    const savedTimeout = window.setTimeout(() => {
      setSaveStatus("saved");
    }, 800);

    return () => {
      window.clearTimeout(savedTimeout);
    };
  }, [notes, folders]);

  useEffect(() => {
    setIsFolderPickerOpen(false);
  }, [selectedNoteId, filter]);

  useEffect(() => {
  if (!isFolderPickerOpen) {
    return;
  }

  function handleEscape(event: KeyboardEvent) {
    if (event.key !== "Escape") {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    closeFolderPicker();

    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }

    window.addEventListener(
      "keydown",
      handleEscape
    );

    return () => {

      window.removeEventListener(
        "keydown",
        handleEscape
      );
    };
  }, [isFolderPickerOpen]);

  useEffect(() => {
    if (pendingDeleteFolderId === null) {
      return;
    }

    function handleDeleteFolderEscape(
      event: KeyboardEvent
    ) {
      if (event.key !== "Escape") {
        return;
      }

      event.preventDefault();
      event.stopPropagation();

      closeDeleteFolderModal();

      if (
        document.activeElement instanceof HTMLElement
      ) {
        document.activeElement.blur();
      }
    }

    window.addEventListener(
      "keydown",
      handleDeleteFolderEscape
    );

    return () => {
      window.removeEventListener(
        "keydown",
        handleDeleteFolderEscape
      );
    };
  }, [
    pendingDeleteFolderId,
    isDeleteFolderModalClosing,
  ]);

  useEffect(() => {
    if (!isFolderModalOpen) {
      return;
    }

    function handleFolderModalEscape(
      event: KeyboardEvent
    ) {
      if (event.key !== "Escape") {
        return;
      }

      event.preventDefault();
      event.stopPropagation();

      closeFolderModal();

      if (
        document.activeElement instanceof HTMLElement
      ) {
        document.activeElement.blur();
      }
    }

    window.addEventListener(
      "keydown",
      handleFolderModalEscape
    );

    return () => {
      window.removeEventListener(
        "keydown",
        handleFolderModalEscape
      );
    };
  }, [isFolderModalOpen, isFolderModalClosing]);

  useEffect(() => {
    if (activeFolderMenuId === null) {
      return;
    }

    function handleFolderMenuEscape(
      event: KeyboardEvent
    ) {
      if (event.key !== "Escape") {
        return;
      }

      event.preventDefault();
      event.stopPropagation();

      closeFolderMenu();

      if (
        document.activeElement instanceof HTMLElement
      ) {
        document.activeElement.blur();
      }
    }

    window.addEventListener(
      "keydown",
      handleFolderMenuEscape
    );

    return () => {
      window.removeEventListener(
        "keydown",
        handleFolderMenuEscape
      );
    };
  }, [activeFolderMenuId, isFolderMenuClosing]);

  useEffect(() => {
    if (saveStatus !== "saved") {
      return;
    }

    const idleTimeout = window.setTimeout(() => {
      setSaveStatus("idle");
    }, 1600);

    return () => {
      window.clearTimeout(idleTimeout);
    };
  }, [saveStatus]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (!event.ctrlKey) {
        return;
      }

      if (event.key === "1") {
        event.preventDefault();
        changeFilter("all");
      }

      if (event.key === "2") {
        event.preventDefault();
        changeFilter("starred");
      }

      if (event.key === "3") {
        event.preventDefault();
        changeFilter("trash");
      }
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [notes]);

  useEffect(() => {
    function focusNoteSearch(event: KeyboardEvent) {
      const input = noteSearchInput.current;
      if (
        input &&
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        !event.shiftKey &&
        (event.code === "KeyF" || event.key.toLowerCase() === "f") &&
        !document.querySelector('[aria-modal="true"]')
      ) {
        event.preventDefault();
        input.focus();
        input.select();
      }
    }

    window.addEventListener("keydown", focusNoteSearch);
    return () => window.removeEventListener("keydown", focusNoteSearch);
  }, []);

  const searchQuery = noteSearch.trim().toLowerCase().replace(/\s+/g, " ");
  const visibleNotes = (
    filter === "trash"
      ? notes.filter((note) => note.deletedAt !== null)
      : filter === "starred"
        ? notes.filter(
            (note) =>
              note.starred &&
              note.deletedAt === null
          )
        : filter === "folder" && selectedFolder
          ? notes.filter(
              (note) =>
                note.folderIds.includes(selectedFolder.id) &&
                note.deletedAt === null
            )
          : notes.filter((note) => note.deletedAt === null)
  ).sort((a, b) => {
    if (filter === "folder" && selectedFolder) {
      const aPinned =
        selectedFolder.pinnedNoteIds?.includes(a.id) ?? false;

      const bPinned =
        selectedFolder.pinnedNoteIds?.includes(b.id) ?? false;

      if (aPinned !== bPinned) {
        return aPinned ? -1 : 1;
      }

      const aIndex = selectedFolder.noteOrder.indexOf(a.id);
      const bIndex = selectedFolder.noteOrder.indexOf(b.id);

      const safeAIndex =
        aIndex === -1 ? Infinity : aIndex;

      const safeBIndex =
        bIndex === -1 ? Infinity : bIndex;

      return safeAIndex - safeBIndex;
    }

    if (a.pinned !== b.pinned) {
      return a.pinned ? -1 : 1;
    }

    return a.order - b.order;
  });

  const displayedNotes = searchQuery
    ? visibleNotes.filter((note) => {
        const title = (note.title || "Untitled").toLowerCase().replace(/\s+/g, " ");
        const text = getPlainText(note.content).toLowerCase().replace(/\s+/g, " ");
        return title.includes(searchQuery) || text.includes(searchQuery);
      })
    : visibleNotes;

  const selectedForBulk = visibleNotes.filter((note) => bulkSelection?.has(note.id));
  const allDisplayedSelected = displayedNotes.length > 0 &&
    displayedNotes.every((note) => bulkSelection?.has(note.id));

  useEffect(() => {
    setBulkSelection(null);
  }, [filter, selectedFolderId]);

  function toggleNoteSelection(id: number) {
    setBulkSelection((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  function toggleDisplayedSelection() {
    setBulkSelection((current) => {
      const next = new Set(current);
      for (const note of displayedNotes) {
        if (allDisplayedSelected) {
          next.delete(note.id);
        } else {
          next.add(note.id);
        }
      }
      return next;
    });
  }

  function restoreLibrary(backup: Library) {
    localStorage.setItem(libraryStorageKey, encodeBackup(backup));
    savedLibrary.current = backup;
    setNotes(backup.notes);
    setFolders(backup.folders);
    setSelectedNoteId(0);
    setSelectedFolderId(null);
    setNoteSearch("");
    setSaveStatus("idle");
  }

  function changeFilter(newFilter: Filter) {
    setNoteSearch("");
    setSelectedFolderId(null);
    setFilter(newFilter);

        const nextNote = 
      newFilter === "trash"
        ? notes.find((note) => note.deletedAt !== null)
        : newFilter === "starred"
          ? notes.find(
            (note) =>
              note.starred &&
              note.deletedAt === null
          )
          : notes.find(
            (note) => note.deletedAt === null
          )

    setSelectedNoteId(nextNote?.id ?? 0);
  }

  function changeFolder(folderId: number) {
    const folder = folders.find(
      (currentFolder) => currentFolder.id === folderId
    );

    if (!folder) {
      return;
    }

    setSelectedFolderId(folderId);
    setFilter("folder");
    setNoteSearch("");

    const folderNotes = notes
      .filter(
        (note) =>
          note.folderIds.includes(folderId) &&
          note.deletedAt === null
      )
      .sort((a, b) => {
        if (a.pinned !== b.pinned) {
          return a.pinned ? -1 : 1;
        }

        const aIndex = folder.noteOrder.indexOf(a.id);
        const bIndex = folder.noteOrder.indexOf(b.id);

        const safeAIndex = aIndex === -1 ? Infinity : aIndex;
        const safeBIndex = bIndex === -1 ? Infinity : bIndex;

        return safeAIndex - safeBIndex;
      });

    setSelectedNoteId(folderNotes[0]?.id ?? 0);
  }

  function openFolderModal() {
    setEditingFolderId(null);
    setFolderName("");
    setFolderNameError("");
    setSelectedFolderIcon("folder");
    setIsFolderModalOpen(true);
  }

  function openEditFolderModal(folder: NoteFolder) {
    setEditingFolderId(folder.id);
    setFolderName(folder.name);
    setFolderNameError("");
    setSelectedFolderIcon(folder.icon);
    setActiveFolderMenuId(null);
    setIsFolderModalOpen(true);
  }

  function closeFolderModal() {
    if (
      !isFolderModalOpen ||
      isFolderModalClosing
    ) {
      return;
    }

    setIsFolderModalClosing(true);

    window.setTimeout(() => {
      setIsFolderModalOpen(false);
      setIsFolderModalClosing(false);
    }, 160);
  }

  function createFolder() {
    const trimmedName = folderName.trim();

    if (!trimmedName) {
      setFolderNameError("folder's name can't be blank!");
      return;
    }

    const folderAlreadyExists = folders.some(
      (folder) =>
        folder.id !== editingFolderId &&
        folder.name.toLowerCase() ===
          trimmedName.toLowerCase()
    );

    if (folderAlreadyExists) {
      setFolderNameError("A folder with this name already exists");
      return;
    }

    if (editingFolderId !== null) {
      setFolders((currentFolders) =>
        currentFolders.map((folder) =>
          folder.id === editingFolderId
            ? {
                ...folder,
                name: trimmedName,
                icon: selectedFolderIcon,
              }
            : folder
        )
      );

      closeFolderModal();
      return;
    }

    const newFolder: NoteFolder = {
      id: Date.now(),
      name: trimmedName,
      icon: selectedFolderIcon,
      order: folders.length,
      noteOrder: [],
      pinnedNoteIds: [],
    };

    setFolders((currentFolders) => [
    ...currentFolders,
    newFolder,
    ]);

  setSelectedFolderId(newFolder.id);
  setSelectedNoteId(0);
  setFilter("folder");
  setNoteSearch("");
  closeFolderModal();
}
    const folderIcons = {
      folder: Folder,
      briefcase: BriefcaseBusiness,
      graduation: GraduationCap,
      lightbulb: Lightbulb,
      tasks: ListTodo,
      calendar: CalendarDays,
      book: BookOpen,
      code: Code2,
      heart: Heart,
      plane: Plane,
    };

    function FolderIcon({
      name,
      size = 17,
    }: {
      name: FolderIconName;
      size?: number;
    }) {
      const Icon = folderIcons[name];

      return <Icon size={size} strokeWidth={1.8} />;
    }

    function deleteFolder(folderId: number) {
        setActiveFolderMenuId(null);
        setPendingDeleteFolderId(folderId);
      }
 
    function confirmDeleteFolder() {
      if (pendingDeleteFolderId === null) {
        return;
      }

      const folderId = pendingDeleteFolderId;

      setFolders((currentFolders) =>
        currentFolders.filter(
          (folder) => folder.id !== folderId
        )
      );

      setNotes((currentNotes) =>
        currentNotes.map((note) => ({
          ...note,
          folderIds: note.folderIds.filter(
            (id) => id !== folderId
          ),
        }))
      );

      if (
        filter === "folder" &&
        selectedFolderId === folderId
      ) {
        setFilter("all");
        setSelectedFolderId(null);
        setNoteSearch("");
      }

      setPendingDeleteFolderId(null);
    }

  function closeDeleteFolderModal() {
    if (
      pendingDeleteFolderId === null ||
      isDeleteFolderModalClosing
    ) {
      return;
    }

    setIsDeleteFolderModalClosing(true);

    window.setTimeout(() => {
      setPendingDeleteFolderId(null);
      setIsDeleteFolderModalClosing(false);
    }, 160);
  }

  function handleDragEnd(event: any) {
    const { active, over } = event;

    if (searchQuery || bulkSelection || !over || active.id === over.id) {
      return;
    }

    const oldIndex = visibleNotes.findIndex(
      (note) => note.id === active.id
    );

    const newIndex = visibleNotes.findIndex(
      (note) => note.id === over.id
    );

    const reorderedNotes = arrayMove(
      visibleNotes,
      oldIndex,
      newIndex
    );

    if (filter === "folder" && selectedFolderId !== null) {
      const reorderedIds = reorderedNotes.map(
        (note) => note.id
      );

      setFolders((currentFolders) =>
        currentFolders.map((folder) => {
          if (folder.id !== selectedFolderId) {
            return folder;
          }

          const hiddenNoteIds = folder.noteOrder.filter(
            (id) => !reorderedIds.includes(id)
          );

          return {
            ...folder,
            noteOrder: [
              ...reorderedIds,
              ...hiddenNoteIds,
            ],
          };
        })
      );

      return;
    }

    setNotes((currentNotes) =>
      currentNotes.map((note) => {
        const index = reorderedNotes.findIndex(
          (reorderedNote) => reorderedNote.id === note.id
        );

        if (index === -1) {
          return note;
        }

        return {
          ...note,
          order: index,
        };
      })
    );
  }

  async function handleUpdate() {
    try {
      if (availableUpdate) {
        setUpdateStatus("downloading");

        await availableUpdate.downloadAndInstall();
        await relaunch();
        return;
      }

      setUpdateStatus("checking");

      const update = await check();

      if (update) {
        setAvailableUpdate(update);
        setUpdateStatus("available");
      } else {
        setUpdateStatus("upToDate");
      }
    } catch (error) {
      console.error("Failed to check for updates:", error);
      setUpdateStatus("error");
    }
  }


  function createNote() {
    setNoteSearch("");
    setBulkSelection(null);
    const targetFolderId =
      filter === "folder" ? selectedFolderId : null;

    const newNote: Note = {
      id: Date.now(),
      title: "Untitled",
      content: "",
      pinned: false,
      starred: false,
      folderIds:
        targetFolderId !== null
          ? [targetFolderId]
          : [],
      deletedAt: null,
      order: 0,
      updatedAt: Date.now(),
    };

    setNotes((currentNotes) => [
      newNote,
      ...currentNotes,
    ]);

    if (targetFolderId !== null) {
      setFolders((currentFolders) =>
        currentFolders.map((folder) =>
          folder.id === targetFolderId
            ? {
                ...folder,
                noteOrder: [
                  newNote.id,
                  ...folder.noteOrder,
                ],
              }
            : folder
        )
      );
    } else {
      setSelectedFolderId(null);
      setFilter("all");
    }

    setSelectedNoteId(newNote.id);
  }

  function changeNotesTrashStatus(ids: Set<number>, deletedAt: number | null) {
    setNotes((currentNotes) =>
      currentNotes.map((note) =>
        ids.has(note.id)
          ? {
              ...note,
              deletedAt,
              pinned: false,
              starred: false,
            }
          : note
      )
    );
  }

  function moveToTrash(id: number) {
    changeNotesTrashStatus(new Set([id]), Date.now());
    const nextNote = notes.find(
      (note) =>
        note.id !== id &&
        note.deletedAt === null
    );

    setSelectedNoteId(nextNote?.id ?? 0);
  }

  function restoreNote(id: number) {
    changeNotesTrashStatus(new Set([id]), null);
    setFilter("all");
    setNoteSearch("");
  }

  function changeBulkTrashStatus() {
    const ids = new Set(selectedForBulk.map((note) => note.id));
    if (!ids.size) return;

    changeNotesTrashStatus(ids, filter === "trash" ? null : Date.now());
    if (ids.has(selectedNoteId)) {
      const nextNote = visibleNotes.find((note) => !ids.has(note.id));
      setSelectedNoteId(nextNote?.id ?? 0);
    }
    setBulkSelection(null);
  }

  function permanentlyRemoveNote(id:number) {
    setNotes((currentNotes) =>
      currentNotes.filter((note) => note.id !== id)
    );

    const nextDeletedNote = notes.find(
      (note) =>
        note.id !== id &&
        note.deletedAt !== null
    );

    setSelectedNoteId(nextDeletedNote?.id ?? 0);
  }

  function deleteForever(id:number) {
    if (confirmPermanentDelete) {
      setPendingDeleteId(id);
      return;
    }

    permanentlyRemoveNote(id);
  }

  function confirmDeleteForever() {
    if (pendingDeleteId === null) {
      return;
    }

    permanentlyRemoveNote(pendingDeleteId);
    setPendingDeleteId(null);
  }


  function updateSelectedNote(
    field: "title" | "content",
    value: string
  ) {
    setSaveStatus("saving")

    setNotes((currentNotes) =>
      currentNotes.map((note) =>
        note.id === selectedNoteId
          ? {
              ...note,
              [field]: value,
              updatedAt: Date.now(),
            }
          : note
      )
    );
  }

function togglePinned(id: number) {
  if (filter === "folder" && selectedFolderId !== null) {
    setFolders((currentFolders) =>
      currentFolders.map((folder) => {
        if (folder.id !== selectedFolderId) {
          return folder;
        }

        const pinnedNoteIds =
          folder.pinnedNoteIds ?? [];

        const isPinned = pinnedNoteIds.includes(id);

        return {
          ...folder,
          pinnedNoteIds: isPinned
            ? pinnedNoteIds.filter(
                (noteId) => noteId !== id
              )
            : [...pinnedNoteIds, id],
        };
      })
    );

    return;
  }

  setNotes((currentNotes) =>
    currentNotes.map((note) =>
      note.id === id
        ? {
            ...note,
            pinned: !note.pinned,
          }
        : note
    )
  );
}

  function toggleStarred(id: number) {
    setNotes((currentNotes) =>
      currentNotes.map((note) =>
        note.id === id
          ? {
              ...note,
              starred: !note.starred,
            }
          : note
      )
    );
  }

  function toggleNoteFolder(
    noteId: number,
    folderId: number
  ) {
    const note = notes.find(
      (currentNote) => currentNote.id === noteId
    );

    if (!note) {
      return;
    }

    const isInFolder = note.folderIds.includes(folderId);
    changeFolderMembership(new Set([noteId]), folderId, isInFolder);

    if (
      isInFolder &&
      filter === "folder" &&
      selectedFolderId === folderId
    ) {
      const nextNote = visibleNotes.find((currentNote) => currentNote.id !== noteId);
      setSelectedNoteId(nextNote?.id ?? 0);
      setIsFolderPickerOpen(false);
    }
  }

  function changeFolderMembership(ids: Set<number>, folderId: number, remove: boolean) {
    setNotes((currentNotes) =>
      currentNotes.map((currentNote) =>
        ids.has(currentNote.id)
          ? {
              ...currentNote,
              folderIds: remove
                ? currentNote.folderIds.filter(
                    (id) => id !== folderId
                  )
                : [...new Set([...currentNote.folderIds, folderId])],
            }
          : currentNote
      )
    );

    setFolders((currentFolders) =>
      currentFolders.map((folder) => {
        if (folder.id !== folderId) {
          return folder;
        }

        return {
          ...folder,
          noteOrder: remove
            ? folder.noteOrder.filter((id) => !ids.has(id))
            : [...new Set([...ids, ...folder.noteOrder])],
          pinnedNoteIds: remove
            ? folder.pinnedNoteIds.filter((id) => !ids.has(id))
            : folder.pinnedNoteIds,
        };
      })
    );

  }

  function addBulkToFolder(folderId: number) {
    const ids = new Set(
      selectedForBulk.filter((note) => !note.folderIds.includes(folderId)).map((note) => note.id),
    );
    if (ids.size) changeFolderMembership(ids, folderId, false);
    setBulkSelection(null);
  }

  const updateButtonText =
    updateStatus === "checking"
      ? "Checking..."
      : updateStatus === "downloading"
        ? "Installing..."
        : updateStatus === "available"
          ? `Install ${availableUpdate?.version}`
          : updateStatus === "upToDate"
            ? "You're up to date"
            : updateStatus === "error"
              ? "Try again"
              : "Check for updates";


  return (
    <main 
    className={`app ${
      sidebarCollapsed ? "sidebar-collapsed" : ""
    }`}
  >
      <aside className="sidebar">
        <div className="sidebar-header">
          <h1>JustNotes</h1>

          <button
            className="sidebar-toggle"
            onClick={() =>
              setSidebarCollapsed(!sidebarCollapsed)
            }
          >
            {sidebarCollapsed ? (
              <ChevronRight size={23} strokeWidth={1.8} />
            ) : (
              <ChevronLeft size={23} strokeWidth={1.8} />
            )}
          </button>
        </div>

        <nav className="sidebar-nav">
          <button
            className={`nav-item ${
              filter === "all" ? "active" : ""
            }`}
            onClick={() => changeFilter("all")}
          >
            <Files size={17} strokeWidth={1.8} />
            <span>All notes</span>
          </button>

          <button
            className={`nav-item ${
              filter === "starred" ? "active" : ""
            }`}
            onClick={() => changeFilter("starred")}
          >
            <Star size={17} strokeWidth={1.8} />
            <span>Starred</span>
          </button>

          <button
            className={`nav-item ${
              filter === "trash" ? "active" : ""
            }`}
            onClick={() => changeFilter("trash")}
          >
            <Trash2 size={17} strokeWidth={1.8} />
            <span>Deleted</span>
          </button>
        </nav>

        <div className="folders-section">
          <div className="folders-header">
            <span>Folders</span>
          </div>

          <div className="folders-list">
            {[...folders]
              .sort((a, b) => a.order - b.order)
              .map((folder) => (
                <div
                  key={folder.id}
                  className="folder-item-wrapper"
                >
                  <button
                    className={`folder-item ${
                      filter === "folder" &&
                      selectedFolderId === folder.id
                        ? "active"
                        : ""
                    }`}
                    onClick={() => {
                      changeFolder(folder.id);
                      setActiveFolderMenuId(null);
                    }}
                  >
                    <FolderIcon name={folder.icon} />
                    <span>{folder.name}</span>
                  </button>

                  <button
                    className="folder-menu-button"
                    aria-label={`Options for ${folder.name}`}
                    title="Folder options"
                    onClick={(event) => {
                      event.stopPropagation();

                      const isOpening =
                        activeFolderMenuId !== folder.id;

                      if (isOpening) {
                        const rect =
                          event.currentTarget.getBoundingClientRect();

                        setFolderMenuPosition({
                          top: Math.min(
                            rect.bottom + 4,
                            window.innerHeight - 90
                          ),
                          left: Math.max(8, rect.right - 140),
                        });
                      }

                      setActiveFolderMenuId(
                        isOpening ? folder.id : null
                      );
                    }}
                  >
                    <MoreHorizontal
                      size={16}
                      strokeWidth={1.8}
                    />
                  </button>
                  {activeFolderMenuId === folder.id &&
                    createPortal(
                      <>
                        <button
                          className="folder-actions-dismiss"
                          onClick={closeFolderMenu}
                        />

                        <div
                          className={`folder-actions-menu ${
                            isFolderMenuClosing ? "closing" : ""
                          }`}
                          style={{
                            top: folderMenuPosition.top,
                            left: folderMenuPosition.left,
                          }}
                        >
                          <button
                            onClick={() => openEditFolderModal(folder)}
                          >
                            <Pencil size={12} strokeWidth={1.8} />
                            <span>Rename</span>
                          </button>

                          <button
                            className="danger"
                            onClick={() => deleteFolder(folder.id)}
                          >
                            <Trash2 size={12} strokeWidth={1.8} />
                            <span>Delete</span>
                          </button>
                        </div>
                      </>,
                      document.body
                    )}
                </div>
            ))}
          </div>
        </div>

        <div className="side-bar-footer">
          <button
            className="new-folder-button"
            onClick={openFolderModal}
          >
            <FolderPlus size={17} strokeWidth={1.8} />
            <span>new folder</span>
          </button>

          <button
            className={`settings-button ${
              filter === "settings" ? "active" : ""
            }`}
            onClick={() => changeFilter("settings")}
          >
            <SettingsIcon size={18} strokeWidth={1.8} />
            <span>Settings</span>
          </button>

          <button
            className="new-note-button"
            onClick={createNote}
          >
            <PenLine size={16} strokeWidth={1.8} />
            <span>new note </span>
          </button>
        </div>
      </aside>

      {filter === "settings" ? (
        <section className="settings">
          <div className="settings-container">
            <header className="settings-header">
              <h1>Settings</h1>
              <p>Customize your JustNotes experience.</p>
            </header>

          <div className="settings-group">
            <h2>Appearance</h2>

            <div className="theme-setting">
              <div className="theme-setting-heading">
                <strong>Theme</strong>
                <span>Choose a color palette for JustNotes!</span>
              </div>

              <div className="theme-options">
                <button
                  className={`theme-option dark${
                    theme === "dark" ? " active" : ""
                  }`}
                  onClick={() => setTheme("dark")}
                  aria-pressed={theme === "dark"}
                >
                  <span className="theme-option-colors">
                    <span></span>
                    <span></span>
                    <span></span>
                  </span>

                  <span className="theme-option-name">Dark</span>
                </button>

                <button
                  className={`theme-option light${
                    theme === "light" ? " active" : ""
                  }`}
                  onClick={() => setTheme("light")}
                  aria-pressed={theme === "light"}
                >
                  <span className="theme-option-colors">
                    <span></span>
                    <span></span>
                    <span></span>
                  </span>
                
                  <span className="theme-option-name">Light</span>  
                </button>

                <button
                  className={`theme-option mocha${
                    theme === "mocha" ? " active" : ""
                  }`}
                  onClick={() => setTheme("mocha")}
                  aria-pressed={theme === "mocha"}
                >
                  <span className="theme-option-colors">
                    <span></span>
                    <span></span>
                    <span></span>
                  </span>

                  <span className="theme-option-name">Coffee</span>
                </button>

                <button
                  className={`theme-option nord${
                    theme === "nord" ? " active" : ""
                  }`}
                  onClick={() => setTheme("nord")}
                  aria-pressed={theme === "nord"}
                >
                  <span className="theme-option-colors">
                    <span></span>
                    <span></span>
                    <span></span>
                  </span>

                  <span className="theme-option-name">Nord</span>
                </button>

                <button
                  className={`theme-option blueberry-dark${
                    theme === "blueberry-dark" ? " active" : ""
                  }`}
                  onClick={() => setTheme("blueberry-dark")}
                  aria-pressed={theme === "blueberry-dark"}
                >
                  <span className="theme-option-colors">
                    <span></span>
                    <span></span>
                    <span></span>
                  </span>

                  <span className="theme-option-name">
                    Blueberry Dark
                  </span>
                </button>

                <button
                  className={`theme-option purpleish${
                    theme === "purpleish" ? " active" : ""
                  }`}
                  onClick={() => setTheme("purpleish")}
                  aria-pressed={theme === "purpleish"}
                >
                  <span className="theme-option-colors">
                    <span></span>
                    <span></span>
                    <span></span>
                  </span>

                  <span className="theme-option-name">
                    Purpleish
                  </span>
                </button>

                <button
                  className={`theme-option deep-sea${
                    theme === "deep-sea" ? " active" : ""
                  }`}
                  onClick={() => setTheme("deep-sea")}
                  aria-pressed={theme === "deep-sea"}
                >
                  <span className="theme-option-colors">
                    <span></span>
                    <span></span>
                    <span></span>
                  </span>

                  <span className="theme-option-name">
                    Deep Sea
                  </span>
                </button>

                <button
                  className={`theme-option paper${
                    theme === "paper" ? " active" : ""
                  }`}
                  onClick={() => setTheme("paper")}
                  aria-pressed={theme === "paper"}
                >
                  <span className="theme-option-colors">
                    <span></span>
                    <span></span>
                    <span></span>
                  </span>

                  <span className="theme-option-name">
                    Paper
                  </span>
                </button>
              </div>
              </div>
            </div>
            <div className="settings-group">
              <h2>General</h2>

              <div className="settings-row">
                <div className="settings-row-text">
                  <strong>Confirm permanent deletion</strong>
                  <span>Ask before permanently deleting a note.</span>
                </div>

                <button
                  className={`settings-switch ${
                    confirmPermanentDelete ? "active" : ""
                  }`}
                  onClick={() =>
                    setConfirmPermanentDelete(
                      !confirmPermanentDelete
                    )
                  }
                  role="switch"
                  aria-checked={confirmPermanentDelete}
                >
                  <span className="settings-switch-thumb" />
                </button>
              </div>
            </div>
            <BackupSettings library={{ notes, folders }} onRestore={restoreLibrary} />
            <div className="settings-group settings-about">
              <h2>About</h2>

              <div className="settings-row">
                <div className="settings-row-text">
                  <strong>JustNotes</strong>

                  <span>
                    {updateStatus === "available"
                      ? `Version ${availableUpdate?.version} is available.`
                      : updateStatus === "downloading"
                        ? "installing the update..."
                        : updateStatus === "upToDate"
                          ? "Latest version is already installed!"
                          : updateStatus === "error"
                            ? "Couldn't check for updates :("
                            : `Version ${appVersion}`}
                  </span>
                </div>

                <button
                  className="update-button"
                  onClick={handleUpdate}
                  disabled={
                    updateStatus === "checking" ||
                    updateStatus === "downloading" ||
                    updateStatus === "upToDate"
                  }
                >
                  {updateButtonText}
                </button>
              </div>
            </div>
          </div>
        </section>
      ) : (
        <>

      <section className="notes-list">
        <div className="notes-list-heading">
        <h2>
          {filter === "all"
            ? "Notes"
            : filter === "starred"
              ? "Starred"
                : filter === "trash"
                ? "Trash"
                  :selectedFolder?.name ?? "Folder"}
        </h2>
          <button
            type="button"
            className="notes-bulk-control"
            disabled={!bulkSelection && visibleNotes.length === 0}
            onClick={() => setBulkSelection(bulkSelection ? null : new Set())}
          >
            {bulkSelection ? "Done" : "Select"}
          </button>
        </div>
        <div className="notes-search">
          <Search size={16} aria-hidden="true" />
          <input
            ref={noteSearchInput}
            type="search"
            aria-label="Search notes"
            placeholder="Search notes"
            value={noteSearch}
            onChange={(event) => setNoteSearch(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape" && noteSearch) {
                event.preventDefault();
                event.stopPropagation();
                setNoteSearch("");
              }
            }}
          />
        </div>
        {bulkSelection && (
          <div className="notes-bulk-actions">
            <div className="notes-bulk-row">
              <span role="status">{selectedForBulk.length} selected</span>
              <button
                type="button"
                className="notes-bulk-control"
                disabled={!displayedNotes.length}
                onClick={toggleDisplayedSelection}
              >
                {allDisplayedSelected ? "Clear shown" : "Select shown"}
              </button>
            </div>
            {filter !== "trash" && folders.length > 0 && (
              <form
                className="notes-bulk-row"
                onSubmit={(event) => {
                  event.preventDefault();
                  const folderId = Number(new FormData(event.currentTarget).get("folderId"));
                  if (folders.some((folder) => folder.id === folderId)) {
                    addBulkToFolder(folderId);
                  }
                }}
              >
                <select
                  className="notes-bulk-control"
                  aria-label="Destination folder"
                  name="folderId"
                  defaultValue=""
                  disabled={!selectedForBulk.length}
                  required
                >
                  <option value="" disabled>Add to folder…</option>
                  {[...folders].sort((a, b) => a.order - b.order).map((folder) => (
                    <option key={folder.id} value={folder.id}>{folder.name}</option>
                  ))}
                </select>
                <button type="submit" className="notes-bulk-control" disabled={!selectedForBulk.length}>
                  Add
                </button>
              </form>
            )}
            <button
              type="button"
              className="notes-bulk-control"
              disabled={!selectedForBulk.length}
              onClick={changeBulkTrashStatus}
            >
              {filter === "trash" ? "Restore selected" : "Move selected to Trash"}
            </button>
          </div>
        )}
    <DndContext
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
      modifiers={[restrictToVerticalAxis]}
    >
      <SortableContext
        items={displayedNotes.map((note) => note.id)}
        strategy={verticalListSortingStrategy}
      >
        {displayedNotes.length > 0 ? (
          displayedNotes.map((note) => (
            <SortableNote
              key={note.id}
              note={note}
              selectedNoteId={selectedNoteId}
              filter={filter}
              canReorder={!searchQuery && !bulkSelection}
              bulkChecked={bulkSelection?.has(note.id)}
              isPinned={
                filter === "folder" && selectedFolder
                  ? selectedFolder.pinnedNoteIds?.includes(
                    note.id
                  ) ?? false
                : note.pinned
              }
              onSelect={bulkSelection ? toggleNoteSelection : setSelectedNoteId}
              onTogglePinned={togglePinned}
            />
          ))
        ) : (
          <p className="empty-message" role="status">
            {searchQuery
              ? "No matching notes"
              : filter === "trash"
                ? "Trash is empty"
                : filter === "starred"
                  ? "No starred notes"
                  : "No notes"}
          </p>
        )}
      </SortableContext>
    </DndContext>
  </section>

      <section className="editor">
        {selectedNote ? (
          <>
            <div className="editor-toolbar">
              <div
                className={`save-status ${saveStatus}`}
                role="status"
                aria-live="polite"
              >
                <span>
                  {saveStatus === "saving"
                    ? "Saving..."
                    : saveStatus === "error"
                      ? "Could not save locally"
                      : "Saved locally"}
                </span>

                <FileText size={14} strokeWidth={1.8 } />
              </div>
              {selectedNote.deletedAt !== null ? (
                <>
                  <button
                    className="editor-action-button"
                    onClick={() =>
                      restoreNote(selectedNote.id)
                    }
                    aria-label="Restore note"
                    title="Restore note"
                  >
                    <RotateCcw
                      size={18}
                      strokeWidth={1.8}
                    />
                  </button>

                  <button
                    className="editor-action-button danger"
                    onClick={() =>
                      deleteForever(selectedNote.id)
                    }
                    aria-label="Delete forever"
                    title="Delete forever"
                  >
                    <Trash2
                      size={18}
                      strokeWidth={1.8}
                    />
                  </button>
                </>
              ) : (
                <>
                  {editor && (
                    <button
                      type="button"
                      className="editor-action-button checklist-button"
                      aria-label="Checklist"
                      aria-pressed={isChecklistActive ?? false}
                      title="Checklist"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => editor.chain().focus().toggleTaskList().run()}
                    >
                      <ListChecks size={18} strokeWidth={1.8} />
                    </button>
                  )}
                  <div
                    className="folder-picker-wrapper"
                    ref={folderPickerRef}
                    >
                    <button
                      className={`editor-action-button ${
                        selectedNote.folderIds.length > 0
                          ? "in-folder"
                          : ""
                      }`}
                      onClick={() => {
                        if (isFolderPickerOpen) {
                          closeFolderPicker();
                        } else {
                          setIsFolderPickerClosing(false);
                          setIsFolderPickerOpen(true);
                        }
                      }}
                      aria-label="Choose folders"
                      title="Choose folders"
                    >
                      <Folders size={18} strokeWidth={1.8} />
                    </button>

                    {isFolderPickerOpen && (
                      <>
                        <button
                          className="folder-picker-dismiss"
                          onClick={closeFolderPicker}
                        />

                      <div
                        className={`folder-picker-menu ${
                          isFolderPickerClosing ? "closing" : ""
                        }`}
                      >
                        <div className="folder-picker-title">
                          Add to folders
                        </div>

                        {folders.length > 0 ? (
                          [...folders]
                            .sort((a, b) => a.order - b.order)
                            .map((folder) => {
                              const isSelected =
                                selectedNote.folderIds.includes(folder.id);

                              return (
                                <button
                                  key={folder.id}
                                  className={`folder-picker-item ${
                                    isSelected ? "selected" : ""
                                  }`}
                                  onClick={() =>
                                    toggleNoteFolder(
                                      selectedNote.id,
                                      folder.id
                                    )
                                  }
                                >
                                  <FolderIcon name={folder.icon} />

                                  <span>{folder.name}</span>

                                  <span className="folder-picker-check">
                                    {isSelected && (
                                      <Check
                                        size={15}
                                        strokeWidth={2}
                                      />
                                    )}
                                  </span>
                                </button>
                              );
                            })
                        ) : (
                          <div className="folder-picker-empty">
                            no folders yet
                          </div>
                        )}
                      </div>
                      </>
                    )}
                  </div>

                  <button
                    className={`editor-pin-button ${
                      isSelectedNotePinned
                        ? "pinned"
                        : ""
                    }`}
                    onClick={() =>
                      togglePinned(selectedNote.id)
                    }
                    aria-label={
                      isSelectedNotePinned
                        ? "Unpin note"
                        : "Pin note"
                    }
                    title={
                      isSelectedNotePinned
                        ? "Unpin note"
                        : "Pin note"
                    }
                  >
                    <Pin
                      size={18}
                      strokeWidth={1.8}
                      fill={
                        isSelectedNotePinned
                          ? "currentColor"
                          : "none"
                      }
                    />
                  </button>
                  
                  <button
                    className={`editor-action-button ${
                      selectedNote.starred ? "starred" : ""
                    }`}
                    onClick={() => toggleStarred(selectedNote.id)}
                    aria-label={
                      selectedNote.starred
                        ? "Remove from starred"
                        : "Add to starred"
                    }
                    title={
                      selectedNote.starred
                        ? "Remove from starred"
                        : "Add to starred"
                    }
                  >
                    <Star
                      size={18}
                      strokeWidth={1.8}
                      fill={
                        selectedNote.starred
                          ? "currentColor"
                          : "none"
                      }
                    />
                  </button>

                  <button
                    className="editor-action-button"
                    onClick={() =>
                      moveToTrash(selectedNote.id)
                    }
                    aria-label="Move to trash"
                    title="Move to trash"
                  >
                    <Trash2
                      size={18}
                      strokeWidth={1.8}
                    />
                  </button>
                </>
              )}
            </div>

            <input
              className="note-title"
              value={selectedNote.title}
              onChange={(event) =>
                updateSelectedNote(
                  "title",
                  event.target.value
                )
              }
              placeholder="Untitled"
              aria-label="Note title"
            />

            
              {editor && (
                <BubbleMenu editor={editor}>
                  <div className="format-menu">
                    <button
                      className={editor.isActive("bold") ? "is-active" : ""}
                      onClick={() => 
                        editor.chain().focus().toggleBold().run()
                      }
                    >
                      B
                    </button>
                    <button
                      className={editor.isActive("italic") ? "is-active" : ""}
                      onClick={() =>
                        editor.chain().focus().toggleItalic().run()
                      }
                    >
                      I
                    </button>
                    <button
                      className={editor.isActive("underline") ? "is-active" : ""}
                      onClick={() =>
                        editor.chain().focus().toggleUnderline().run()
                      }
                    >
                      U
                    </button>

                    <button
                      className={editor.isActive("strike") ? "is-active" : ""}
                      onClick={() =>
                        editor.chain().focus().toggleStrike().run()
                      }
                    >
                      S
                    </button>
                  </div>
                </BubbleMenu>
              )}

              <EditorContent
                editor={editor}
                className="note-content"
              />
            </>
          ) : (
            <div className="empty-editor-message">
              <div className="empty-note-preview" aria-hidden="true">
                <span className="empty-note-title-line"></span>
                <span className="empty-note-text-line"></span>
                <span className="empty-note-text-line-short"></span>
                <span className="empty-note-text-line-shorter"></span>
              </div>

              <div className="empty-editor-text">
                <h2>Nothing to see here</h2>
                <p>Select a note from the sidebar or create a new one.</p>
              </div>
            </div>
          )}
        </section>
      </>
      )}

      {isFolderModalOpen && (
        <div
          className={`modal-backdrop ${
            isFolderModalClosing ? "closing" : ""
          }`}
          onClick={closeFolderModal}
        >
          <form
            autoComplete="off"
            className={`folder-modal ${
              isFolderModalClosing ? "closing" : ""
            }`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="folder-modal-title"
            onSubmit={(event) => {
              event.preventDefault();
              createFolder();
            }}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="folder-modal-header">
              <FolderIcon name={selectedFolderIcon} size={20} />

              <div>
                <h2 id="folder-modal-title">
                  {editingFolderId !== null
                    ? "Edit folder"
                    : "Create folder"}
                </h2>
                <p>Give your folder a name and an icon.</p>
              </div>
            </div>

            <div className="folder-name-field">
              <label htmlFor="folder-name">
                Folder name
              </label>

              <input
                id="folder-name"
                autoComplete="off"
                value={folderName}
                maxLength={30}
                autoFocus
                placeholder=""
                onChange={(event) => {
                  setFolderName(event.target.value);
                  setFolderNameError("");
                }}
              />

              {folderNameError && (
                <span className="folder-name-error">
                  {folderNameError}
                </span>
              )}
            </div>

            <div className="folder-icon-field">
              <span>Icon</span>

              <div className="folder-icon-grid">
                {(
                  Object.keys(folderIcons) as FolderIconName[]
                ).map((iconName) => (
                  <button
                    key={iconName}
                    type="button"
                    className={`folder-icon-option ${
                      selectedFolderIcon === iconName
                        ? "active"
                        : ""
                    }`}
                    onClick={() =>
                      setSelectedFolderIcon(iconName)
                    }
                    title={iconName}
                  >
                    <FolderIcon name={iconName} size={19} />
                  </button>
                ))}
              </div>
            </div>

            <div className="folder-modal-actions">
              <button
                type="button"
                className="modal-cancel-button"
                onClick={closeFolderModal}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="modal-create-button"
              >
                {editingFolderId !== null ? "Save" : "Create"}
              </button>
            </div>
          </form>
        </div>
      )}

      {pendingDeleteFolderId !== null && (
        <div
          className={`modal-backdrop ${
            isDeleteFolderModalClosing ? "closing" : ""
          }`}
          onClick={closeDeleteFolderModal}
        >
          <div
            className={`delete-modal ${
              isDeleteFolderModalClosing ? "closing" : ""
            }`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-folder-modal-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="delete-modal-header">
              <div className="delete-modal-icon">
                <Trash2 size={18} strokeWidth={1.8} />
              </div>

              <div>
                <h2 id="delete-folder-modal-title">
                  delete this folder?
                </h2>

                <p>
                  notes inside the folder will not be deleted.
                </p>
              </div>
            </div>

            <div className="delete-modal-actions">
              <button
                className="modal-delete-button"
                onClick={confirmDeleteFolder}
              >
                Delete folder
              </button>

              <button
                className="modal-cancel-button"
                onClick={closeDeleteFolderModal}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

    {pendingDeleteId !== null && (
      <div
        className="modal-backdrop"
        onClick={() => setPendingDeleteId(null)}
      >
        <div
          className="delete-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-modal-title"
          onClick={(event) => event.stopPropagation()}
        >
          <div className="delete-modal-header">
            <div className="delete-modal-icon">
              <Trash2 size={18} strokeWidth={1.8} />
            </div>

            <div>
              <h2 id="delete-modal-title">
                You sure u want delete this note?
              </h2>
              <p>This action <strong>cannot</strong> be undone!</p>
            </div>
          </div>

          <div className="delete-modal-actions">
              <button
              className="modal-delete-button"
              onClick={confirmDeleteForever}
              >
                Delete forever (A long time!)
              </button>

              <button
              className="modal-cancel-button"
              onClick={() => setPendingDeleteId(null)}
              >
                No! Cancel
              </button>

            </div>
          </div>
        </div>
      )}
    </main>
  );
}

export default App;
