import type { Pool } from "pg";
import type { Decision } from "../../domain/model.js";
import type { DecisionJournalEntry } from "../../application/learning/decision-journal.js";
import type { DecisionOutcome } from "../../application/learning/outcome-evaluator.js";
import type { LearningEvidence } from "../../application/learning/evidence-learning.js";
import type { ExperimentRecord, LearningStore } from "./learning-contracts.js";
import type { ControlledAssignment } from "../../application/experiments/experiment-planner.js";
import type { ControlledExposure, ControlledUnitContext } from "../../application/experiments/controlled-evidence.js";

export class PostgresLearningStore implements LearningStore {
  constructor(private readonly pool: Pool) {}

  async saveDecision(d: Decision): Promise<void> {
    await this.pool.query(
      `INSERT INTO decisions
       (id,property_id,listing_id,problem,evidence,hypothesis,recommended_action,expected_effect,
        confidence,cost_kopecks,risk,autonomy_level,measurement_plan,rollback_condition,policy_version,created_at)
       VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7::jsonb,$8::jsonb,$9,$10,$11,$12,$13::jsonb,$14::jsonb,$15,$16)
       ON CONFLICT (id) DO NOTHING`,
      [d.id,d.propertyId??null,d.listingId??null,d.problem,JSON.stringify(d.evidence),d.hypothesis,
       JSON.stringify(d.recommendedAction),JSON.stringify(d.expectedEffect),d.confidence,d.costKopecks??null,
       d.risk,d.autonomyLevel,JSON.stringify(d.measurementPlan),JSON.stringify(d.rollbackCondition),d.policyVersion,d.createdAt],
    );
  }

