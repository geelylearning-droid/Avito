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
}): ControlledEvidenceDerivation {
  const relevantAssignments = input.assignments.filter((assignment) => assignment.experimentId === input.experimentId);
  const relevantExposures = input.exposures.filter((exposure) => exposure.experimentId === input.experimentId);
  const byUnit = new Map<string, ControlledAssignment>();
  let assignmentIntegrity = relevantAssignments.length > 0;

  for (const assignment of relevantAssignments) {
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
  const balanceVerified = totalAssigned > 0 && Math.abs(controlShare - 0.5) <= tolerance;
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
      contaminationDetected,
      balanceVerified,
      controlDenominator: exposedControl,
      treatmentDenominator: exposedTreatment,
    },
    assignedControl,
    assignedTreatment,
    exposedControl,
    exposedTreatment,
  };
}
