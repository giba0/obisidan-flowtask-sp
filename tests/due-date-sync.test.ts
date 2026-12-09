import { describe, expect, it } from "vitest";
import { collectRemoteDueDates, readLineDueDate, remoteDueDay, resolveRemoteDueDate, writeLineDueDate } from "../src/domain/due-date-sync";
import type { FlowTask } from "../src/types";

function task(fields: Partial<FlowTask>): FlowTask {
  return { id: "t1", title: "Task", status: "open", timeSpentMs: 0, ...fields };
}

describe("reading the due date of a note line", () => {
  it("reads Obsidian Tasks and explicit @ dates", () => {
    expect(readLineDueDate("- [ ] Review #sp 📅 2026-09-20 %%sp-id:a1%%")).toBe("2026-09-20");
    expect(readLineDueDate("- [ ] Review #sp ⏳ 2026/9/5 %%sp-id:a1%%")).toBe("2026-09-05");
    expect(readLineDueDate("- [ ] Review #sp @2026-09-21 %%sp-id:a1%%")).toBe("2026-09-21");
  });

  it("lets an explicit @ date win over the emoji date like the import parser", () => {
    expect(readLineDueDate("- [ ] Review 📅 2026-09-20 @2026-09-22")).toBe("2026-09-22");
  });

  it("ignores relative tokens and lines without a date", () => {
    expect(readLineDueDate("- [ ] Review #sp @tomorrow %%sp-id:a1%%")).toBeNull();
    expect(readLineDueDate("- [ ] Review #sp %%sp-id:a1%%")).toBeNull();
  });
});

describe("writing the due date into a note line", () => {
  it("replaces an existing date and keeps its marker style", () => {
    expect(writeLineDueDate("- [ ] Review #sp 📅 2026-09-20 %%sp-id:a1%%", "2026-10-01")).toBe("- [ ] Review #sp 📅 2026-10-01 %%sp-id:a1%%");
    expect(writeLineDueDate("- [ ] Review #sp @2026-09-20 %%sp-id:a1%%", "2026-10-01")).toBe("- [ ] Review #sp @2026-10-01 %%sp-id:a1%%");
    expect(writeLineDueDate("- [ ] Review ⏳ 2026-09-20", "2026-10-01")).toBe("- [ ] Review ⏳ 2026-10-01");
  });

  it("adds an Obsidian Tasks date before the identity marker", () => {
    expect(writeLineDueDate("- [ ] Review #sp %%sp-id:a1%%", "2026-10-01")).toBe("- [ ] Review #sp 📅 2026-10-01 %%sp-id:a1%%");
    expect(writeLineDueDate("  - [ ] Child <!--sp-id:c1-->", "2026-10-01")).toBe("  - [ ] Child 📅 2026-10-01 <!--sp-id:c1-->");
    expect(writeLineDueDate("- [ ] Review #sp @tomorrow", "2026-10-01")).toBe("- [ ] Review #sp @tomorrow 📅 2026-10-01");
  });

  it("removes every explicit date when the remote date is cleared", () => {
    expect(writeLineDueDate("- [ ] Review #sp 📅 2026-09-20 %%sp-id:a1%%", null)).toBe("- [ ] Review #sp %%sp-id:a1%%");
    expect(writeLineDueDate("- [ ] 📅 2026-09-20 Review @2026-09-20", null)).toBe("- [ ] Review");
    expect(writeLineDueDate("- [ ] Review #sp %%sp-id:a1%%", null)).toBe("- [ ] Review #sp %%sp-id:a1%%");
  });

  it("round-trips a written date", () => {
    const line = writeLineDueDate("- [ ] Review #sp %%sp-id:a1%%", "2026-12-24");
    expect(readLineDueDate(line)).toBe("2026-12-24");
  });
});

describe("remote due dates", () => {
  const context = { timeZone: "Europe/Berlin" };

  it("keeps date-only values and converts timed values to the local day", () => {
    expect(remoteDueDay(task({ dueDate: "2026-09-20" }), context)).toBe("2026-09-20");
    expect(remoteDueDay(task({ dueDate: "2026-09-20T23:30:00.000Z" }), context)).toBe("2026-09-21");
    expect(remoteDueDay(task({ dueDate: String(Date.UTC(2026, 8, 20, 22, 30)) }), context)).toBe("2026-09-21");
  });

  it("treats a missing date as no date and an unreadable one as unknown", () => {
    expect(remoteDueDay(task({}), context)).toBeNull();
    expect(remoteDueDay(task({ dueDate: "someday" }), context)).toBeUndefined();
  });

  it("collects dates only for open tasks with a readable value", () => {
    const dates = collectRemoteDueDates([
      task({ id: "open", dueDate: "2026-09-20" }),
      task({ id: "undated" }),
      task({ id: "done", status: "done", dueDate: "2026-09-20" }),
      task({ id: "archived", status: "archived" }),
      task({ id: "unknown", dueDate: "someday" }),
    ], context);
    expect([...dates.entries()]).toEqual([["open", "2026-09-20"], ["undated", null]]);
  });
});

describe("resolving the remote due date against the note", () => {
  it("does nothing when note and remote agree", () => {
    expect(resolveRemoteDueDate("2026-09-20", "2026-09-20", undefined)).toEqual({ kind: "in-sync", date: "2026-09-20" });
    expect(resolveRemoteDueDate(null, null, "2026-09-20")).toEqual({ kind: "in-sync", date: null });
  });

  it("lets Super Productivity win when no synchronized state is known yet", () => {
    expect(resolveRemoteDueDate("2026-09-20", "2026-09-25", undefined)).toEqual({ kind: "write-note", date: "2026-09-25" });
  });

  it("writes a date that was moved or cleared in Super Productivity", () => {
    expect(resolveRemoteDueDate("2026-09-20", "2026-09-25", "2026-09-20")).toEqual({ kind: "write-note", date: "2026-09-25" });
    expect(resolveRemoteDueDate("2026-09-20", null, "2026-09-20")).toEqual({ kind: "write-note", date: null });
  });

  it("keeps a local edit that has not reached Super Productivity yet", () => {
    expect(resolveRemoteDueDate("2026-09-30", "2026-09-20", "2026-09-20")).toEqual({ kind: "keep-local" });
  });

  it("ignores a stale poll that still returns the value before a pushed note edit", () => {
    expect(resolveRemoteDueDate("2026-09-30", "2026-09-20", "2026-09-30", "2026-09-20")).toEqual({ kind: "keep-local" });
    expect(resolveRemoteDueDate("2026-09-30", "2026-10-05", "2026-09-30", "2026-09-20")).toEqual({ kind: "write-note", date: "2026-10-05" });
  });
});
