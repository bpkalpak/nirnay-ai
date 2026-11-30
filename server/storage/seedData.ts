import type {
  CriteriaWeight,
  KnowledgeDocument,
  UserProfile,
} from '../../src/types/nirnay.js';

export const DEFAULT_CRITERIA_WEIGHTS: CriteriaWeight[] = [
  {
    key: 'costEfficiency',
    label: 'Cost Efficiency & ROI',
    weight: 30,
    description: 'Capital efficiency within budget and measurable operating cost reduction.',
  },
  {
    key: 'operationalImpact',
    label: 'Operational Impact',
    weight: 25,
    description: 'Throughput improvement, downtime reduction, and unit economics gain.',
  },
  {
    key: 'implementationFeasibility',
    label: 'Implementation Feasibility',
    weight: 20,
    description: 'Readiness of internal skills, vendor ecosystem, and technical complexity.',
  },
  {
    key: 'riskResilience',
    label: 'Risk Resilience',
    weight: 15,
    description: 'Derived deterministically from Risk Agent likelihood × impact assessment.',
  },
  {
    key: 'timeToValue',
    label: 'Time-to-Value',
    weight: 10,
    description: 'Speed to reach measurable operational savings within timeline constraints.',
  },
];

export const DEFAULT_PROFILE: UserProfile = {
  id: 'profile-default-01',
  fullName: 'Operations & Strategy Lead',
  organizationName: 'Bharat Precision MSME Unit',
  role: 'Decision Approver',
  defaultTheme: 'dark',
  preferredCategory: 'manufacturing',
  enableAutoRevision: true,
  criteriaWeights: DEFAULT_CRITERIA_WEIGHTS,
};

const CSV_SAMPLE_TEXT = `Row,Month,Electricity_Grid_INR,Diesel_Backup_INR,Unplanned_Downtime_Hours,Scrap_Rework_Cost_INR,Notes_Illustrative
1,Apr-2025,118500,24000,19,31000,[Illustrative] Summer peak tariff and voltage fluctuation
2,May-2025,124000,28500,22,34500,[Illustrative] High ambient heat increased compressor load
3,Jun-2025,115200,21000,17,29000,[Illustrative] Monsoon feeder trips required DG backup
4,Jul-2025,112800,19500,16,28200,[Illustrative] Shift 2 lathe setup bottlenecks
5,Aug-2025,116400,20500,18,30100,[Illustrative] Manual inspection queue delays
6,Sep-2025,119000,22000,20,32400,[Illustrative] Tool wear variance on CNC line B
7,Oct-2025,121500,23400,21,33800,[Illustrative] Pre-festive overtime shift energy spike
8,Nov-2025,114000,18000,15,27500,[Illustrative] Improved batch scheduling trial
9,Dec-2025,110500,16500,14,26800,[Illustrative] Lower cooling load in winter
10,Jan-2026,113200,17800,15,27900,[Illustrative] Preventive maintenance backlog on press #2
11,Feb-2026,115800,18900,17,29400,[Illustrative] Material handling wait time between bays
12,Mar-2026,120100,21800,19,31600,[Illustrative] Year-end dispatch rush`;

const BRIEF_SAMPLE_TEXT = `ILLUSTRATIVE PLANT OPERATIONS BRIEF (SAMPLE REFERENCE DATA)
Organization: Tier-2 Precision Machining MSME (Illustrative Profile)
Workforce: 42 full-time shop-floor operators, 4 maintenance technicians, 2 shift supervisors
Sanctioned Electrical Load: 95 kVA industrial HT/LT connection; average monthly electricity + DG spend ~INR 1.38 lakh (illustrative)
Usable Unshaded Roof Area: ~3,200 sq. ft. RCC industrial shed roof; structural load capacity verified for ~25 kW solar array
Production Equipment: 6 CNC turning centers, 3 vertical milling machines, 2 hydraulic presses, 1 central screw air compressor (30 HP)
Observed Bottlenecks (Illustrative):
1. Compressed air leakage and peak-hour tariff penalties contribute ~18% of monthly power billing.
2. Manual job-card tracking and unscheduled tool changeovers cause 14-22 hours/month of avoidable machine idle time.
3. Full robotic/PLC cell automation quotes from turnkey integrators range from INR 16 lakh to INR 24 lakh for multi-machine lines, though single-station PLC + sensor retrofits are quoted near INR 4.5-6.5 lakh.
4. Vendor quotes for 20 kW-25 kW grid-tied rooftop solar (before or net of state industrial subsidies) range from INR 8.5 lakh to INR 10.5 lakh with 3.5-4.5 year illustrative payback.
5. Lean workflow standardization, compressed-air leak audit, VFD compressor retrofit, and digital OEE tracking carry an illustrative capex of INR 2.5-4.0 lakh with 6-12 month implementation window.
Note: All figures above are explicitly illustrative sample figures for hackathon demonstration.`;

export const ILLUSTRATIVE_DOCUMENTS: KnowledgeDocument[] = [
  {
    id: 'doc-illustrative-energy-csv',
    name: 'Illustrative_MSME_Energy_Cost_Ledger_FY26.csv',
    fileType: 'csv',
    sizeBytes: Buffer.byteLength(CSV_SAMPLE_TEXT, 'utf8'),
    uploadedAt: new Date('2026-11-20T09:00:00Z').toISOString(),
    summary:
      '[Illustrative Sample] 12-month factory electricity, diesel backup, downtime, and scrap cost ledger (FY26).',
    extractedText: CSV_SAMPLE_TEXT,
    previewLines: CSV_SAMPLE_TEXT.split('\n').slice(0, 13),
    rowCount: 12,
    isIllustrativeSample: true,
    tags: ['Illustrative Sample', 'Energy Audit', 'MSME'],
  },
  {
    id: 'doc-illustrative-ops-brief',
    name: 'Illustrative_Plant_Operations_Brief.txt',
    fileType: 'txt',
    sizeBytes: Buffer.byteLength(BRIEF_SAMPLE_TEXT, 'utf8'),
    uploadedAt: new Date('2026-11-20T09:05:00Z').toISOString(),
    summary:
      '[Illustrative Sample] Shop-floor capacity, roof area, compressor power, and vendor capex ranges for an Indian manufacturing MSME.',
    extractedText: BRIEF_SAMPLE_TEXT,
    previewLines: BRIEF_SAMPLE_TEXT.split('\n').slice(0, 12),
    isIllustrativeSample: true,
    tags: ['Illustrative Sample', 'Operations', 'Capex Ranges'],
  },
];
