import type {
  AlternativeOption,
  CriteriaWeight,
  CriterionKey,
  RiskItem,
} from '../../src/types/nirnay.js';

export interface RawOptionInput {
  id: string;
  name: string;
  description: string;
  estimatedCost: string;
  estimatedTimeline: string;
  pros: string[];
  cons: string[];
  scores: Record<CriterionKey, number>;
  justifications: Record<CriterionKey, string>;
}

function clampScore(val: unknown): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return 5;
  return Math.max(1, Math.min(10, Math.round(num * 10) / 10));
}

export function normalizeWeights(weights: CriteriaWeight[]): CriteriaWeight[] {
  const sum = weights.reduce((acc, w) => acc + Math.max(0, w.weight), 0);
  if (sum <= 0) return weights;
  return weights.map((w) => ({
    ...w,
    weight: Math.round((Math.max(0, w.weight) / sum) * 1000) / 10,
  }));
}

export function computeSeverityLevel(
  likelihood: number,
  impact: number
): { severityScore: number; severityLevel: RiskItem['severityLevel'] } {
  const l = Math.max(1, Math.min(5, Math.round(likelihood)));
  const i = Math.max(1, Math.min(5, Math.round(impact)));
  const score = l * i;
  let severityLevel: RiskItem['severityLevel'] = 'low';
  if (score >= 16) severityLevel = 'critical';
  else if (score >= 10) severityLevel = 'high';
  else if (score >= 5) severityLevel = 'medium';
  return { severityScore: score, severityLevel };
}

export function computeDeterministicMatrix(
  rawOptions: RawOptionInput[],
  weights: CriteriaWeight[],
  risks: RiskItem[]
): {
  alternatives: AlternativeOption[];
  normalizedWeights: CriteriaWeight[];
  recommendedOption: AlternativeOption;
  methodologyNote: string;
} {
  const normalizedWeights = normalizeWeights(weights);

  // Calculate average risk severity across identified risks to keep riskResilience grounded
  const avgRiskScore =
    risks.length > 0
      ? risks.reduce((sum, r) => sum + r.severityScore, 0) / risks.length
      : 10;

  const scored: AlternativeOption[] = rawOptions.map((opt) => {
    const cleanScores: Record<CriterionKey, number> = {
      costEfficiency: clampScore(opt.scores.costEfficiency),
      operationalImpact: clampScore(opt.scores.operationalImpact),
      implementationFeasibility: clampScore(opt.scores.implementationFeasibility),
      riskResilience: clampScore(opt.scores.riskResilience),
      timeToValue: clampScore(opt.scores.timeToValue),
    };

    // Deterministic adjustment: if overall portfolio risk severity is elevated (>=15), cap extreme optimistic riskResilience
    if (avgRiskScore >= 15 && cleanScores.riskResilience > 8) {
      cleanScores.riskResilience = 8;
    }

    let weightedSum = 0;
    for (const criterion of normalizedWeights) {
      const criterionScore = cleanScores[criterion.key] ?? 5;
      weightedSum += (criterionScore / 10) * criterion.weight;
    }

    return {
      id: opt.id,
      name: opt.name,
      description: opt.description,
      estimatedCost: opt.estimatedCost,
      estimatedTimeline: opt.estimatedTimeline,
      pros: opt.pros,
      cons: opt.cons,
      scores: cleanScores,
      justifications: opt.justifications,
      weightedTotal: Math.round(weightedSum * 10) / 10,
      rank: 0,
    };
  });

  scored.sort((a, b) => b.weightedTotal - a.weightedTotal);
  scored.forEach((item, index) => {
    item.rank = index + 1;
  });

  const recommendedOption = scored[0];
  const methodologyNote =
    'Weighted Total = Sum over all criteria of ((Criterion Score / 10) × Criterion Weight %). Scores are bounded 1–10 with deterministic rank ordering; no arbitrary AI confidence percentages are used.';

  return {
    alternatives: scored,
    normalizedWeights,
    recommendedOption,
    methodologyNote,
  };
}
