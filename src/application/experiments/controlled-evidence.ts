import type { UUID } from "../../domain/model.js";
import type {
  ControlledAssignment,
  ControlledExperimentEvidence,
  ExperimentArm,
} from "./experiment-planner.js";

export interface ControlledExposure {
  experimentId: UUID;
  unitId: UUID;
  arm: ExperimentArm;
  variantId: UUID;
  exposedAt: string;
}

export interface ControlledUnitContext {
  experimentId: UUID;
  unitId: UUID;
  priceKopecks?: number;
  promoted?: boolean;
  listingAgeDays?: number;
  propertyType?: string;
  capturedAt: string;
}

export interface ControlledEvidenceDerivation {
  evidence: ControlledExperimentEvidence;
  assignedControl: number;
  assignedTreatment: number;
  exposedControl: number;
  exposedTreatment: number;
}

function assignmentKey(assignment: Pick<ControlledAssignment, "experimentId" | "unitId">): string {
  return assignment.experimentId + ":" + assignment.unitId;
}

export function deriveControlledEvidence(input: {
  experimentId: UUID;
  assignments: readonly ControlledAssignment[];
  exposures: readonly ControlledExposure[];
  balanceTolerance?: number;
  contexts?: readonly ControlledUnitContext[];
  covariateTolerance?: number;
  testFrom?: string;
  testTo?: string;
  controlDenominator?: number;
  treatmentDenominator?: number;
}): ControlledEvidenceDerivation {
  const relevantAssignments = input.assignments.filter((assignment) => assignment.experimentId === input.experimentId);
  const relevantExposures = input.exposures.filter((exposure) => exposure.experimentId === input.experimentId);
  const testFromMs = input.testFrom ? Date.parse(input.testFrom) : undefined;
  const testToMs = input.testTo ? Date.parse(input.testTo) : undefined;
  const validWindow = testFromMs === undefined || testToMs === undefined || (Number.isFinite(testFromMs) && Number.isFinite(testToMs) && testFromMs < testToMs);
  const byUnit = new Map<string, ControlledAssignment>();
  let assignmentIntegrity = relevantAssignments.length > 0 && validWindow;

  for (const assignment of relevantAssignments) {
    const assignedMs = Date.parse(assignment.assignedAt);
    if (!Number.isFinite(assignedMs) || (testFromMs !== undefined && (!Number.isFinite(testFromMs) || assignedMs > testFromMs))) assignmentIntegrity = false;
    const key = assignmentKey(assignment);
    const previous = byUnit.get(key);
    if (previous && (previous.arm !== assignment.arm || previous.variantId !== assignment.variantId)) {
      assignmentIntegrity = false;
    } else if (!previous) {
      byUnit.set(key, assignment);
    }
  }

  let contaminationDetected = false;
  const exposedKeys = new Set<string>();
  let exposedControl = 0;
  let exposedTreatment = 0;

  for (const exposure of relevantExposures) {
    const exposedMs = Date.parse(exposure.exposedAt);
    if (!Number.isFinite(exposedMs) || (testFromMs !== undefined && exposedMs < testFromMs) || (testToMs !== undefined && exposedMs > testToMs)) {
      contaminationDetected = true;
      continue;
    }
    const key = exposure.experimentId + ":" + exposure.unitId;
    const assignment = byUnit.get(key);
    if (!assignment || assignment.arm !== exposure.arm || assignment.variantId !== exposure.variantId) {
      contaminationDetected = true;
      continue;
    }
    if (exposedKeys.has(key)) continue;
    exposedKeys.add(key);
    if (exposure.arm === "CONTROL") exposedControl += 1;
    else exposedTreatment += 1;
  }

  const assigned = [...byUnit.values()];
  const assignedControl = assigned.filter((assignment) => assignment.arm === "CONTROL").length;
  const assignedTreatment = assigned.filter((assignment) => assignment.arm === "TREATMENT").length;
  const totalAssigned = assignedControl + assignedTreatment;
  const tolerance = input.balanceTolerance ?? 0.10;
  const controlShare = totalAssigned > 0 ? assignedControl / totalAssigned : 0;
  const allocationBalanced = totalAssigned > 0 && Math.abs(controlShare - 0.5) <= tolerance;
  // Use the latest trusted pre-test context per assigned unit. Never let input
  // ordering choose a snapshot, and reject ambiguous duplicate snapshots at the
  // same timestamp instead of silently overwriting one in a Map.
  let covariatesBalanced = input.contexts !== undefined && input.contexts.length > 0;
  const byContextUnit = new Map<string, ControlledUnitContext>();
  if (covariatesBalanced && input.contexts) {
    const relevantContexts = input.contexts.filter((context) => context.experimentId === input.experimentId);
    const grouped = new Map<string, Array<{ context: ControlledUnitContext; capturedMs: number }>>();
    for (const context of relevantContexts) {
      const capturedMs = Date.parse(context.capturedAt);
      if (!Number.isFinite(capturedMs)) {
        if (assigned.some((assignment) => assignment.unitId === context.unitId)) covariatesBalanced = false;
        continue;
      }
      if (testFromMs !== undefined && (!Number.isFinite(testFromMs) || capturedMs > testFromMs)) continue;
      const rows = grouped.get(context.unitId) ?? [];
      rows.push({ context, capturedMs });
      grouped.set(context.unitId, rows);
    }

    for (const assignment of assigned) {
      const rows = grouped.get(assignment.unitId) ?? [];
      if (rows.length === 0) {
        covariatesBalanced = false;
        continue;
      }
      const latestMs = Math.max(...rows.map((row) => row.capturedMs));
      const latest = rows.filter((row) => row.capturedMs === latestMs);
      if (latest.length !== 1) {
        covariatesBalanced = false;
        continue;
      }
      const context = latest[0]!.context;
      const validContext =
        Number.isSafeInteger(context.priceKopecks) && context.priceKopecks! >= 0 &&
        typeof context.listingAgeDays === "number" && Number.isFinite(context.listingAgeDays) && context.listingAgeDays >= 0 &&
        typeof context.promoted === "boolean" &&
        typeof context.propertyType === "string" && context.propertyType.trim().length > 0;
      if (!validContext) {
        covariatesBalanced = false;
        continue;
      }
      byContextUnit.set(assignment.unitId, context);
    }

    const numericKeys = ["priceKopecks", "listingAgeDays"] as const;
    const covariateTolerance = input.covariateTolerance ?? 0.10;
    for (const key of numericKeys) {
      const controlValues = assigned.filter((a) => a.arm === "CONTROL").map((a) => byContextUnit.get(a.unitId)?.[key]).filter((v): v is number => v !== undefined);
      const treatmentValues = assigned.filter((a) => a.arm === "TREATMENT").map((a) => byContextUnit.get(a.unitId)?.[key]).filter((v): v is number => v !== undefined);
      if (controlValues.length !== assignedControl || treatmentValues.length !== assignedTreatment) { covariatesBalanced = false; break; }
      const cm = controlValues.reduce((s, v) => s + v, 0) / controlValues.length;
      const tm = treatmentValues.reduce((s, v) => s + v, 0) / treatmentValues.length;
      const scale = Math.max(Math.abs(cm), 1);
      if (Math.abs(tm - cm) / scale > covariateTolerance) { covariatesBalanced = false; break; }
    }
    if (covariatesBalanced) {
      for (const key of ["promoted", "propertyType"] as const) {
        const controlValues = assigned.filter((a) => a.arm === "CONTROL").map((a) => byContextUnit.get(a.unitId)?.[key]);
        const treatmentValues = assigned.filter((a) => a.arm === "TREATMENT").map((a) => byContextUnit.get(a.unitId)?.[key]);
        if (controlValues.some((v) => v === undefined) || treatmentValues.some((v) => v === undefined)) { covariatesBalanced = false; break; }
        const categories = new Set([...controlValues, ...treatmentValues]);
        for (const category of categories) {
          const cp = controlValues.filter((v) => v === category).length / controlValues.length;
          const tp = treatmentValues.filter((v) => v === category).length / treatmentValues.length;
          if (Math.abs(cp - tp) > covariateTolerance) { covariatesBalanced = false; break; }
        }
        if (!covariatesBalanced) break;
      }
    }
  }
  const balanceVerified = allocationBalanced && covariatesBalanced;
  const exposureVerified =
    assignmentIntegrity &&
    !contaminationDetected &&
    exposedKeys.size === totalAssigned &&
    totalAssigned > 0;

  return {
    evidence: {
      design: "CONTROLLED",
      assignmentIntegrity,
      exposureVerified,
      // Internal assignment/exposure consistency is not proof of channel delivery.
      // No authoritative Avito variant-delivery source is integrated yet.
      deliveryVerified: false,
      contaminationDetected,
      balanceVerified,
      controlDenominator: input.controlDenominator ?? 0,
      treatmentDenominator: input.treatmentDenominator ?? 0,
      controlExposedUnits: exposedControl,
      treatmentExposedUnits: exposedTreatment,
    },
    assignedControl,
    assignedTreatment,
    exposedControl,
    exposedTreatment,
  };
}
