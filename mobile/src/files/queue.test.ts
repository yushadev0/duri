import type { FileTicket } from "@duri/protocol";
import { expect, it } from "vitest";
import { FileQueue, isForPhotos, overall, type Deps, type Moved } from "./queue";

/** A PC and a phone; `moves` are what each connection comes to, with how far it got. */
function make(moves: { result: Moved; to?: number }[], answers: Record<string, (args: never) => unknown> = {}) {
  const calls: string[] = [];
  const discarded: string[] = [];
  let online = true;
  let have = 0;
  const deps: Deps = {
    call: async (method, args) => {
      calls.push(method);
      if (!online) throw new Error("offline");
      const answer = answers[method];
      if (answer) return answer(args as never);
      return method === "files.open" ? ({ ticket: "t", up: "u", down: "d", offset: have, size: 100 } satisfies FileTicket) : null;
    },
    pc: () => (online ? { host: "pc", port: 1 } : null),
    move: async (f) => {
      const m = moves.shift() ?? { result: "done" };
      if (m.to !== undefined) {
        have = m.to;
        q.progress(f.id, m.to);
      }
      return m.result;
    },
    stop: () => {},
    part: () => ({ uri: "part", have }),
    keep: (_, name) => `kept/${name}`,
    discard: (f) => discarded.push(f.id),
    wait: async () => {},
    changed: () => {},
  };
  const q = new FileQueue(deps);
  return { q, calls, discarded, link: (on: boolean) => (online = on) };
}

const photo = { id: "a", name: "a.jpg", size: 100, uri: "file:///a.jpg" };
const settle = () => new Promise((r) => setTimeout(r, 5));
const fail = (code: string) => () => {
  throw new Error(code);
};

it("goes on after a drop and sends the next file", async () => {
  const t = make([{ result: "lost", to: 40 }, { result: "done" }, { result: "done" }]);
  t.q.send([photo, { ...photo, id: "b" }]);
  await settle();
  expect(t.q.files.map((f) => [f.status, f.done])).toEqual([["done", 100], ["done", 100]]);
  expect(t.calls).toEqual(["files.offer", "files.open", "files.open", "files.open"]);
  expect(t.discarded).toEqual(["a", "b"]);
});

it("waits while there is no link", async () => {
  const t = make([]);
  t.link(false);
  t.q.send([photo]);
  await settle();
  expect(t.q.files[0].status).toBe("waiting");
  t.link(true);
  await t.q.refresh().catch(() => {});
  await settle();
  expect(t.q.files[0].status).toBe("waiting"); // files.list answered null here
});

it("offers again to a Duri that was restarted", async () => {
  let first = true;
  const t = make([{ result: "done" }], {
    "files.open": () => {
      if (first) {
        first = false;
        throw new Error("gone");
      }
      return { ticket: "t", up: "u", down: "d", offset: 0, size: 100 };
    },
  });
  t.q.send([photo]);
  await settle();
  expect(t.calls).toEqual(["files.offer", "files.open", "files.offer", "files.open"]);
  expect(t.q.files[0].status).toBe("done");
});

it("says why it failed", async () => {
  const full = make([], { "files.offer": fail("noSpace") });
  full.q.send([photo, { ...photo, id: "b" }]);
  await settle();
  expect(full.q.files.map((f) => f.error)).toEqual(["noSpace", "noSpace"]);
  expect(full.calls).toEqual(["files.offer"]);

  const dead = make(Array.from({ length: 20 }, () => ({ result: "lost" as const })));
  dead.q.send([photo]);
  await settle();
  expect(dead.q.files[0]).toMatchObject({ status: "failed", error: "lost" });

  const stopped = make([], { "files.open": fail("cancelled") });
  stopped.q.send([photo]);
  await settle();
  expect(stopped.q.files[0].status).toBe("cancelled");
});

it("takes files from the PC and drops those it takes back", async () => {
  let list: unknown[] = [{ id: "x", name: "x.pdf", size: 100, toPc: false }, { id: "mine", name: "m", size: 1, toPc: true }];
  const t = make([{ result: "lost", to: 10 }, { result: "done" }], { "files.list": () => list });
  await t.q.refresh();
  await settle();
  expect(t.q.files).toMatchObject([{ id: "x", status: "done", uri: "kept/x.pdf", toPc: false }]);
  expect(t.discarded).toEqual([]);

  const w = make([], { "files.list": () => list });
  w.q.files = [{ id: "y", name: "y", size: 1, toPc: false, uri: "", done: 0, status: "paused" }];
  list = [];
  await w.q.refresh();
  expect(w.q.files[0].status).toBe("cancelled");
  w.q.dismiss("y");
  expect(w.q.files).toEqual([]);
});

it("cancels for good", async () => {
  const t = make([]);
  t.link(false);
  t.q.send([photo]);
  t.q.cancel("a");
  t.link(true);
  await settle();
  expect(t.q.files[0].status).toBe("cancelled");
  expect(t.calls).toEqual(["files.cancel"]);
});

it("knows photos and how far everything is", () => {
  expect(["a.JPG", "b.heic", "c.mov", "d.pdf", "jpg"].map(isForPhotos)).toEqual([true, true, true, false, false]);
  expect(overall([])).toBeNull();
  const f = { ...photo, toPc: true };
  expect(overall([{ ...f, done: 100, status: "done" }, { ...f, done: 50, status: "running" }, { ...f, done: 0, status: "waiting" }])).toBe(0.25);
});
