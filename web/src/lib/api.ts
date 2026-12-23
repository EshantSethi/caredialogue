import type { FeedbackReport, ScenarioInfo, SupportMessage, TranscriptEntry, TurnResponse } from "./types";

export class ApiError extends Error {
  constructor(
    public readonly kind: "network" | "timeout" | "http",
    public readonly code: string,
    message: string,
    public readonly status = 0,
  ) {
    super(message);
  }
  get retryable() {
    return this.kind !== "http" || this.status === 503 || this.status === 429;
  }
}

async function call<T>(path: string, init: RequestInit = {}, timeoutMs = 25_000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const external = init.signal;
  external?.addEventListener("abort", () => controller.abort());
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      ...init,
      signal: controller.signal,
      headers: { "content-type": "application/json", ...(init.headers ?? {}) },
    });
  } catch {
    if (external?.aborted) throw new ApiError("network", "aborted", "Request cancelled.");
    if (controller.signal.aborted) throw new ApiError("timeout", "timeout", "Margaret is taking too long to respond. Please try again.");
    throw new ApiError("network", "offline", "Can't reach CareDialogue. Check your connection and try again.");
  } finally {
    clearTimeout(timer);
  }
  const body = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
  if (!res.ok) throw new ApiError("http", body.error ?? "error", body.message ?? "Something went wrong.", res.status);
  return body as T;
}

const post = <T>(path: string, body?: unknown, signal?: AbortSignal) =>
  call<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body), signal });

export const api = {
  scenario: () => call<ScenarioInfo>("/scenario"),
  createSession: () => post<{ sessionId: string; opening: TranscriptEntry; mode: ScenarioInfo["mode"] }>("/sessions"),
  turn: (id: string, text: string, inputMode: "voice" | "text", clientTurnId: string, signal?: AbortSignal) =>
    post<TurnResponse>(`/sessions/${id}/turns`, { text, inputMode, clientTurnId }, signal),
  support: (id: string) => post<{ support: SupportMessage; status: string }>(`/sessions/${id}/support`),
  resume: (id: string) => post<{ status: string }>(`/sessions/${id}/resume`),
  end: (id: string) => post<FeedbackReport>(`/sessions/${id}/end`, undefined),
  reset: (id: string) => call<{ deleted: boolean }>(`/sessions/${id}`, { method: "DELETE" }),
};

export const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
