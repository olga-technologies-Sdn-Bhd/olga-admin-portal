import type { SciChangeType } from '../api/types';

const changeLabels: Record<SciChangeType, string> = {
  CORE_RULE: 'Scoring rules',
  OPERATIONAL_SETTING: 'Operational settings',
  SCORING_CALIBRATION: 'Scoring calibration',
  FULL_RESCORE: 'Full rescore',
  OUTCOME_CORRECTION: 'Correct an outcome',
};

export const sciChangeLabel = (value: SciChangeType) => changeLabels[value];
