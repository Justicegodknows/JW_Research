import { CHATS_STORAGE_KEY, MAX_CHATS, createChatStore, titleFrom, type SavedMessage } from "../chat-store";

function memoryStorage(limitChars = Infinity) {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (v.length > limitChars) throw new Error("QuotaExceededError");
      data.set(k, v);
    },
    removeItem: (k: string) => void data.delete(k),
  };
}

const q = (content: string, id = "u1"): SavedMessage => ({ id, role: "user", content });
const a = (content: string, id = "a1"): SavedMessage => ({ id, role: "assistant", content });

describe("titleFrom", () => {
  it("uses the first question on one line, shortened to 60 characters", () => {
    expect(titleFrom([q("  What is\n the Memorial?  ")])).toBe("What is the Memorial?");
    const long = titleFrom([q("x".repeat(80))]);
    expect(long).toHaveLength(60);
    expect(long.endsWith("…")).toBe(true);
    expect(titleFrom([a("only an answer")])).toBe("New chat");
  });
});

describe("chat store", () => {
  it("saves, lists newest first, and reopens a chat with its sources", () => {
    const storage = memoryStorage();
    let notified = 0;
    const store = createChatStore(() => storage, () => (notified += 1));
    const sources = { a1: [{ n: 1, title: "T", publication: "P", url: "https://www.jw.org/en/x" }] };

    store.save({ id: "c1", messages: [q("First?"), a("One [1]")], sources });
    store.save({ id: "c2", messages: [q("Second?")], sources: {} });

    expect(store.list().map((c) => c.id)).toEqual(["c2", "c1"]);
    expect(store.get("c1")?.sources).toEqual(sources);
    expect(store.get("c1")?.title).toBe("First?");
    expect(notified).toBe(2);
  });

  it("keeps a renamed title when the chat is saved again", () => {
    const storage = memoryStorage();
    const store = createChatStore(() => storage);
    store.save({ id: "c1", messages: [q("Question?")], sources: {} });
    store.rename("c1", "  My  study  ");
    store.save({ id: "c1", messages: [q("Question?"), a("Answer")], sources: {} });
    expect(store.get("c1")?.title).toBe("My study");
    expect(store.get("c1")?.messages).toHaveLength(2);
  });

  it("ignores a blank rename, deletes, and skips empty chats", () => {
    const storage = memoryStorage();
    const store = createChatStore(() => storage);
    store.save({ id: "c1", messages: [q("Question?")], sources: {} });
    store.rename("c1", "   ");
    expect(store.get("c1")?.title).toBe("Question?");
    expect(store.save({ id: "c2", messages: [], sources: {} })).toBeNull();
    store.remove("c1");
    expect(store.list()).toEqual([]);
  });

  it("returns the same list until something changes", () => {
    const storage = memoryStorage();
    const store = createChatStore(() => storage);
    store.save({ id: "c1", messages: [q("Q")], sources: {} });
    expect(store.list()).toBe(store.list());
  });

  it("survives a corrupt value and keeps only the newest chats", () => {
    const storage = memoryStorage();
    storage.data.set(CHATS_STORAGE_KEY, "{not json");
    const store = createChatStore(() => storage);
    expect(store.list()).toEqual([]);
    for (let i = 0; i < MAX_CHATS + 5; i += 1) store.save({ id: `c${i}`, messages: [q(`Q${i}`)], sources: {} });
    expect(store.list()).toHaveLength(MAX_CHATS);
    expect(store.list()[0].id).toBe(`c${MAX_CHATS + 4}`);
  });

  it("drops the oldest chats when the browser's storage is full", () => {
    const storage = memoryStorage(2_000);
    const store = createChatStore(() => storage);
    for (let i = 0; i < 30; i += 1) store.save({ id: `c${i}`, messages: [q(`Question ${i} ${"x".repeat(40)}`)], sources: {} });
    const ids = store.list().map((c) => c.id);
    expect(ids.length).toBeGreaterThan(0);
    expect(ids[0]).toBe("c29");
  });

  it("does nothing without storage (server render)", () => {
    const store = createChatStore(() => null);
    expect(store.list()).toEqual([]);
    expect(store.get("x")).toBeNull();
  });
});
