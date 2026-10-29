import type { LeadEvent, Listing, PlatformMetricWindow, Property } from "../../domain/model.js";
import { buildPortfolioDecisions, type PortfolioDecisionResult } from "../decisions/portfolio-decisions.js";
import { buildWorkQueue, type WorkQueueItem } from "./work-queue.js";
import { transitionCycle, type WorkCycle } from "./work-cycle.js";

export interface AgentWorkPlan {
  cycle: WorkCycle;
  portfolio: PortfolioDecisionResult;
  queue: WorkQueueItem[];
}

export function buildAgentWorkPlan(input: {
  cycleId: string;
  listings: readonly Listing[];
  properties: readonly Property[];
  windows: readonly PlatformMetricWindow[];
  leads: readonly LeadEvent[];
  now: string;
  policyVersion?: string;
}): AgentWorkPlan {
  const portfolio = buildPortfolioDecisions({
    listings: input.listings,
    properties: input.properties,
    windows: input.windows,
    leads: input.leads,
    createdAt: input.now,
    policyVersion: input.policyVersion,
  });
  const queue = buildWorkQueue(portfolio.decisions);

  let cycle: WorkCycle = {
    id: input.cycleId,
    state: "OBSERVE",
    updatedAt: input.now,
  };
  cycle = transitionCycle(cycle, "ANALYZE", input.now, "portfolio observed");
  cycle = transitionCycle(cycle, "DECIDE", input.now, "decisions=" + portfolio.decisions.length);
  cycle = transitionCycle(
    cycle,
    "PREFLIGHT",
    input.now,
    queue.length === 0 ? "no actionable decisions" : "queued=" + queue.length,
  );

  return { cycle, portfolio, queue };
}
