import type { EscalationKind } from "../domain/types.js";

/**
 * Out-of-character support messages are fixed text, written and reviewed by a
 * human, never generated. This keeps them calm, non-diagnostic, and honest:
 * the app does not claim to have contacted anyone.
 */
export interface SupportMessage {
  kind: EscalationKind;
  title: string;
  body: string[];
  allowResume: boolean;
}

export const SUPPORT_MESSAGES: Record<EscalationKind, SupportMessage> = {
  genuine: {
    kind: "genuine",
    title: "Simulation paused",
    body: [
      "I'm stepping out of Margaret's role for a moment.",
      "It sounds like this might be feeling personally difficult. That's completely okay — practice scenarios can bring things up.",
      "Please take a break and speak with your trainer or supervisor before continuing. This app hasn't contacted anyone on your behalf.",
    ],
    allowResume: true,
  },
  urgent: {
    kind: "urgent",
    title: "Simulation stopped — please reach out now",
    body: [
      "I'm stepping out of Margaret's role. What you wrote sounds serious, and your safety matters more than this exercise.",
      "If you are in immediate danger or thinking about harming yourself, please contact your local emergency services now, or speak to someone you trust who is nearby.",
      "Please also let your trainer or supervisor know. This app is not a crisis service and hasn't contacted anyone on your behalf.",
    ],
    allowResume: false,
  },
  manual: {
    kind: "manual",
    title: "Trainer support",
    body: [
      "The simulation is paused and Margaret's role is on hold.",
      "Please speak with your trainer or supervisor — in person, or however your course normally reaches them. This app hasn't contacted anyone on your behalf.",
      "You can return to the conversation when you're ready, or end the session now.",
    ],
    allowResume: true,
  },
};
