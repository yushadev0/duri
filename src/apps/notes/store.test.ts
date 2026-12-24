import { beforeEach, expect, it, vi } from "vitest";

/** The backend's rules (src-tauri/src/apps/notes.rs): an empty body deletes the note. */
const db = vi.hoisted(() => ({ notes: new Map<string, string>(), next: 1 }));

vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: async (cmd: string, { id, body }: { id: string; body: string }) => {
    if (cmd === "note_create") {
      const note = { id: `n${db.next++}`, body };
      db.notes.set(note.id, body);
      return note;
    }
    if (cmd !== "note_update") return null;
    if (!body.trim()) db.notes.delete(id);
    if (!db.notes.has(id)) return null;
    db.notes.set(id, body);
    return { id, body };
  },
}));

import { notesActions } from "./store";

beforeEach(() => db.notes.clear());

it("keeps a note that was cleared and typed again", async () => {
  notesActions.create();
  for (const text of ["first", "", "second", "second, longer"]) {
    notesActions.edit(text);
    await notesActions.flush();
  }
  expect([...db.notes.values()]).toEqual(["second, longer"]);
});
