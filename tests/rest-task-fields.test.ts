import { describe, expect, it } from "vitest";
import type { RequestUrlParam, RequestUrlResponse } from "obsidian";
import { RestTransport } from "../src/transport/rest";

function response(json: unknown): RequestUrlResponse { return { status: 200, headers: {}, json, text: JSON.stringify(json) } as RequestUrlResponse; }

describe("Super Productivity task fields", () => {
  it("maps FlowTask dates and estimates to the Local REST API contract", async () => {
    let request!: RequestUrlParam;
    const transport = new RestTransport("http://127.0.0.1:3876", "token", { request: async (value) => { request = value; return response({ ok: true, data: { id: "1", title: "Planejada", dueDay: "2026-09-20", timeEstimate: 1800 } }); } });
    await transport.createTask({ title: "Planejada", dueDate: "2026-09-20", estimateMinutes: 30 });
    const body = JSON.parse(String(request.body ?? "{}")) as Record<string, unknown>;
    expect(body).toMatchObject({ dueDay: "2026-09-20", timeEstimate: 1_800_000 });
    expect(body).not.toHaveProperty("dueDate");
    expect(body).not.toHaveProperty("estimate");
  });

  it("maps completion status to isDone", async () => {
    let request!: RequestUrlParam;
    const transport = new RestTransport("http://127.0.0.1:3876", "token", { request: async (value) => { request = value; return response({ ok: true, data: { id: "1", title: "Concluída", isDone: true } }); } });
    await transport.updateTask("1", { status: "done" });
    const body = JSON.parse(String(request.body ?? "{}")) as Record<string, unknown>;
    expect(body).toMatchObject({ isDone: true });
    expect(body).not.toHaveProperty("status");
  });

  it("maps a moved and a cleared due date to dueDay", async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const transport = new RestTransport("http://127.0.0.1:3876", "token", { request: async (value) => { bodies.push(JSON.parse(String(value.body ?? "{}")) as Record<string, unknown>); return response({ ok: true, data: { id: "1", title: "Task" } }); } });
    await transport.updateTask("1", { dueDate: "2026-10-01" });
    await transport.updateTask("1", { dueDate: null });
    expect(bodies).toEqual([{ dueDay: "2026-10-01" }, { dueDay: null }]);
  });

  it("uses the task-control endpoints for current task and pause", async () => {
    const requests: RequestUrlParam[] = [];
    const transport = new RestTransport("http://127.0.0.1:3876", "token", { request: async (value) => { requests.push(value); return response({ ok: true, data: null }); } });
    await transport.currentTask();
    await transport.stopTask();
    expect(requests.map((request) => `${request.method} ${request.url}`)).toEqual([
      "GET http://127.0.0.1:3876/task-control/current",
      "POST http://127.0.0.1:3876/task-control/stop",
    ]);
  });

  it("creates a subtask with parentId and omits inherited project and tags", async () => {
    let request!: RequestUrlParam;
    const transport = new RestTransport("http://127.0.0.1:3876", "token", { request: async (value) => { request = value; return response({ ok: true, data: { id: "child", title: "Child" } }); } });
    await transport.createTask({ title: "Child", parentId: "parent-1", projectId: "project-1", tagIds: ["tag-1"] });
    const body = JSON.parse(String(request.body ?? "{}")) as Record<string, unknown>;
    expect(body).toMatchObject({ title: "Child", parentId: "parent-1" });
    expect(body).not.toHaveProperty("projectId");
    expect(body).not.toHaveProperty("tagIds");
  });
});