  async appendJournal(e: DecisionJournalEntry): Promise<void> {
    await this.pool.query(
      `INSERT INTO decision_journal
       (id,decision_id,disposition,actor,reason,decided_at,measurement_started_at,evaluated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [e.id,e.decision.id,e.disposition,e.actor??null,e.reason??null,e.decidedAt??null,
       e.measurementStartedAt??null,e.evaluatedAt??null],
    );
  }

  async saveOutcome(o: DecisionOutcome): Promise<void> {
    await this.pool.query(
      `INSERT INTO outcomes
       (id,decision_id,metric,baseline,observed,absolute_change,relative_change,verdict,causal_claim_allowed,learning_eligible,evaluated_at)
       VALUES ($1,$2,$3,$4::jsonb,$5::jsonb,$6,$7,$8,$9,$10,$11)
       ON CONFLICT (id) DO NOTHING`,
      [o.id,o.decisionId,o.metric,JSON.stringify(o.baseline),JSON.stringify(o.observed),
       o.absoluteChange??null,o.relativeChange??null,o.verdict,o.causalClaimAllowed,o.learningEligible,o.evaluatedAt],
    );
  }

  async getLearningEvidence(key: string): Promise<LearningEvidence | undefined> {
    const result = await this.pool.query(
      `SELECT hypothesis_key,observations,improved,worsened,unclear
       FROM learning_evidence WHERE hypothesis_key=$1`,
      [key],
    );
    const r = result.rows[0];
    return r ? {
      hypothesisKey: r.hypothesis_key,
      observations: Number(r.observations),
      improved: Number(r.improved),
      worsened: Number(r.worsened),
      unclear: Number(r.unclear),
    } : undefined;
  }

  async saveLearningEvidence(e: LearningEvidence): Promise<void> {
    await this.pool.query(
      `INSERT INTO learning_evidence(hypothesis_key,observations,improved,worsened,unclear)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (hypothesis_key) DO UPDATE SET
         observations=EXCLUDED.observations, improved=EXCLUDED.improved,
         worsened=EXCLUDED.worsened, unclear=EXCLUDED.unclear, updated_at=now()`,
      [e.hypothesisKey,e.observations,e.improved,e.worsened,e.unclear],
    );
  }

  async saveControlledAssignment(a: ControlledAssignment): Promise<void> {
    await this.pool.query(
      `INSERT INTO experiment_assignments(experiment_id,unit_id,arm,variant_id,assigned_at)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (experiment_id,unit_id) DO NOTHING`,
      [a.experimentId,a.unitId,a.arm,a.variantId,a.assignedAt],
    );
  }

  async saveControlledExposure(e: ControlledExposure): Promise<void> {
    await this.pool.query(
      `INSERT INTO experiment_exposures(experiment_id,unit_id,arm,variant_id,exposed_at)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (experiment_id,unit_id,exposed_at) DO NOTHING`,
      [e.experimentId,e.unitId,e.arm,e.variantId,e.exposedAt],
    );
  }

  async getControlledAssignments(experimentId: string): Promise<ControlledAssignment[]> {
    const result = await this.pool.query(
      `SELECT experiment_id,unit_id,arm,variant_id,assigned_at
       FROM experiment_assignments WHERE experiment_id=$1 ORDER BY unit_id`,
      [experimentId],
    );
    return result.rows.map((row) => ({
      experimentId: row.experiment_id,
      unitId: row.unit_id,
      arm: row.arm,
      variantId: row.variant_id,
      assignedAt: row.assigned_at instanceof Date ? row.assigned_at.toISOString() : String(row.assigned_at),
    }));
  }

  async getControlledExposures(experimentId: string): Promise<ControlledExposure[]> {
    const result = await this.pool.query(
      `SELECT experiment_id,unit_id,arm,variant_id,exposed_at
       FROM experiment_exposures WHERE experiment_id=$1 ORDER BY exposed_at,unit_id`,
      [experimentId],
    );
    return result.rows.map((row) => ({
      experimentId: row.experiment_id,
      unitId: row.unit_id,
      arm: row.arm,
      variantId: row.variant_id,
      exposedAt: row.exposed_at instanceof Date ? row.exposed_at.toISOString() : String(row.exposed_at),
    }));
  }

  async saveControlledUnitContext(c: ControlledUnitContext): Promise<void> {
    await this.pool.query(
      `INSERT INTO experiment_unit_contexts(experiment_id,unit_id,price_kopecks,promoted,listing_age_days,property_type,captured_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (experiment_id,unit_id) DO NOTHING`,
      [c.experimentId,c.unitId,c.priceKopecks??null,c.promoted??null,c.listingAgeDays??null,c.propertyType??null,c.capturedAt],
    );
  }

  async getControlledUnitContexts(experimentId: string): Promise<ControlledUnitContext[]> {
    const result = await this.pool.query(
      `SELECT experiment_id,unit_id,price_kopecks,promoted,listing_age_days,property_type,captured_at
       FROM experiment_unit_contexts WHERE experiment_id=$1 ORDER BY unit_id`,
      [experimentId],
    );
    return result.rows.map((row) => ({
      experimentId: row.experiment_id, unitId: row.unit_id,
      priceKopecks: row.price_kopecks == null ? undefined : Number(row.price_kopecks),
      promoted: row.promoted == null ? undefined : Boolean(row.promoted),
      listingAgeDays: row.listing_age_days == null ? undefined : Number(row.listing_age_days),
      propertyType: row.property_type ?? undefined,
      capturedAt: row.captured_at instanceof Date ? row.captured_at.toISOString() : String(row.captured_at),
    }));
  }

  async getExperiment(experimentId: string): Promise<ExperimentRecord | undefined> {
    const result = await this.pool.query(
      "SELECT * FROM experiments WHERE id=$1",
      [experimentId],
    );
    const row = result.rows[0];
    if (!row) return undefined;
    const iso = (value: unknown) => value instanceof Date ? value.toISOString() : value == null ? undefined : String(value);
    return {
      id: row.id, decisionId: row.decision_id, listingId: row.listing_id, hypothesisKey: row.hypothesis_key,
      status: row.status, changedFactor: row.changed_factor, design: row.design ?? undefined,
      primaryMetric: row.primary_metric ?? undefined,
      minimumDenominator: row.minimum_denominator == null ? undefined : Number(row.minimum_denominator),
      materialChange: row.material_change == null ? undefined : Number(row.material_change),
      controls: Array.isArray(row.controls) ? row.controls : [],
      baselineFrom: iso(row.baseline_from), baselineTo: iso(row.baseline_to),
      experimentFrom: iso(row.experiment_from), experimentTo: iso(row.experiment_to),
      controlNotes: row.control_notes ?? {},
    };
  }

  async saveExperiment(e: ExperimentRecord): Promise<void> {
    await this.pool.query(
      `INSERT INTO experiments
       (id,decision_id,listing_id,hypothesis_key,status,changed_factor,design,primary_metric,minimum_denominator,material_change,controls,baseline_from,baseline_to,
        experiment_from,experiment_to,control_notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13,$14,$15,$16::jsonb)
       ON CONFLICT (id) DO UPDATE SET
         status=EXCLUDED.status,
         control_notes=EXCLUDED.control_notes,
         baseline_from=experiments.baseline_from,
         baseline_to=experiments.baseline_to,
         experiment_from=experiments.experiment_from,
         experiment_to=experiments.experiment_to
       WHERE experiments.status = EXCLUDED.status
          OR (experiments.status='PLANNED' AND EXCLUDED.status IN ('RUNNING','COMPLETED','CANCELLED'))
          OR (experiments.status='RUNNING' AND EXCLUDED.status IN ('COMPLETED','CANCELLED'))`,
      [e.id,e.decisionId,e.listingId,e.hypothesisKey,e.status,e.changedFactor,e.design??null,e.primaryMetric??null,
       e.minimumDenominator??null,e.materialChange??null,JSON.stringify(e.controls??[]),e.baselineFrom??null,
       e.baselineTo??null,e.experimentFrom??null,e.experimentTo??null,JSON.stringify(e.controlNotes)],
    );
  }
}
