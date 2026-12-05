import { NumericalUnit, PracticeQuestion } from '../types/csc';

export interface NumericalValidationResult {
  valid: boolean;
  errorMessage?: string;
  parsedValue?: number;
  roundedLearnerValue?: number;
  roundedCorrectValue?: number;
  isCorrect?: boolean;
}

export function roundToDecimals(value: number, decimals: number): number {
  const safeDecimals = Math.max(0, Math.min(decimals, 8));
  if (!Number.isFinite(value)) return NaN;
  const factor = Math.pow(10, safeDecimals);
  // Use exponential notation shifting to avoid binary floating-point rounding drift (e.g. 1.005)
  const shifted = Number(`${value}e${safeDecimals}`);
  const rounded = Number.isFinite(shifted)
    ? Math.round(shifted) / factor
    : Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function formatNumberWithDecimals(value: number, decimals: number): string {
  const safeDecimals = Math.max(0, Math.min(decimals, 8));
  const rounded = roundToDecimals(value, safeDecimals);
  return rounded.toLocaleString('en-CA', {
    minimumFractionDigits: safeDecimals,
    maximumFractionDigits: safeDecimals,
  });
}

export function formatNumericalWithUnit(
  value: number,
  unit: NumericalUnit | undefined,
  decimals: number | undefined
): string {
  const dec = typeof decimals === 'number' ? decimals : 2;
  const formatted = formatNumberWithDecimals(value, dec);
  switch (unit) {
    case 'dollars':
      return value < 0 ? `-$${formatNumberWithDecimals(Math.abs(value), dec)}` : `$${formatted}`;
    case 'percent':
      return `${formatted}%`;
    case 'percentage points':
      return `${formatted} percentage points`;
    case 'shares':
      return `${formatted} shares`;
    case 'units':
      return `${formatted} units`;
    case 'years':
      return `${formatted} years`;
    case 'ratio':
      return `${formatted} (ratio)`;
    case 'none':
    default:
      return formatted;
  }
}

export function getUnitLabel(unit: NumericalUnit | undefined): string {
  switch (unit) {
    case 'dollars':
      return 'Dollars ($)';
    case 'percent':
      return 'Percent (%)';
    case 'percentage points':
      return 'Percentage points';
    case 'shares':
      return 'Shares';
    case 'units':
      return 'Units';
    case 'years':
      return 'Years';
    case 'ratio':
      return 'Ratio';
    case 'none':
    default:
      return 'Number';
  }
}

function getIncompatibleUnitMessage(unit: NumericalUnit): string {
  switch (unit) {
    case 'dollars':
      return 'This question asks for a dollar amount — please re-enter your answer.';
    case 'percent':
      return 'This question asks for a percentage — please re-enter your answer.';
    case 'percentage points':
      return 'This question asks for percentage points — please re-enter your answer.';
    case 'shares':
      return 'This question asks for a number of shares — please re-enter your answer.';
    case 'units':
      return 'This question asks for a number of units — please re-enter your answer.';
    case 'years':
      return 'This question asks for a number of years — please re-enter your answer.';
    case 'ratio':
      return 'This question asks for a ratio — please re-enter your answer.';
    case 'none':
    default:
      return 'This question asks for a plain numerical value without unit symbols — please re-enter your answer.';
  }
}

export function validateAndCheckNumerical(
  rawInput: string,
  correctValue: number,
  unit: NumericalUnit = 'none',
  decimals = 2
): NumericalValidationResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      valid: false,
      errorMessage: 'Please choose or enter one answer.',
    };
  }

  const hasDollarSymbol = trimmed.includes('$');
  const hasPercentSymbol = trimmed.includes('%');
  const lower = trimmed.toLowerCase();

  const mentionsDollarsWord = /\bdollars?\b/i.test(lower);
  const mentionsPercentWord = /\bper\s*cent\b|\bpercent(age\s+points?)?\b/i.test(lower);
  const mentionsSharesWord = /\bshares?\b/i.test(lower);
  const mentionsUnitsWord = /\bunits?\b/i.test(lower);
  const mentionsYearsWord = /\byears?\b/i.test(lower);

  if (hasDollarSymbol && unit !== 'dollars') {
    return { valid: false, errorMessage: getIncompatibleUnitMessage(unit) };
  }
  if (hasPercentSymbol && unit !== 'percent' && unit !== 'percentage points') {
    return { valid: false, errorMessage: getIncompatibleUnitMessage(unit) };
  }
  if (mentionsDollarsWord && unit !== 'dollars') {
    return { valid: false, errorMessage: getIncompatibleUnitMessage(unit) };
  }
  if (mentionsPercentWord && unit !== 'percent' && unit !== 'percentage points') {
    return { valid: false, errorMessage: getIncompatibleUnitMessage(unit) };
  }
  if (mentionsSharesWord && unit !== 'shares') {
    return { valid: false, errorMessage: getIncompatibleUnitMessage(unit) };
  }
  if (mentionsUnitsWord && unit !== 'units') {
    return { valid: false, errorMessage: getIncompatibleUnitMessage(unit) };
  }
  if (mentionsYearsWord && unit !== 'years') {
    return { valid: false, errorMessage: getIncompatibleUnitMessage(unit) };
  }

  let normalized = trimmed
    .replace(/,/g, '')
    .replace(/\s+/g, '')
    .replace(/dollars?/gi, '')
    .replace(/percentagepoints?/gi, '')
    .replace(/percent/gi, '')
    .replace(/shares?/gi, '');

  if (unit === 'dollars') {
    normalized = normalized.replace(/\$/g, '');
  }
  if (unit === 'percent' || unit === 'percentage points') {
    normalized = normalized.replace(/%/g, '');
  }
  if (unit === 'shares' || unit === 'units') {
    normalized = normalized.replace(/^#/, '');
  }
  if (unit === 'units') {
    normalized = normalized.replace(/units?/gi, '');
  }
  if (unit === 'years') {
    normalized = normalized.replace(/years?/gi, '');
  }

  if (!/^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(normalized)) {
    return {
      valid: false,
      errorMessage: getIncompatibleUnitMessage(unit),
    };
  }

  const parsedValue = Number(normalized);
  if (!Number.isFinite(parsedValue)) {
    return {
      valid: false,
      errorMessage: getIncompatibleUnitMessage(unit),
    };
  }

  const roundedLearnerValue = roundToDecimals(parsedValue, decimals);
  const roundedCorrectValue = roundToDecimals(correctValue, decimals);
  const isCorrect = Math.abs(roundedLearnerValue - roundedCorrectValue) < Math.pow(10, -(decimals + 4));

  return {
    valid: true,
    parsedValue,
    roundedLearnerValue,
    roundedCorrectValue,
    isCorrect,
  };
}

export function getCorrectAnswerDisplay(question: PracticeQuestion): string {
  if (question.format === 'multiple_choice' && question.options && question.correctOption) {
    const idx = ['A', 'B', 'C', 'D'].indexOf(question.correctOption);
    const text = idx >= 0 ? question.options[idx] : '';
    return text ? `${question.correctOption} — ${text}` : question.correctOption;
  }
  if (question.format === 'true_false' && typeof question.correctBoolean === 'boolean') {
    return question.correctBoolean ? 'True' : 'False';
  }
  if (question.format === 'numerical' && typeof question.correctValue === 'number') {
    return formatNumericalWithUnit(question.correctValue, question.unit, question.decimals);
  }
  return 'Unavailable';
}
