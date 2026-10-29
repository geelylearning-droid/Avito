import type { ExecutionRecord } from "../../domain/model.js";
import { MutationUncertainError } from "./types.js";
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
  if(!["SUCCEEDED","FAILED","CANCELLED","UNCERTAIN","IN_PROGRESS"].includes(result.result)) {
    throw new Error("Mutation executor returned invalid result");
  }
  if(result.actionPlanId!==context.plan.id) throw new Error("Mutation executor returned mismatched action plan");
  if(result.result !== "UNCERTAIN") return result;

  // Never blindly retry a mutation after an uncertain response.
  // Reconcile remote state using the immutable plan/idempotency identity first.
  try {
    const reconciled=await executor.reconcile(context.plan, result);
    if(!["SUCCEEDED","FAILED","CANCELLED","UNCERTAIN","IN_PROGRESS"].includes(reconciled.result)) throw new Error("Mutation reconciliation returned invalid result");
    if(reconciled.actionPlanId!==context.plan.id) throw new Error("Mutation reconciliation returned mismatched action plan");
    return reconciled;
  } catch (error) {
    throw new MutationUncertainError(
      error instanceof Error ? `Uncertain mutation reconciliation failed: ${error.message}` : "Uncertain mutation reconciliation failed",
      { cause: error },
    );
  }
}
