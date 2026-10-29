export interface ExperimentPowerPlan {
  baselineRate: number;
  relativeEffect: number;
  alpha: number;
  power: number;
  requiredPerArm: number;
}

export function requiredSamplePerArm(input: {
  baselineRate: number;
  relativeEffect: number;
  alpha?: number;
  power?: number;
}): ExperimentPowerPlan {
  const alpha = input.alpha ?? 0.05;
  const power = input.power ?? 0.80;
  if (!(input.baselineRate > 0 && input.baselineRate < 1)) throw new Error("Baseline rate must be between 0 and 1");
  if (!(input.relativeEffect > 0)) throw new Error("Relative effect must be positive");
  if (alpha !== 0.05 || power !== 0.80) throw new Error("Only preregistered alpha=0.05 and power=0.80 are supported");
  const p1 = input.baselineRate;
  const p2 = Math.min(0.999999, p1 * (1 + input.relativeEffect));
  const delta = Math.abs(p2 - p1);
  const pooled = (p1 + p2) / 2;
  const zAlpha = 1.959963984540054;
  const zPower = 0.8416212335729143;
  const numerator =
    zAlpha * Math.sqrt(2 * pooled * (1 - pooled)) +
    zPower * Math.sqrt(p1 * (1 - p1) + p2 * (1 - p2));
  return {
    baselineRate: p1,
    relativeEffect: input.relativeEffect,
    alpha,
    power,
    requiredPerArm: Math.ceil((numerator * numerator) / (delta * delta)),
  };
}

export function powerRequirementMet(
  plan: ExperimentPowerPlan,
  controlDenominator: number,
  treatmentDenominator: number,
): boolean {
  return controlDenominator >= plan.requiredPerArm && treatmentDenominator >= plan.requiredPerArm;
}
