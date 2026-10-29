export type DailyAgentRunOutcome = "SUCCEEDED" | "FAILED";

export function classifyDailyAgentRunOutcome(input: { analyzed: number; failed: number }): DailyAgentRunOutcome {
  return input.failed > 0 && input.analyzed === 0 ? "FAILED" : "SUCCEEDED";
}
