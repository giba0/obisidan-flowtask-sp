import type { FlowTask } from "../types";
import { resolveDateToken, toLocalIsoDate, type DateContext } from "./date";

const DATE_VALUE = String.raw`\d{4}[-/.]\d{1,2}[-/.]\d{1,2}`;
const EXPLICIT_DATE_RE = new RegExp(String.raw`(\s*)(?:(📅|⏳)\s*|@)(${DATE_VALUE})(?![\d/.-])`, "gu");
const MARKER_WITH_SPACE_RE = /\s*(?:<!--\s*sp-id:|%%\s*sp-id:)[\w-]+(?:\s*-->|%%)/i;

export type RemoteDueDateAction =
  | { kind: "in-sync"; date: string | null }
  | { kind: "write-note"; date: string | null }
  | { kind: "keep-local" };

export function readLineDueDate(line: string): string | null {
  let emojiDate: string | undefined;
  let atDate: string | undefined;
  for (const match of line.matchAll(EXPLICIT_DATE_RE)) {
    const value = resolveDateToken(match[3]);
    if (!value) continue;
    if (match[2]) emojiDate ??= value;
    else atDate = value;
  }
  return atDate ?? emojiDate ?? null;
}

export function writeLineDueDate(line: string, date: string | null): string {
  if (date === null) return line.replace(EXPLICIT_DATE_RE, "");
  if (line.search(EXPLICIT_DATE_RE) !== -1) {
    return line.replace(EXPLICIT_DATE_RE, (_token, space: string, emoji?: string) => `${space}${emoji ? `${emoji} ` : "@"}${date}`);
  }
  const marker = line.match(MARKER_WITH_SPACE_RE);
  if (marker?.index === undefined) return `${line.trimEnd()} 📅 ${date}`;
  return `${line.slice(0, marker.index).trimEnd()} 📅 ${date}${line.slice(marker.index)}`;
}

export function remoteDueDay(task: FlowTask, context: DateContext = {}): string | null | undefined {
  const value = task.dueDate?.trim();
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const instant = /^\d+$/.test(value) ? new Date(Number(value)) : /^\d{4}-\d{2}-\d{2}T/.test(value) ? new Date(value) : undefined;
  if (!instant || Number.isNaN(instant.getTime())) return undefined;
  return toLocalIsoDate(instant, context);
}

export function collectRemoteDueDates(tasks: FlowTask[], context: DateContext = {}): Map<string, string | null> {
  const result = new Map<string, string | null>();
  for (const task of tasks) {
    if (task.status !== "open") continue;
    const date = remoteDueDay(task, context);
    if (date !== undefined) result.set(task.id, date);
  }
  return result;
}

export function resolveRemoteDueDate(note: string | null, remote: string | null, baseline: string | null | undefined, superseded?: string | null): RemoteDueDateAction {
  if (note === remote) return { kind: "in-sync", date: remote };
  if (superseded !== undefined && remote === superseded) return { kind: "keep-local" };
  if (baseline === undefined || remote !== baseline) return { kind: "write-note", date: remote };
  return { kind: "keep-local" };
}
