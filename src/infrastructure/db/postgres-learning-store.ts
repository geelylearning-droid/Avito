import type { Pool } from "pg";
import type { Decision } from "../../domain/model.js";
import type { DecisionJournalEntry } from "../../application/learning/decision-journal.js";
import type { DecisionOutcome } from "../../application/learning/outcome-evaluator.js";
import type { LearningEvidence } from "../../application/learning/evidence-learning.js";
import type { ExperimentRecord, LearningStore } from "./learning-contracts.js";
import type { ControlledAssignment } from "../../application/experiments/experiment-planner.js";
import type { ControlledExposure, ControlledUnitContext } from "../../application/experiments/controlled-evidence.js";
import type { PromotionEconomicObservation, ExperimentEvaluation, PromotionExperiment } from "../../application/experiments/promotion-experiment.js";
import type { PromotionPattern } from "../../application/experiments/pattern-knowledge.js";
import type { PromotionDoseExperiment, PromotionDoseObservation, CausalDoseResponseCurve, PromotionDoseArm } from "../../application/experiments/promotion-dose-response.js";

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
  async savePromotionExperiment(e: PromotionExperiment): Promise<void> {
    await this.pool.query(
      `INSERT INTO promotion_experiments
       (id,action_plan_id,decision_id,treatment_listing_ids,control_listing_ids,scope_key,primary_metric,expected_direction,
        minimum_relative_lift,measurement_starts_at,measurement_ends_at,status,created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       ON CONFLICT (id) DO UPDATE SET status=EXCLUDED.status
       WHERE promotion_experiments.status = EXCLUDED.status
          OR promotion_experiments.status NOT IN ('VALIDATED','REJECTED','STALE')
          OR (promotion_experiments.status='VALIDATED' AND EXCLUDED.status='STALE')`,
      [e.id,e.actionPlanId,e.decisionId,e.treatmentListingIds,e.controlListingIds,e.scopeKey??null,e.primaryMetric,
       e.expectedEffect.direction,e.expectedEffect.minimumRelativeLift,e.measurementWindow.startsAt,e.measurementWindow.endsAt,
       e.status,e.createdAt],
    );
  }

  async getPromotionExperiment(experimentId: string): Promise<PromotionExperiment | undefined> {
    const result = await this.pool.query(
      `SELECT * FROM promotion_experiments WHERE id=$1`,
      [experimentId],
    );
    const row = result.rows[0];
    if (!row) return undefined;
    const iso = (value: unknown) => value instanceof Date ? value.toISOString() : String(value);
    return {
      id: row.id,
      actionPlanId: row.action_plan_id,
      decisionId: row.decision_id,
      treatmentListingIds: [...row.treatment_listing_ids],
      controlListingIds: [...row.control_listing_ids],
      scopeKey: row.scope_key ?? undefined,
      primaryMetric: row.primary_metric,
      expectedEffect: { direction: row.expected_direction, minimumRelativeLift: Number(row.minimum_relative_lift) },
      measurementWindow: { startsAt: iso(row.measurement_starts_at), endsAt: iso(row.measurement_ends_at) },
      status: row.status,
      createdAt: iso(row.created_at),
    };
  }

  async savePromotionObservation(experimentId: string, observation: PromotionEconomicObservation): Promise<void> {
    await this.pool.query(
      `INSERT INTO promotion_experiment_observations
       (experiment_id,listing_id,observation_group,spend_kopecks,margin_kopecks,observed_at)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (experiment_id,listing_id,observed_at) DO UPDATE SET
         observation_group=EXCLUDED.observation_group,
         spend_kopecks=EXCLUDED.spend_kopecks,
         margin_kopecks=EXCLUDED.margin_kopecks`,
      [experimentId,observation.listingId,observation.group,observation.spendKopecks,observation.marginKopecks,observation.observedAt],
    );
  }

  async getPromotionObservations(experimentId: string): Promise<PromotionEconomicObservation[]> {
    const result = await this.pool.query(
      `SELECT listing_id,observation_group,spend_kopecks,margin_kopecks,observed_at
       FROM promotion_experiment_observations WHERE experiment_id=$1
       ORDER BY observed_at,listing_id`,
      [experimentId],
    );
    return result.rows.map((row) => ({
      listingId: row.listing_id,
      group: row.observation_group,
      spendKopecks: Number(row.spend_kopecks),
      marginKopecks: Number(row.margin_kopecks),
      observedAt: row.observed_at instanceof Date ? row.observed_at.toISOString() : String(row.observed_at),
    }));
  }

  async savePromotionEvaluation(evaluation: ExperimentEvaluation, evaluatedAt: string): Promise<void> {
    await this.pool.query(
      `INSERT INTO promotion_experiment_evaluations
       (experiment_id,status,confidence,treatment_mean_margin_per_ruble,control_mean_margin_per_ruble,relative_lift,
        actual_treatment_romi,actual_control_romi,p_value,sample_size,evidence,evaluated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb,$12)
       ON CONFLICT (experiment_id) DO UPDATE SET
         status=EXCLUDED.status,confidence=EXCLUDED.confidence,
         treatment_mean_margin_per_ruble=EXCLUDED.treatment_mean_margin_per_ruble,
         control_mean_margin_per_ruble=EXCLUDED.control_mean_margin_per_ruble,
         relative_lift=EXCLUDED.relative_lift,actual_treatment_romi=EXCLUDED.actual_treatment_romi,
         actual_control_romi=EXCLUDED.actual_control_romi,p_value=EXCLUDED.p_value,
         sample_size=EXCLUDED.sample_size,evidence=EXCLUDED.evidence,evaluated_at=EXCLUDED.evaluated_at`,
      [evaluation.experimentId,evaluation.status,evaluation.confidence,evaluation.treatmentMeanMarginPerRuble??null,
       evaluation.controlMeanMarginPerRuble??null,evaluation.relativeLift??null,evaluation.actualTreatmentRomI??null,
       evaluation.actualControlRomI??null,evaluation.pValue??null,JSON.stringify(evaluation.sampleSize),
       JSON.stringify(evaluation.evidence),evaluatedAt],
    );
  }

  async getPromotionEvaluation(experimentId: string): Promise<{ evaluation: ExperimentEvaluation; evaluatedAt: string } | undefined> {
    const result = await this.pool.query(
      `SELECT * FROM promotion_experiment_evaluations WHERE experiment_id=$1`,
      [experimentId],
    );
    const row = result.rows[0];
    if (!row) return undefined;
    const evaluation: ExperimentEvaluation = {
      experimentId: row.experiment_id,
      status: row.status,
      confidence: row.confidence,
      treatmentMeanMarginPerRuble: row.treatment_mean_margin_per_ruble == null ? undefined : Number(row.treatment_mean_margin_per_ruble),
      controlMeanMarginPerRuble: row.control_mean_margin_per_ruble == null ? undefined : Number(row.control_mean_margin_per_ruble),
      relativeLift: row.relative_lift == null ? undefined : Number(row.relative_lift),
      actualTreatmentRomI: row.actual_treatment_romi == null ? undefined : Number(row.actual_treatment_romi),
      actualControlRomI: row.actual_control_romi == null ? undefined : Number(row.actual_control_romi),
      pValue: row.p_value == null ? undefined : Number(row.p_value),
      sampleSize: row.sample_size,
      evidence: row.evidence,
    };
    return { evaluation, evaluatedAt: row.evaluated_at instanceof Date ? row.evaluated_at.toISOString() : String(row.evaluated_at) };
  }

  async savePromotionPattern(pattern: PromotionPattern): Promise<void> {
    await this.pool.query(
      `INSERT INTO promotion_patterns
       (id,source_experiment_id,scope_key,statement,status,effect,confidence,causal_eligible,sample,observed_at,validated_at,stale_after,limitations)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13::jsonb)
       ON CONFLICT (source_experiment_id) DO UPDATE SET
         id=EXCLUDED.id,scope_key=EXCLUDED.scope_key,statement=EXCLUDED.statement,status=EXCLUDED.status,
         effect=EXCLUDED.effect,confidence=EXCLUDED.confidence,causal_eligible=EXCLUDED.causal_eligible,sample=EXCLUDED.sample,observed_at=EXCLUDED.observed_at,
         validated_at=EXCLUDED.validated_at,stale_after=EXCLUDED.stale_after,limitations=EXCLUDED.limitations`,
      [pattern.id,pattern.sourceExperimentId,pattern.scopeKey??null,pattern.statement,pattern.status,pattern.effect,pattern.confidence,
       pattern.causalEligible,JSON.stringify(pattern.sample),pattern.observedAt,pattern.validatedAt??null,pattern.staleAfter??null,JSON.stringify(pattern.limitations)],
    );
  }

  async getPromotionPattern(experimentId: string): Promise<PromotionPattern | undefined> {
    const result = await this.pool.query(
      `SELECT * FROM promotion_patterns WHERE source_experiment_id=$1`,
      [experimentId],
    );
    const row = result.rows[0];
    if (!row) return undefined;
    const iso = (value: unknown) => value instanceof Date ? value.toISOString() : value == null ? undefined : String(value);
    return {
      id: row.id,
      sourceExperimentId: row.source_experiment_id,
      scopeKey: row.scope_key ?? undefined,
      statement: row.statement,
      status: row.status,
      effect: Number(row.effect),
      confidence: row.confidence,
      causalEligible: Boolean(row.causal_eligible),
      sample: row.sample,
      observedAt: iso(row.observed_at)!,
      validatedAt: iso(row.validated_at),
      staleAfter: iso(row.stale_after),
      limitations: row.limitations,
    };
  }

  async listValidatedPromotionPatterns(now: string): Promise<PromotionPattern[]> {
    const result = await this.pool.query(
      `SELECT * FROM promotion_patterns
       WHERE status='VALIDATED' AND confidence='HIGH' AND causal_eligible=true
         AND (stale_after IS NULL OR stale_after > $1)
       ORDER BY observed_at DESC`,
      [now],
    );
    return result.rows.map((row) => ({
      id: row.id,
      sourceExperimentId: row.source_experiment_id,
      scopeKey: row.scope_key ?? undefined,
      statement: row.statement,
      status: row.status,
      effect: Number(row.effect),
      confidence: row.confidence,
      causalEligible: Boolean(row.causal_eligible),
      sample: row.sample,
      observedAt: row.observed_at instanceof Date ? row.observed_at.toISOString() : String(row.observed_at),
      validatedAt: row.validated_at instanceof Date ? row.validated_at.toISOString() : row.validated_at == null ? undefined : String(row.validated_at),
      staleAfter: row.stale_after instanceof Date ? row.stale_after.toISOString() : row.stale_after == null ? undefined : String(row.stale_after),
      limitations: row.limitations,
    }));
  }

  async savePromotionDoseExperiment(e: PromotionDoseExperiment): Promise<void> {
    await this.pool.query(
      `INSERT INTO promotion_dose_experiments
       (id,decision_id,scope_key,target_spends_kopecks,measurement_starts_at,measurement_ends_at,minimum_listings_per_arm,status,created_at)
       VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7,$8,$9)
       ON CONFLICT (id) DO UPDATE SET status=EXCLUDED.status`,
      [e.id,e.decisionId,e.scopeKey??null,JSON.stringify(e.assignments.reduce<Record<string, number>>((a,x)=>{a[x.arm]=x.targetSpendKopecks;return a},{})),e.measurementWindow.startsAt,e.measurementWindow.endsAt,e.minimumListingsPerArm,e.status,e.createdAt],
    );
    for (const a of e.assignments) await this.pool.query(
      `INSERT INTO promotion_dose_assignments(experiment_id,listing_id,arm,target_spend_kopecks,assigned_at)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (experiment_id,listing_id) DO UPDATE SET arm=EXCLUDED.arm,target_spend_kopecks=EXCLUDED.target_spend_kopecks,assigned_at=EXCLUDED.assigned_at`,
      [a.experimentId,a.listingId,a.arm,a.targetSpendKopecks,a.assignedAt],
    );
  }

  async markPromotionDoseExperimentRunning(experimentId: string, startedAt: string): Promise<boolean> {
    if (!experimentId.trim()) throw new Error("Promotion dose experiment identity is required");
    const startedMs=Date.parse(startedAt);
    if (!Number.isFinite(startedMs)) throw new Error("Invalid promotion dose activation timestamp");
    const result=await this.pool.query(
      `UPDATE promotion_dose_experiments
       SET status='RUNNING',
           measurement_starts_at=$2,
           measurement_ends_at=measurement_ends_at + ($2::timestamptz - measurement_starts_at)
       WHERE id=$1 AND status='PLANNED'
         AND measurement_starts_at <= $2 AND measurement_ends_at > $2
       RETURNING id`,
      [experimentId,startedAt],
    );
    return (result.rowCount ?? 0) === 1;
  }

  async listPromotionDoseExperiments(scopeKey?: string, statuses?: readonly PromotionDoseExperiment["status"][]): Promise<PromotionDoseExperiment[]> {
    const params: unknown[] = [];
    const where: string[] = [];
    if (scopeKey !== undefined) { params.push(scopeKey); where.push(`scope_key=${params.length}`); }
    if (statuses && statuses.length) { params.push(statuses); where.push(`status = ANY(${params.length})`); }
    const result = await this.pool.query(
      `SELECT id FROM promotion_dose_experiments${where.length ? " WHERE " + where.join(" AND ") : ""} ORDER BY created_at DESC`,
      params,
    );
    const experiments: PromotionDoseExperiment[] = [];
    for (const row of result.rows) {
      const experiment = await this.getPromotionDoseExperiment(row.id);
      if (experiment) experiments.push(experiment);
    }
    return experiments;
  }

  async getPromotionDoseExperiment(id: string): Promise<PromotionDoseExperiment | undefined> {
    const e=await this.pool.query(`SELECT * FROM promotion_dose_experiments WHERE id=$1`,[id]); const row=e.rows[0]; if(!row)return undefined;
    const a=await this.pool.query(`SELECT listing_id,arm,target_spend_kopecks,assigned_at FROM promotion_dose_assignments WHERE experiment_id=$1 ORDER BY listing_id`,[id]);
    const iso=(v:unknown)=>v instanceof Date?v.toISOString():String(v);
    return {id:row.id,decisionId:row.decision_id,scopeKey:row.scope_key??undefined,
      assignments:a.rows.map(x=>({experimentId:id,listingId:x.listing_id,arm:x.arm as PromotionDoseArm,targetSpendKopecks:Number(x.target_spend_kopecks),assignedAt:iso(x.assigned_at)})),
      measurementWindow:{startsAt:iso(row.measurement_starts_at),endsAt:iso(row.measurement_ends_at)},createdAt:iso(row.created_at),
      minimumListingsPerArm:Number(row.minimum_listings_per_arm),status:row.status};
  }

  async savePromotionDoseObservation(experimentId: string, o: PromotionDoseObservation): Promise<void> {
    await this.pool.query(
      `INSERT INTO promotion_dose_observations(experiment_id,listing_id,arm,spend_kopecks,impressions,margin_kopecks,observed_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (experiment_id,listing_id,observed_at) DO UPDATE SET arm=EXCLUDED.arm,spend_kopecks=EXCLUDED.spend_kopecks,impressions=EXCLUDED.impressions,margin_kopecks=EXCLUDED.margin_kopecks`,
      [experimentId,o.listingId,o.arm,o.spendKopecks,o.impressions,o.marginKopecks,o.observedAt],
    );
  }

  async getPromotionDoseObservations(experimentId: string): Promise<PromotionDoseObservation[]> {
    const r=await this.pool.query(`SELECT listing_id,arm,spend_kopecks,impressions,margin_kopecks,observed_at FROM promotion_dose_observations WHERE experiment_id=$1 ORDER BY observed_at,listing_id`,[experimentId]);
    return r.rows.map(x=>({listingId:x.listing_id,arm:x.arm as PromotionDoseArm,spendKopecks:Number(x.spend_kopecks),impressions:Number(x.impressions),marginKopecks:Number(x.margin_kopecks),observedAt:x.observed_at instanceof Date?x.observed_at.toISOString():String(x.observed_at)}));
  }

  async getPromotionDoseEvaluation(experimentId: string): Promise<{ evaluation: CausalDoseResponseCurve; evaluatedAt: string } | undefined> {
    const r = await this.pool.query(
      `SELECT curve,evaluated_at FROM promotion_dose_evaluations WHERE experiment_id=$1`,
      [experimentId],
    );
    const row = r.rows[0];
    if (!row) return undefined;
    return {
      evaluation: row.curve as CausalDoseResponseCurve,
      evaluatedAt: row.evaluated_at instanceof Date ? row.evaluated_at.toISOString() : String(row.evaluated_at),
    };
  }

  async listValidatedPromotionDoseCurves(now: string): Promise<CausalDoseResponseCurve[]> {
    const r = await this.pool.query(
      `SELECT e.curve
       FROM promotion_dose_evaluations e
       JOIN promotion_dose_experiments x ON x.id=e.experiment_id
       WHERE e.status='VALIDATED' AND (x.measurement_ends_at <= $1)
         AND (e.curve->>'causalEligible')::boolean = true
         AND ((e.curve->>'staleAfter') IS NULL OR (e.curve->>'staleAfter')::timestamptz > $1)
       ORDER BY e.evaluated_at DESC`,
      [now],
    );
    return r.rows.map((row) => row.curve as CausalDoseResponseCurve);
  }

  async savePromotionDoseEvaluation(experimentId: string, evaluation: CausalDoseResponseCurve, evaluatedAt: string): Promise<void> {
    const curve=JSON.stringify(evaluation);
    await this.pool.query(
      `WITH current_evaluation AS (
         INSERT INTO promotion_dose_evaluations(experiment_id,status,confidence,curve,evaluated_at)
         VALUES ($1,$2,$3,$4::jsonb,$5)
         ON CONFLICT (experiment_id) DO UPDATE SET
           status=EXCLUDED.status,confidence=EXCLUDED.confidence,curve=EXCLUDED.curve,evaluated_at=EXCLUDED.evaluated_at
         RETURNING experiment_id
       )
       INSERT INTO promotion_dose_evaluation_history(experiment_id,status,confidence,curve,evaluated_at)
       SELECT experiment_id,$2,$3,$4::jsonb,$5 FROM current_evaluation
       ON CONFLICT (experiment_id,evaluated_at) DO NOTHING`,
      [experimentId,evaluation.status,evaluation.confidence,curve,evaluatedAt],
    );
  }

  async listPromotionDoseEvaluationHistory(): Promise<Array<{ experimentId: string; evaluation: CausalDoseResponseCurve; evaluatedAt: string }>> {
    const result=await this.pool.query(
      `SELECT experiment_id,curve,evaluated_at
       FROM promotion_dose_evaluation_history
       ORDER BY evaluated_at DESC,experiment_id`,
    );
    return result.rows.map((row)=>({
      experimentId:row.experiment_id,
      evaluation:row.curve as CausalDoseResponseCurve,
      evaluatedAt:row.evaluated_at instanceof Date?row.evaluated_at.toISOString():String(row.evaluated_at),
    }));
  }

}
