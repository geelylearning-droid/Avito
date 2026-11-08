import type { ActionPlan, ExecutionRecord } from "../../domain/model.js";
import { requireExecutableOperation, AVITO_OPERATIONS } from "./operation-registry.js";
import { AvitoOAuthClient } from "./oauth.js";
import { AvitoIntegrationError } from "./types.js";
import type { AvitoConfig } from "./config.js";
import type { RemoteExecutionResolver } from "../../application/execution/reconcile-uncertain.js";

export interface AvitoMutationExecutorOptions {
  config: AvitoConfig;
  fetchImpl?: typeof fetch;
  now?: () => string;
  reconciliationResolver?: RemoteExecutionResolver;
}

/**
 * Contract-gated Avito mutation adapter.
 *
 * It intentionally does not enable an operation by itself. The operation must
 * first be marked executable in the registry after the exact official request
 * contract has been audited. This prevents "known path" from becoming
 * accidental production write access.
 */
export class AvitoMutationExecutor {
  private readonly oauth: AvitoOAuthClient;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => string;
  private readonly reconciliationResolver?: RemoteExecutionResolver;

  constructor(options: AvitoMutationExecutorOptions) {
    this.oauth = new AvitoOAuthClient(options.config, options.fetchImpl ?? fetch);
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.config = options.config;
    this.now = options.now ?? (() => new Date().toISOString());
    this.reconciliationResolver = options.reconciliationResolver;
  }

  private readonly config: AvitoConfig;

  async execute(plan: ActionPlan): Promise<ExecutionRecord> {
    const operation = operationFor(plan);
    requireExecutableOperation(operation);

    const itemId = plan.target.itemId?.trim();
    if (!itemId) throw new AvitoIntegrationError("Missing Avito item id", "CONTRACT");
    if (!plan.idempotencyKey?.trim()) throw new AvitoIntegrationError("Missing mutation idempotency key", "CONTRACT");

    const token = await this.oauth.accessToken(false);
    let response: Response;
    try {
      response = await this.fetchImpl(this.config.baseUrl + operation.path!.replace("{item_id}", encodeURIComponent(itemId)), {
        method: operation.method,
        headers: {
          authorization: "Bearer " + token,
          accept: "application/json",
          "content-type": "application/json",
          "x-idempotency-key": plan.idempotencyKey,
        },
        body: JSON.stringify(requestPayload(plan)),
        signal: AbortSignal.timeout(this.config.timeoutMs),
      });
    } catch (error) {
      return {
        id: "",
        actionPlanId: plan.id,
        result: "UNCERTAIN",
        startedAt: this.now(),
        sanitizedError: error instanceof Error ? error.message : "Avito mutation network failure",
      };
    }

    if (response.status === 401) {
      this.oauth.invalidate();
      return {
        id: "",
        actionPlanId: plan.id,
        result: "UNCERTAIN",
        startedAt: this.now(),
        sanitizedError: "Avito mutation authorization expired; reconcile before retry",
      };
    }

    if (response.ok) {
      // HTTP acceptance is not proof that the requested promotion state is active.
      // Keep the financial reservation held until a read-side resolver confirms
      // the exact target state (including the absence of the opposite strategy).
      return {
        id: "",
        actionPlanId: plan.id,
        result: "UNCERTAIN",
        startedAt: this.now(),
        externalCorrelationId: response.headers.get("x-request-id") ?? undefined,
        sanitizedError: "Avito accepted the mutation; exact remote state reconciliation is required",
      };
    }

    const retryable = response.status === 408 || response.status === 429 || response.status >= 500;
    return {
      id: "",
      actionPlanId: plan.id,
      result: retryable ? "UNCERTAIN" : "FAILED",
      startedAt: this.now(),
      completedAt: retryable ? undefined : this.now(),
      sanitizedError: "Avito mutation failed with HTTP " + response.status,
    };
  }

  async reconcile(plan: ActionPlan, previous: ExecutionRecord): Promise<ExecutionRecord> {
    operationFor(plan);
    if (previous.actionPlanId !== plan.id || !previous.id.trim()) {
      throw new AvitoIntegrationError("Mutation reconciliation identity mismatch", "CONTRACT");
    }
    if (previous.result !== "UNCERTAIN" && previous.result !== "IN_PROGRESS") {
      throw new AvitoIntegrationError("Only uncertain or in-progress mutations may be reconciled", "CONTRACT");
    }
    if (!this.reconciliationResolver) {
      return {
        ...previous,
        result: "UNCERTAIN",
        sanitizedError: "Read-side reconciliation resolver is not configured; financial reservation must remain held",
      };
    }

    let state: "SUCCEEDED" | "FAILED" | "UNKNOWN";
    try {
      state = await this.reconciliationResolver.resolve({
        actionPlanId: plan.id,
        executionRecord: previous,
      });
    } catch {
      state = "UNKNOWN";
    }
    if (state === "UNKNOWN") {
      return {
        ...previous,
        result: "UNCERTAIN",
        sanitizedError: "Remote mutation state is not yet proven; reconcile again before retry",
      };
    }
    if (state !== "SUCCEEDED" && state !== "FAILED") {
      return {
        ...previous,
        result: "UNCERTAIN",
        sanitizedError: "Read-side resolver returned an invalid state; financial reservation remains held",
      };
    }

    const reconciledAt = this.now();
    const startedMs = Date.parse(previous.startedAt);
    const reconciledMs = Date.parse(reconciledAt);
    if (!Number.isFinite(startedMs) || !Number.isFinite(reconciledMs) || reconciledMs < startedMs) {
      throw new AvitoIntegrationError("Invalid mutation reconciliation timestamp", "CONTRACT");
    }
    return {
      ...previous,
      result: state,
      completedAt: reconciledAt,
      reconciledAt,
      sanitizedError: undefined,
    };
  }
}

function operationFor(plan: ActionPlan) {
  switch (plan.actionType) {
    case "AVITO_UPDATE_PRICE":
      return AVITO_OPERATIONS.updatePrice;
    case "CPX_SET_MANUAL":
      return AVITO_OPERATIONS.cpxSetManual;
    case "CPX_SET_AUTO":
      return AVITO_OPERATIONS.cpxSetAuto;
    case "CPX_REMOVE":
      return AVITO_OPERATIONS.cpxRemove;
    default:
      throw new AvitoIntegrationError("Unsupported Avito mutation action: " + plan.actionType, "CONTRACT");
  }
}


function requestPayload(plan: ActionPlan): Readonly<Record<string, unknown>> {
  const payload = plan.payload as Record<string, unknown>;
  if (plan.actionType === "CPX_SET_MANUAL") {
    return {
      itemID: payload.itemID,
      bidPenny: payload.bidPenny,
      actionTypeID: payload.actionTypeID,
      ...(payload.limitPenny === undefined ? {} : { limitPenny: payload.limitPenny }),
    };
  }
  if (plan.actionType === "CPX_SET_AUTO") {
    return { itemID: payload.itemID, budgetPenny: payload.budgetPenny, budgetType: payload.budgetType, actionTypeID: payload.actionTypeID };
  }
  if (plan.actionType === "CPX_REMOVE") return { itemID: payload.itemID };
  return payload;
}
