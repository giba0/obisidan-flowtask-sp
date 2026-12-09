import { describe, expect, it } from "vitest";
import type { App } from "obsidian";
import { TFile } from "obsidian";
import { CheckboxWatcher } from "../src/watcher";
import type { TransportManager } from "../src/transport/manager";
import type { FlowTask, TaskPatch } from "../src/types";

function setup(content: string) {
  const file = Object.assign(new TFile(), { path: "Note.md", extension: "md", content });
  const patches: Array<{ id: string; patch: TaskPatch }> = [];
  const app = {
    vault: {
      getMarkdownFiles: () => [file],
      read: async () => file.content,
      process: async (_file: TFile, update: (value: string) => string) => { file.content = update(file.content); return file.content; },
    },
    workspace: {
      getActiveFile: () => file,
      activeEditor: { editor: { getCursor: () => ({ line: 0 }), getLine: (line: number) => file.content.split("\n")[line] } },
    },
  } as unknown as App;
  const transport = {
    updateTask: async (id: string, patch: TaskPatch) => { patches.push({ id, patch }); return { id } as FlowTask; },
  } as unknown as TransportManager;
  return { file, patches, watcher: new CheckboxWatcher(app, transport) };
}

function remote(dueDate?: string): FlowTask[] {
  return [{ id: "a1", title: "Review", status: "open", timeSpentMs: 0, dueDate }];
}

describe("due date synchronization between notes and Super Productivity", () => {
  it("writes a date moved in Super Productivity into the note", async () => {
    const { file, watcher } = setup("- [ ] Review #sp 📅 2026-09-20 %%sp-id:a1%%");
    await watcher.syncRemoteCompletions(remote("2026-09-25"), { syncDueDates: true });
    expect(file.content).toBe("- [ ] Review #sp 📅 2026-09-25 %%sp-id:a1%%");
  });

  it("removes the note date when it was cleared in Super Productivity", async () => {
    const { file, watcher } = setup("- [ ] Review #sp 📅 2026-09-20 %%sp-id:a1%%");
    await watcher.syncRemoteCompletions(remote("2026-09-20"), { syncDueDates: true });
    await watcher.syncRemoteCompletions(remote(undefined), { syncDueDates: true });
    expect(file.content).toBe("- [ ] Review #sp %%sp-id:a1%%");
  });

  it("leaves dates alone when the tasks do not come from a live connection", async () => {
    const { file, watcher } = setup("- [ ] Review #sp 📅 2026-09-20 %%sp-id:a1%%");
    await watcher.syncRemoteCompletions(remote(undefined));
    expect(file.content).toBe("- [ ] Review #sp 📅 2026-09-20 %%sp-id:a1%%");
  });

  it("pushes a note edit to Super Productivity and keeps it through a stale poll", async () => {
    const { file, patches, watcher } = setup("- [ ] Review #sp 📅 2026-09-20 %%sp-id:a1%%");
    await watcher.syncRemoteCompletions(remote("2026-09-20"), { syncDueDates: true });
    file.content = "- [ ] Review #sp 📅 2026-09-30 %%sp-id:a1%%";
    await watcher.syncRemoteCompletions(remote("2026-09-20"), { syncDueDates: true });
    expect(file.content).toBe("- [ ] Review #sp 📅 2026-09-30 %%sp-id:a1%%");
    await watcher.syncCurrentLine();
    expect(patches.filter((entry) => "dueDate" in entry.patch)).toEqual([{ id: "a1", patch: { dueDate: "2026-09-30" } }]);
    await watcher.syncRemoteCompletions(remote("2026-09-20"), { syncDueDates: true });
    expect(file.content).toBe("- [ ] Review #sp 📅 2026-09-30 %%sp-id:a1%%");
    await watcher.syncRemoteCompletions(remote("2026-09-30"), { syncDueDates: true });
    await watcher.syncCurrentLine();
    expect(patches.filter((entry) => "dueDate" in entry.patch)).toHaveLength(1);
  });

  it("pushes a removed note date as a cleared due date", async () => {
    const { file, patches, watcher } = setup("- [ ] Review #sp 📅 2026-09-20 %%sp-id:a1%%");
    await watcher.syncRemoteCompletions(remote("2026-09-20"), { syncDueDates: true });
    file.content = "- [ ] Review #sp %%sp-id:a1%%";
    await watcher.syncCurrentLine();
    expect(patches.filter((entry) => "dueDate" in entry.patch)).toEqual([{ id: "a1", patch: { dueDate: null } }]);
  });
});
