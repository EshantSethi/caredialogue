import { useCallback, useEffect, useState } from "react";
import { Welcome } from "./screens/Welcome";
import { Simulation } from "./screens/Simulation";
import { Feedback } from "./screens/Feedback";
import { api, ApiError } from "./lib/api";
import type { FeedbackReport, ScenarioInfo, TranscriptEntry } from "./lib/types";

type View =
  | { name: "welcome" }
  | { name: "simulation"; sessionId: string; opening: TranscriptEntry; key: number }
  | { name: "feedback"; report: FeedbackReport; sessionId: string };

export default function App() {
  const [info, setInfo] = useState<ScenarioInfo | null>(null);
  const [view, setView] = useState<View>({ name: "welcome" });
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    api
      .scenario()
      .then(setInfo)
      .catch(() => setError("Can't reach the CareDialogue server. Make sure it's running, then refresh this page."));
  }, []);

  const start = useCallback(async () => {
    setStarting(true);
    setError(null);
    try {
      const s = await api.createSession();
      setView({ name: "simulation", sessionId: s.sessionId, opening: s.opening, key: Date.now() });
      window.scrollTo(0, 0);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't start a session.");
    } finally {
      setStarting(false);
    }
  }, []);

  /** Ending a session deletes it from the server: nothing is kept afterwards. */
  const discard = (sessionId: string) => void api.reset(sessionId).catch(() => undefined);

  if (view.name === "simulation" && info) {
    return (
      <Simulation
        key={view.key}
        info={info}
        sessionId={view.sessionId}
        opening={view.opening}
        onEnded={(report) => {
          setView({ name: "feedback", report, sessionId: view.sessionId });
          window.scrollTo(0, 0);
        }}
      />
    );
  }
  if (view.name === "feedback") {
    return (
      <Feedback
        report={view.report}
        onRestart={() => {
          discard(view.sessionId);
          void start();
        }}
        onHome={() => {
          discard(view.sessionId);
          setView({ name: "welcome" });
        }}
      />
    );
  }
  return <Welcome info={info} error={error} onStart={start} starting={starting} />;
}
