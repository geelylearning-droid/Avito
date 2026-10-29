import type { ExecutionRecord } from "../../domain/model.js";
import type { ExecutionContext, ExecutionPolicy, MutationExecutor } from "./types.js";
import { evaluateExecutionGate } from "./guardrails.js";

export async function executeSafely(
  executor: MutationExecutor,
  context: ExecutionContext,
  policy: ExecutionPolicy,
): Promise<ExecutionRecord> {
  const gate = evaluateExecutionGate(context, policy);
  if (!gate.allowed) {
    throw new Error(`Execution blocked: ${gate.reasons.join(",")}`);
  }

  const result = await executor.execute(context.plan);
  if (result.result !== "UNCERTAIN") return result;

  // Never blindly retry a mutation after an uncertain response.
  // Reconcile remote state using the immutable plan/idempotency identity first.
  return executor.reconcile(context.plan, result);
}
