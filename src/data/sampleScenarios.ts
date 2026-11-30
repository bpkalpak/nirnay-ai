import type { DecisionCategory } from '../types/nirnay';

export interface PresetScenario {
  id: string;
  label: string;
  tag: string;
  isIllustrativeSample: boolean;
  title: string;
  category: DecisionCategory;
  problemStatement: string;
  objectives: string;
  budgetConstraint: string;
  timelineConstraint: string;
  availableResources: string;
  recommendedDocIds: string[];
}

export const PRESET_SCENARIOS: PresetScenario[] = [
  {
    id: 'msme-india-10l',
    label: 'Indian Manufacturing MSME (₹10 Lakh)',
    tag: 'Illustrative Flagship Demo',
    isIllustrativeSample: true,
    title: 'Operational Cost Reduction Strategy for Tier-2 Precision Machining MSME',
    category: 'manufacturing',
    problemStatement:
      '[Illustrative Scenario] An Indian precision machining MSME (42 shop-floor operators, 6 CNC turning centers, 3 milling machines) faces rising monthly electricity, diesel generator backup, and rework costs (~₹1.68 lakh/month illustrative combined burden). Management must evaluate three competing capital allocation paths within a strict ₹10 lakh budget: (1) 20–25 kW grid-tied rooftop solar installation, (2) targeted factory automation (PLC/sensor retrofits on bottleneck machines), or (3) holistic process optimization (compressed air leak elimination, VFD compressor retrofit, and digital OEE/job-card tracking).',
    objectives:
      'Reduce monthly operating expenditure by 15–25% within 9 months, maintain uninterrupted 2-shift CNC output during deployment, and preserve working capital liquidity.',
    budgetConstraint: '₹10,00,000 (₹10 Lakh hard capex ceiling)',
    timelineConstraint: '6 to 9 months to measurable steady-state savings',
    availableResources:
      '42 shop-floor operators, 4 in-house maintenance technicians, 2 shift supervisors, 3,200 sq. ft. unshaded RCC roof, 95 kVA sanctioned load, illustrative FY26 energy & operations logs.',
    recommendedDocIds: ['doc-illustrative-energy-csv', 'doc-illustrative-ops-brief'],
  },
  {
    id: 'msme-sustainable-packaging',
    label: 'Sustainable Packaging Transition',
    tag: 'Sustainability · MSME',
    isIllustrativeSample: true,
    title: 'Transitioning FMCG Secondary Packaging to Recyclable Kraft & Bio-Films',
    category: 'sustainability',
    problemStatement:
      '[Illustrative Scenario] A regional snack and personal-care contract manufacturer must comply with extended producer responsibility (EPR) norms while keeping unit packaging costs within +4% of current BOPP laminate spend.',
    objectives:
      'Eliminate single-use multi-layer plastic in secondary cartons within 2 quarters without failing moisture-barrier shelf-life thresholds.',
    budgetConstraint: '₹7,50,000 tooling & trial budget',
    timelineConstraint: '16 weeks to commercial line cutover',
    availableResources:
      '2 packaging lines, 1 QA lab technician, 3 regional corrugated & bio-film suppliers.',
    recommendedDocIds: [],
  },
  {
    id: 'startup-cloud-ops',
    label: 'B2B SaaS Infrastructure Optimization',
    tag: 'Operations · Startup',
    isIllustrativeSample: true,
    title: 'Reducing Cloud Compute Overhead & Onboarding Latency for B2B Analytics Startup',
    category: 'technology',
    problemStatement:
      '[Illustrative Scenario] A 28-person B2B SaaS startup has seen cloud infrastructure and manual customer onboarding costs grow faster than ARR, threatening gross margin targets ahead of Series A.',
    objectives:
      'Cut monthly cloud spend by 30% and halve customer time-to-value from 18 days to under 7 days without halting product feature velocity.',
    budgetConstraint: '$18,000 (approx. ₹15 Lakh equivalent engineering & tooling allocation)',
    timelineConstraint: '12 weeks',
    availableResources:
      '4 backend engineers, 1 DevOps engineer, 2 customer success specialists.',
    recommendedDocIds: [],
  },
  {
    id: 'public-water-supply',
    label: 'Municipal Water Pumping Efficiency',
    tag: 'Public Sector · Infrastructure',
    isIllustrativeSample: true,
    title: 'Reducing Non-Revenue Water & Pumping Energy Loss in Zone-3 Distribution',
    category: 'public_policy',
    problemStatement:
      '[Illustrative Scenario] A Tier-2 municipal water board experiences 29% non-revenue water loss and high night-time pump electricity tariffs in Zone-3 serving 18,000 households.',
    objectives:
      'Reduce distribution leakage and peak energy demand within one fiscal year using transparent phased procurement.',
    budgetConstraint: '₹25,00,000 municipal maintenance grant',
    timelineConstraint: '8 months',
    availableResources:
      '6 field hydraulic technicians, SCADA telemetry endpoints at 4 overhead reservoirs, municipal billing records.',
    recommendedDocIds: [],
  },
];

export const CATEGORY_LABELS: Record<DecisionCategory, string> = {
  manufacturing: 'Manufacturing',
  msme_operations: 'MSME Operations',
  sustainability: 'Sustainability & Energy',
  supply_chain: 'Supply Chain & Logistics',
  finance: 'Finance & Capex',
  technology: 'Technology & Systems',
  public_policy: 'Public Sector & Policy',
};
