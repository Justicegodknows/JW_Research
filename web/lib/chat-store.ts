/*
 * Saved chats, kept in the browser's localStorage (one key, JSON).
 *
 * JW_Research has no database, so a chat lives on the device where it was
 * made. Each chat keeps its messages and, per answer, the sources that came
 * with it, so reopening a chat shows the same citations. Writes notify every
 * open tab (the `storage` event) and this tab (a custom event), which is what
 * `useSyncExternalStore` subscribes to.
 */
import type { Source } from "@/components/portal/chat/citation";

export const CHATS_STORAGE_KEY = "jw-research.chats.v1";
const CHANGE_EVENT = "jw-research:chats";
/** Oldest chats beyond this are dropped when saving. */
export const MAX_CHATS = 200;
const TITLE_CHARS = 60;

export type SavedMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt?: string;
  /** Names of documents sent with this question (their text is not kept). */
  attachments?: string[];
};

export type SavedChat = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: SavedMessage[];
  /** Sources of each answer, by assistant message id. */
  sources: Record<string, Source[]>;
};

export type ChatSummary = Pick<SavedChat, "id" | "title" | "updatedAt">;

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** A title from the first question: one line, at most 60 characters. */
export function titleFrom(messages: SavedMessage[]): string {
  const first = messages.find((m) => m.role === "user")?.content ?? "";
  const line = first.replace(/\s+/g, " ").trim();
  if (!line) return "New chat";
  return line.length > TITLE_CHARS ? `${line.slice(0, TITLE_CHARS - 1).trimEnd()}…` : line;
}

function isChat(value: unknown): value is SavedChat {
  const c = value as SavedChat;
  return Boolean(c) && typeof c.id === "string" && typeof c.title === "string" && Array.isArray(c.messages);
}

export function createChatStore(getStorage: () => StorageLike | null, notify: () => void = () => {}) {
  let cacheRaw: string | null | undefined;
  let cacheChats: SavedChat[] = [];
  let cacheSummaries: ChatSummary[] = [];

  function readAll(): SavedChat[] {
    const storage = getStorage();
    if (!storage) return [];
    const raw = storage.getItem(CHATS_STORAGE_KEY);
    if (raw === cacheRaw) return cacheChats;
    let chats: SavedChat[] = [];
    try {
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      chats = Array.isArray(parsed) ? parsed.filter(isChat) : [];
    } catch {
      chats = [];
    }
    chats.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    cacheRaw = raw;
    cacheChats = chats;
    cacheSummaries = chats.map(({ id, title, updatedAt }) => ({ id, title, updatedAt }));
    return chats;
  }

  function writeAll(chats: SavedChat[]): boolean {
    const storage = getStorage();
    if (!storage) return false;
    const sorted = [...chats].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    // Drop the oldest chats if the browser's quota is full, rather than lose the newest.
    for (let keep = Math.min(sorted.length, MAX_CHATS); keep >= 0; keep = keep === 0 ? -1 : Math.floor(keep / 2)) {
      try {
        storage.setItem(CHATS_STORAGE_KEY, JSON.stringify(sorted.slice(0, keep)));
        notify();
        return keep === Math.min(sorted.length, MAX_CHATS);
      } catch {
        // Quota exceeded: try again with fewer chats.
      }
    }
    return false;
  }

  return {
    /** Newest first. The same array is returned until the stored value changes. */
    list(): ChatSummary[] {
      readAll();
      return cacheSummaries;
    },
    get(id: string): SavedChat | null {
      return readAll().find((c) => c.id === id) ?? null;
    },
    /** Creates or replaces a chat; keeps its title if it was renamed. */
    save(chat: Omit<SavedChat, "title" | "createdAt" | "updatedAt"> & { title?: string }): SavedChat | null {
      if (chat.messages.length === 0) return null;
      const chats = readAll();
      const existing = chats.find((c) => c.id === chat.id);
      const now = new Date().toISOString();
      const next: SavedChat = {
        id: chat.id,
        title: chat.title ?? existing?.title ?? titleFrom(chat.messages),
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        messages: chat.messages,
        sources: chat.sources,
      };
      writeAll([next, ...chats.filter((c) => c.id !== chat.id)]);
      return next;
    },
    rename(id: string, title: string): void {
      const trimmed = title.replace(/\s+/g, " ").trim();
      if (!trimmed) return;
      writeAll(readAll().map((c) => (c.id === id ? { ...c, title: trimmed } : c)));
    },
    remove(id: string): void {
      writeAll(readAll().filter((c) => c.id !== id));
    },
  };
}

function browserStorage(): StorageLike | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export const chatStore = createChatStore(browserStorage, () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CHANGE_EVENT));
});

/** For useSyncExternalStore: this tab's writes and other tabs' writes. */
export function subscribeToChats(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === CHATS_STORAGE_KEY) onChange();
  };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

const NO_CHATS: ChatSummary[] = [];
export const getServerChats = (): ChatSummary[] => NO_CHATS;
