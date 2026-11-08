import type { ExecutionStore } from "../../infrastructure/db/execution-contracts.js";
import type { AvitoConfig } from "./config.js";
import { AvitoReadOnlyApi } from "./read-only-api.js";
import { AvitoCpxMutationPreflight } from "./cpx-mutation-preflight.js";
import { AvitoCpxReconciliationResolver } from "./cpx-reconciliation-resolver.js";
import { AvitoMutationExecutor } from "./mutation-executor.js";

/** Wire read-side preflight and reconciliation to the same Avito account and persisted plan store. */
export function createAvitoMutationExecutor(input: {
  config: AvitoConfig;
  store: ExecutionStore;
  fetchImpl?: typeof fetch;
  now?: () => string;
}): AvitoMutationExecutor {
  const readApi = new AvitoReadOnlyApi(input.config, input.fetchImpl);
  const now = input.now ?? (() => new Date().toISOString());
  const reconciliationResolver = new AvitoCpxReconciliationResolver(readApi, {
    findActionPlan: async (id) => input.store.findActionPlan ? input.store.findActionPlan(id) : null,
  });
  const cpxMutationPreflight = new AvitoCpxMutationPreflight(readApi, now);
  return new AvitoMutationExecutor({
    config: input.config, fetchImpl: input.fetchImpl, now,
    reconciliationResolver, cpxMutationPreflight,
  });
}
