import DOMPurify from "dompurify";

const folderIcons = [
  "folder", "briefcase", "graduation", "lightbulb", "tasks",
  "calendar", "book", "code", "heart", "plane",
] as const;

export type FolderIconName = (typeof folderIcons)[number];

export type Note = {
  id: number;
  title: string;
  content: string;
  pinned: boolean;
  starred: boolean;
  deletedAt: number | null;
  order: number;
  updatedAt: number;
  folderIds: number[];
};

export type NoteFolder = {
  id: number;
  name: string;
  icon: FolderIconName;
  order: number;
  noteOrder: number[];
  pinnedNoteIds: number[];
};

export type Library = {
  notes: Note[];
  folders: NoteFolder[];
};

const format = "justnotes-backup";
const version = 1;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isId(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function isIdList(value: unknown): value is number[] {
  return Array.isArray(value) && value.every(isId);
}

function isOrder(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isTimestamp(value: unknown): value is number {
  return isOrder(value) && value <= 8_640_000_000_000_000;
}

function isNote(value: unknown): value is Note {
  return isRecord(value) &&
    isId(value.id) &&
    typeof value.title === "string" &&
    typeof value.content === "string" &&
    typeof value.pinned === "boolean" &&
    typeof value.starred === "boolean" &&
    (value.deletedAt === null || isTimestamp(value.deletedAt)) &&
    isOrder(value.order) &&
    isTimestamp(value.updatedAt) &&
    isIdList(value.folderIds);
}

function isFolder(value: unknown): value is NoteFolder {
  return isRecord(value) &&
    isId(value.id) &&
    typeof value.name === "string" &&
    folderIcons.some((icon) => icon === value.icon) &&
    isOrder(value.order) &&
    isIdList(value.noteOrder) &&
    isIdList(value.pinnedNoteIds);
}

function hasUniqueIds(items: { id: number }[]): boolean {
  return new Set(items.map((item) => item.id)).size === items.length;
}

export function encodeBackup({ notes, folders }: Library): string {
  return JSON.stringify({ format, version, notes, folders });
}

export function decodeBackup(text: string): Library {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("This file is not a valid JustNotes backup.");
  }

  if (!isRecord(data) || data.format !== format) {
    throw new Error("This file is not a JustNotes backup.");
  }
  if (data.version !== version) {
    throw new Error("This JustNotes backup version is not supported.");
  }
  if (
    !Array.isArray(data.notes) || !data.notes.every(isNote) ||
    !Array.isArray(data.folders) || !data.folders.every(isFolder) ||
    !hasUniqueIds(data.notes) || !hasUniqueIds(data.folders)
  ) {
    throw new Error("This backup contains invalid note or folder data.");
  }

  return { notes: data.notes, folders: data.folders };
}

export function readBackup(text: string): Library {
  const { notes, folders } = decodeBackup(text);
  return {
    notes: notes.map((note) => ({
      ...note,
      content: DOMPurify.sanitize(note.content, {
        ALLOWED_TAGS: [
          "p", "div", "span", "br", "strong", "b", "em", "i", "u", "s", "del",
          "strike", "code", "pre", "blockquote", "ul", "ol", "li", "hr", "a",
          "h1", "h2", "h3", "h4", "h5", "h6",
        ],
        ALLOWED_ATTR: ["href", "rel", "target", "start", "class", "data-type", "data-checked"],
        ALLOW_DATA_ATTR: false,
        ALLOW_ARIA_ATTR: false,
      }),
    })),
    folders,
  };
}
