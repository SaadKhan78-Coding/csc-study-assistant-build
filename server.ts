import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const MODEL_NAME = 'gemini-3.5-flash-lite';

const SYSTEM_PROMPT_URL =
  'https://raw.githubusercontent.com/SaadKhan78-Coding/csc-study-assistant-prompts/main/system_prompt_v5.txt';
const KNOWLEDGE_BASE_URL =
  'https://raw.githubusercontent.com/SaadKhan78-Coding/csc-study-assistant-prompts/main/csc_knowledge_base.md';

const ALLOWED_DIFFICULTIES = new Set(['Easy', 'Medium', 'Hard']);
const ALLOWED_FORMATS = new Set(['Multiple-choice', 'True-or-false', 'Numerical', 'Mixed']);
const ALLOWED_UNITS = new Set([
  'dollars',
  'percent',
  'percentage points',
  'shares',
  'units',
  'years',
  'ratio',
  'none',
]);

interface ParsedTopic {
  topicId: string;
  title: string;
  section: number;
  chapter: number;
  supportsNumerical: boolean;
}

interface KnowledgeBaseState {
  available: boolean;
  systemInstruction: string;
  topics: ParsedTopic[];
  loadedAt: string | null;
  error: string | null;
}

interface CalculationSteps {
  formula: string;
  substitution: string;
  unroundedResult: string;
  roundedResult: string;
}

interface GeneratedQuestion {
  topicId: string;
  topicTitle: string;
  format: 'multiple_choice' | 'true_false' | 'numerical';
  question: string;
  options?: string[];
  correctOption?: 'A' | 'B' | 'C' | 'D';
  correctBoolean?: boolean;
  correctValue?: number;
  unit?: 'dollars' | 'percent' | 'percentage points' | 'shares' | 'units' | 'years' | 'ratio' | 'none';
  decimals?: number;
  explanation: string;
  calculation?: CalculationSteps;
  reasoningSteps: number;
  difficultyCheck: string;
}

interface MissedTopicInput {
  topicId: string;
  topicTitle: string;
  count: number;
}

const kbState: KnowledgeBaseState = {
  available: false,
  systemInstruction: '',
  topics: [],
  loadedAt: null,
  error: null,
};

function parseKnowledgeBaseTopics(markdown: string): ParsedTopic[] {
  const lines = markdown.split(/\r?\n/);
  let currentSection = 0;
  let currentChapter = 0;
  const rawTopics: Array<{
    topicId: string;
    title: string;
    section: number;
    chapter: number;
    bodyLines: string[];
  }> = [];

  for (const line of lines) {
    const secMatch = line.match(/^#\s+Section\s+(\d+)\b/i);
    if (secMatch) {
      currentSection = Number(secMatch[1]);
      continue;
    }
    const chapMatch = line.match(/^##\s+Chapter\s+(\d+)\b/i);
    if (chapMatch) {
      currentChapter = Number(chapMatch[1]);
      continue;
    }
    const topicMatch = line.match(/^###\s+(\d+\.\d+)\s+[—–-]\s+(.+)$/);
    if (topicMatch && currentSection > 0) {
      rawTopics.push({
        topicId: topicMatch[1].trim(),
        title: topicMatch[2].trim(),
        section: currentSection,
        chapter: currentChapter,
        bodyLines: [],
      });
      continue;
    }
    if (rawTopics.length > 0 && !line.startsWith('#')) {
      rawTopics[rawTopics.length - 1].bodyLines.push(line);
    }
  }

  return rawTopics.map((t) => {
    const body = t.bodyLines.join('\n');
    const supportsNumerical =
      /=|\bformula\b|\bcalculation\b|\bworked example\b|\bdivided by\b|\bmultiplied by\b/i.test(
        body
      );
    return {
      topicId: t.topicId,
      title: t.title,
      section: t.section,
      chapter: t.chapter,
      supportsNumerical,
    };
  });
}

async function fetchRemoteText(url: string): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} fetching ${url}`);
    }
    const text = await response.text();
    if (!text || text.trim().length === 0) {
      throw new Error(`Empty response from ${url}`);
    }
    return text;
  } finally {
    clearTimeout(timeout);
  }
}

async function loadKnowledgeBase(): Promise<boolean> {
  try {
    const [systemPromptText, knowledgeBaseText] = await Promise.all([
      fetchRemoteText(SYSTEM_PROMPT_URL),
      fetchRemoteText(KNOWLEDGE_BASE_URL),
    ]);
    const parsedTopics = parseKnowledgeBaseTopics(knowledgeBaseText);
    if (parsedTopics.length === 0) {
      throw new Error('Parsed 0 topics from knowledge base.');
    }
    kbState.systemInstruction = `${systemPromptText}\n\n# Supplied CSC Knowledge Base\n\n${knowledgeBaseText}`;
    kbState.topics = parsedTopics;
    kbState.available = true;
    kbState.loadedAt = new Date().toISOString();
    kbState.error = null;
    return true;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown fetch error';
    console.error('Failed to load CSC prompt or knowledge base:', message);
    kbState.available = false;
    kbState.systemInstruction = '';
    kbState.topics = [];
    kbState.error = 'Knowledge base unavailable. Practice is paused until access is restored.';
    return false;
  }
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function stripOptionPrefix(option: string): string {
  return option.replace(/^[A-Da-d][\)\.\:\-]\s+/, '').trim();
}

function mapFormatPreferenceToApi(pref: string): 'multiple_choice' | 'true_false' | 'numerical' | null {
  if (pref === 'Multiple-choice') return 'multiple_choice';
  if (pref === 'True-or-false') return 'true_false';
  if (pref === 'Numerical') return 'numerical';
  return null;
}

function evaluateArithmeticExpression(expr: string): number {
  const trimmed = expr.trim();
  if (!trimmed || trimmed.length > 500) {
    throw new Error('answerExpression is empty or too long.');
  }
  if (/[^0-9+\-*/^().\s]/.test(trimmed)) {
    throw new Error('answerExpression contains disallowed characters.');
  }

  const tokens: string[] = [];
  let i = 0;
  while (i < trimmed.length) {
    const ch = trimmed[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if ('+-*/^()'.includes(ch)) {
      tokens.push(ch);
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      let dotCount = 0;
      while (i < trimmed.length && /[0-9.]/.test(trimmed[i])) {
        if (trimmed[i] === '.') dotCount += 1;
        numStr += trimmed[i];
        i += 1;
      }
      if (dotCount > 1 || numStr === '.' || !/^\d+(\.\d+)?$|^\.\d+$/.test(numStr)) {
        throw new Error(`Invalid number token in answerExpression: ${numStr}`);
      }
      tokens.push(numStr);
      continue;
    }
    throw new Error(`Unexpected character in answerExpression: ${ch}`);
  }

  if (tokens.length === 0) {
    throw new Error('No tokens in answerExpression.');
  }

  let pos = 0;
  let depth = 0;
  const MAX_DEPTH = 64;

  function parseExpr(): number {
    let left = parseTerm();
    while (pos < tokens.length && (tokens[pos] === '+' || tokens[pos] === '-')) {
      const op = tokens[pos++];
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
      if (!Number.isFinite(left)) throw new Error('Non-finite intermediate value.');
    }
    return left;
  }

  function parseTerm(): number {
    let left = parseUnary();
    while (pos < tokens.length && (tokens[pos] === '*' || tokens[pos] === '/')) {
      const op = tokens[pos++];
      const right = parseUnary();
      if (op === '/') {
        if (right === 0) throw new Error('Division by zero in answerExpression.');
        left = left / right;
      } else {
        left = left * right;
      }
      if (!Number.isFinite(left)) throw new Error('Non-finite intermediate value.');
    }
    return left;
  }

  function parseUnary(): number {
    if (pos < tokens.length && (tokens[pos] === '+' || tokens[pos] === '-')) {
      const op = tokens[pos++];
      if (depth >= MAX_DEPTH) throw new Error('Expression nesting too deep.');
      depth += 1;
      const val = parseUnary();
      depth -= 1;
      return op === '-' ? -val : val;
    }
    return parsePower();
  }

  function parsePower(): number {
    const base = parsePrimary();
    if (pos < tokens.length && tokens[pos] === '^') {
      pos += 1;
      if (depth >= MAX_DEPTH) throw new Error('Expression nesting too deep.');
      depth += 1;
      const exp = parseUnary();
      depth -= 1;
      const res = Math.pow(base, exp);
      if (!Number.isFinite(res)) throw new Error('Non-finite power result.');
      return res;
    }
    return base;
  }

  function parsePrimary(): number {
    if (pos >= tokens.length) {
      throw new Error('Unexpected end of expression.');
    }
    const tok = tokens[pos];
    if (tok === '(') {
      if (depth >= MAX_DEPTH) throw new Error('Expression nesting too deep.');
      pos += 1;
      depth += 1;
      const val = parseExpr();
      depth -= 1;
      if (pos >= tokens.length || tokens[pos] !== ')') {
        throw new Error('Unmatched opening parenthesis.');
      }
      pos += 1;
      return val;
    }
    if ('+-*/^)'.includes(tok)) {
      throw new Error(`Unexpected token in answerExpression: ${tok}`);
    }
    pos += 1;
    const num = Number(tok);
    if (!Number.isFinite(num)) {
      throw new Error(`Invalid numeric value: ${tok}`);
    }
    return num;
  }

  const result = parseExpr();
  if (pos !== tokens.length) {
    throw new Error(`Unexpected trailing token in answerExpression: ${tokens[pos]}`);
  }
  if (!Number.isFinite(result)) {
    throw new Error('Evaluated answerExpression is not finite.');
  }
  return Object.is(result, -0) ? 0 : result;
}

function roundToDecimalsServer(value: number, decimals: number): number {
  const safeDecimals = Math.max(0, Math.min(decimals, 8));
  const factor = Math.pow(10, safeDecimals);
  const shifted = Number(`${value}e${safeDecimals}`);
  const rounded = Number.isFinite(shifted)
    ? Math.round(shifted) / factor
    : Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function formatServerNumericalWithUnit(
  value: number,
  unit: string,
  decimals: number,
  isUnrounded: boolean
): string {
  let numStr: string;
  if (isUnrounded) {
    const precisionDigits = Math.min(Math.max(decimals + 4, 6), 8);
    const trimmedVal = Number(value.toFixed(precisionDigits));
    numStr = trimmedVal.toLocaleString('en-CA', {
      minimumFractionDigits: 0,
      maximumFractionDigits: precisionDigits,
    });
  } else {
    const rounded = roundToDecimalsServer(value, decimals);
    numStr = rounded.toLocaleString('en-CA', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  }

  switch (unit) {
    case 'dollars': {
      if (value < 0) {
        return `-$${numStr.replace(/^-/, '')}`;
      }
      return `$${numStr}`;
    }
    case 'percent':
      return `${numStr}%`;
    case 'percentage points':
      return `${numStr} percentage points`;
    case 'shares':
      return `${numStr} shares`;
    case 'units':
      return `${numStr} units`;
    case 'years':
      return `${numStr} years`;
    case 'ratio':
      return `${numStr} (ratio)`;
    case 'none':
    default:
      return numStr;
  }
}

function validateGeneratedQuestion(
  raw: unknown,
  expectedFormat: 'multiple_choice' | 'true_false' | 'numerical' | null,
  expectedTopic: ParsedTopic | null,
  difficulty: string,
  strictFormatCheck: boolean
): GeneratedQuestion {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Response is not a JSON object.');
  }
  const obj = raw as Record<string, unknown>;

  const topicId = typeof obj.topicId === 'string' ? obj.topicId.trim() : '';
  let topicTitle = typeof obj.topicTitle === 'string' ? obj.topicTitle.trim() : '';
  const format = obj.format;
  const question = typeof obj.question === 'string' ? obj.question.trim() : '';
  const explanation = typeof obj.explanation === 'string' ? obj.explanation.trim() : '';

  if (!topicId || !topicTitle || !question || !explanation) {
    throw new Error('Missing required question fields.');
  }

  if (expectedTopic) {
    if (topicId !== expectedTopic.topicId) {
      throw new Error(
        `Topic mismatch: expected Topic ${expectedTopic.topicId} (${expectedTopic.title}), got ${topicId}.`
      );
    }
    topicTitle = expectedTopic.title;
  }

  if (format !== 'multiple_choice' && format !== 'true_false' && format !== 'numerical') {
    throw new Error(`Invalid format: ${String(format)}`);
  }

  if (strictFormatCheck && expectedFormat && format !== expectedFormat) {
    throw new Error(`Expected format ${expectedFormat}, got ${format}`);
  }

  const reasoningSteps =
    typeof obj.reasoningSteps === 'number' && Number.isInteger(obj.reasoningSteps)
      ? obj.reasoningSteps
      : -1;
  const difficultyCheck =
    typeof obj.difficultyCheck === 'string' ? obj.difficultyCheck.trim() : '';

  if (reasoningSteps < 0 || !difficultyCheck) {
    throw new Error('Missing reasoningSteps or difficultyCheck.');
  }
  if (difficulty === 'Hard' && reasoningSteps < 2) {
    throw new Error(
      `Hard question rejected: reasoningSteps must be >= 2 (got ${reasoningSteps}).`
    );
  }
  if (difficulty === 'Medium' && reasoningSteps < 1) {
    throw new Error(
      `Medium question rejected: reasoningSteps must be >= 1 (got ${reasoningSteps}).`
    );
  }

  if (format === 'multiple_choice') {
    if (!Array.isArray(obj.options) || obj.options.length !== 4) {
      throw new Error('Multiple-choice question must have exactly 4 options.');
    }
    const cleanedOptions = obj.options.map((opt) =>
      typeof opt === 'string' ? stripOptionPrefix(opt) : ''
    );
    if (cleanedOptions.some((opt) => opt.length === 0)) {
      throw new Error('Multiple-choice options must be non-empty strings.');
    }
    const uniqueCount = new Set(cleanedOptions.map((opt) => opt.toLowerCase())).size;
    if (uniqueCount !== 4) {
      throw new Error('Multiple-choice options must be 4 distinct choices.');
    }
    const correctOption = obj.correctOption;
    if (
      correctOption !== 'A' &&
      correctOption !== 'B' &&
      correctOption !== 'C' &&
      correctOption !== 'D'
    ) {
      throw new Error('Multiple-choice question missing valid correctOption.');
    }
    return {
      topicId,
      topicTitle,
      format,
      question,
      options: cleanedOptions,
      correctOption,
      explanation,
      reasoningSteps,
      difficultyCheck,
    };
  }

  if (format === 'true_false') {
    if (typeof obj.correctBoolean !== 'boolean') {
      throw new Error('True-or-false question missing boolean correctBoolean.');
    }
    return {
      topicId,
      topicTitle,
      format,
      question,
      correctBoolean: obj.correctBoolean,
      explanation,
      reasoningSteps,
      difficultyCheck,
    };
  }

  // numerical
  if (typeof obj.correctValue !== 'number' || !Number.isFinite(obj.correctValue)) {
    throw new Error('Numerical question missing finite correctValue.');
  }
  const unit = typeof obj.unit === 'string' ? obj.unit : '';
  if (!ALLOWED_UNITS.has(unit)) {
    throw new Error(`Invalid numerical unit: ${unit}`);
  }
  const decimals =
    typeof obj.decimals === 'number' && Number.isInteger(obj.decimals) && obj.decimals >= 0
      ? Math.min(obj.decimals, 6)
      : 2;

  const answerExpression =
    typeof obj.answerExpression === 'string' ? obj.answerExpression.trim() : '';
  if (!answerExpression) {
    throw new Error('Numerical question missing answerExpression.');
  }

  const evaluatedValue = evaluateArithmeticExpression(answerExpression);
  const tolerance = 0.5 * Math.pow(10, -decimals);
  if (Math.abs(evaluatedValue - obj.correctValue) > tolerance) {
    throw new Error(
      `Arithmetic mismatch: answerExpression evaluated to ${evaluatedValue}, while model correctValue was ${obj.correctValue} (diff > ${tolerance}).`
    );
  }

  const rawCalc = obj.calculation;
  if (!rawCalc || typeof rawCalc !== 'object') {
    throw new Error('Numerical question missing structured calculation object.');
  }
  const calcObj = rawCalc as Record<string, unknown>;
  const formula = typeof calcObj.formula === 'string' ? calcObj.formula.trim() : '';
  const substitution =
    typeof calcObj.substitution === 'string' ? calcObj.substitution.trim() : '';

  if (!formula || !substitution) {
    throw new Error('Numerical calculation must include formula and substitution.');
  }

  return {
    topicId,
    topicTitle,
    format,
    question,
    correctValue: evaluatedValue,
    unit: unit as GeneratedQuestion['unit'],
    decimals,
    explanation,
    calculation: {
      formula,
      substitution,
      unroundedResult: formatServerNumericalWithUnit(evaluatedValue, unit, decimals, true),
      roundedResult: formatServerNumericalWithUnit(evaluatedValue, unit, decimals, false),
    },
    reasoningSteps,
    difficultyCheck,
  };
}

async function runWithSingleRetry<T>(
  fn: (attempt: number, previousError?: string) => Promise<T>
): Promise<T> {
  try {
    return await fn(1);
  } catch (firstErr) {
    const reason = firstErr instanceof Error ? firstErr.message : String(firstErr);
    console.warn('Gemini call attempt 1 failed, retrying once:', reason);
    return await fn(2, reason);
  }
}

const app = express();
app.use(express.json({ limit: '256kb' }));

app.get('/api/status', async (_req: Request, res: Response) => {
  if (!kbState.available) {
    await loadKnowledgeBase();
  }
  res.json({
    available: kbState.available,
    error: kbState.error,
    topics: kbState.topics,
  });
});

app.post('/api/knowledge-base/retry', async (_req: Request, res: Response) => {
  const ok = await loadKnowledgeBase();
  res.status(ok ? 200 : 503).json({
    available: kbState.available,
    error: kbState.error,
    topics: kbState.topics,
  });
});

app.post('/api/question', async (req: Request, res: Response) => {
  if (!kbState.available) {
    res.status(503).json({
      error: 'Knowledge base unavailable. Practice is paused until access is restored.',
    });
    return;
  }

  const body = req.body as Record<string, unknown>;
  const sectionNumber = Number(body.sectionNumber);
  const sectionName = typeof body.sectionName === 'string' ? body.sectionName.trim() : '';
  const difficulty = typeof body.difficulty === 'string' ? body.difficulty : '';
  const formatPreference = typeof body.formatPreference === 'string' ? body.formatPreference : '';
  const focusMissedOnly = Boolean(body.focusMissedOnly);

  if (
    !Number.isInteger(sectionNumber) ||
    sectionNumber < 1 ||
    sectionNumber > 8 ||
    !sectionName ||
    !ALLOWED_DIFFICULTIES.has(difficulty) ||
    !ALLOWED_FORMATS.has(formatPreference)
  ) {
    res.status(400).json({ error: 'Invalid practice preferences.' });
    return;
  }

  const usedTopicIds = Array.isArray(body.usedTopicIds)
    ? body.usedTopicIds.filter((t): t is string => typeof t === 'string').slice(-60)
    : [];
  const usedQuestionStems = Array.isArray(body.usedQuestionStems)
    ? body.usedQuestionStems.filter((s): s is string => typeof s === 'string').slice(-35)
    : [];
  const missedTopics: MissedTopicInput[] = Array.isArray(body.missedTopics)
    ? body.missedTopics
        .filter(
          (m): m is MissedTopicInput =>
            Boolean(m) &&
            typeof m === 'object' &&
            typeof (m as MissedTopicInput).topicId === 'string' &&
            typeof (m as MissedTopicInput).topicTitle === 'string'
        )
        .slice(0, 20)
    : [];

  const sectionTopics = kbState.topics.filter((t) => t.section === sectionNumber);
  const requestedTopicId =
    typeof body.targetTopicId === 'string' ? body.targetTopicId.trim() : '';

  let targetTopic: ParsedTopic | null = null;
  if (requestedTopicId) {
    targetTopic =
      sectionTopics.find((t) => t.topicId === requestedTopicId) ?? null;
    if (!targetTopic) {
      res.status(400).json({ error: 'Invalid targetTopicId for selected section.' });
      return;
    }
  } else if (sectionTopics.length > 0) {
    const usedSet = new Set(usedTopicIds);
    const unused = sectionTopics.filter((t) => !usedSet.has(t.topicId));
    const pool = unused.length > 0 ? unused : sectionTopics;
    targetTopic = pool[Math.floor(Math.random() * pool.length)];
  }

  const requestedTargetFormat =
    body.targetFormat === 'multiple_choice' ||
    body.targetFormat === 'true_false' ||
    body.targetFormat === 'numerical'
      ? body.targetFormat
      : null;

  const explicitFormat = mapFormatPreferenceToApi(formatPreference);
  const expectedFormat = explicitFormat ?? requestedTargetFormat;

  try {
    const ai = getGeminiClient();

    const question = await runWithSingleRetry(async (attempt, previousError) => {
      // On Mixed retry after a numerical/calibration rejection, allow another format for this topic if needed
      const enforceFormatStrictly =
        explicitFormat !== null ||
        attempt === 1 ||
        (previousError !== undefined &&
          !previousError.includes('Arithmetic') &&
          !previousError.includes('answerExpression') &&
          !previousError.includes('rejected'));

      const effectiveExpectedFormat = enforceFormatStrictly ? expectedFormat : null;

      const promptParts = [
        `Generate one original CSC practice question as JSON matching the response schema.`,
        `Selected Curriculum Section: Section ${sectionNumber} — ${sectionName}`,
      ];

      if (targetTopic) {
        promptParts.push(
          `Write the question on Topic ${targetTopic.topicId} — ${targetTopic.title}. Set "topicId" to "${targetTopic.topicId}" and "topicTitle" to "${targetTopic.title}".`
        );
      }

      promptParts.push(
        `Selected Difficulty: ${difficulty}`,
        `Difficulty Rules (strictly enforce):
- Easy: recall of a fact or definition (reasoningSteps = 0).
- Medium: apply one concept or formula to a scenario or calculation — not pure definition recall (reasoningSteps >= 1).
- Hard: connect two or more distinct concepts OR require at least two dependent calculation steps — never a single-step calculation or simple definition (reasoningSteps >= 2).`,
        `Selected Format Preference: ${formatPreference}${
          effectiveExpectedFormat
            ? ` (must use format "${effectiveExpectedFormat}")`
            : ' (choose an appropriate format for this topic: multiple_choice, true_false, or numerical)'
        }`
      );

      if (focusMissedOnly && missedTopics.length > 0) {
        promptParts.push(
          `Previously missed topics in this session: ${missedTopics
            .map((m) => `${m.topicId} ${m.topicTitle}`)
            .join('; ')}`
        );
      } else if (missedTopics.length > 0) {
        promptParts.push(
          `Previously missed topics in this session: ${missedTopics
            .map((m) => `${m.topicId} (${m.count} missed)`)
            .join(', ')}`
        );
      }

      if (usedTopicIds.length > 0) {
        promptParts.push(
          `Topics already covered in this session: ${usedTopicIds.join(', ')}`
        );
      }

      if (usedQuestionStems.length > 0) {
        promptParts.push(
          `Previously asked questions to avoid repeating:\n- ${usedQuestionStems.join('\n- ')}`
        );
      }

      promptParts.push(
        `Requirements:`,
        targetTopic
          ? `- Ground the question, topicId ("${targetTopic.topicId}"), topicTitle ("${targetTopic.title}"), and explanation strictly in Topic ${targetTopic.topicId} of Section ${sectionNumber} in the Supplied CSC Knowledge Base.`
          : `- Ground the question, topicId, topicTitle, and explanation strictly in Section ${sectionNumber} of the Supplied CSC Knowledge Base.`,
        `- Originality: Do NOT reuse the worked-example numbers or scenarios from the knowledge base (for example, do not use $150 current assets / $100 current liabilities, $40 coupon / $800 price, or other verbatim worked-example figures). Always invent fresh, realistic hypothetical values.`,
        `- Do NOT reveal the answer or include an example value matching the answer inside the question text.`,
        `- Set "reasoningSteps" to the integer count of distinct reasoning or calculation steps required (0 = recall/definition, 1 = applying one concept or formula, 2+ = connecting two or more concepts or two or more dependent calculation steps).`,
        `- Set "difficultyCheck" to one concise sentence verifying why this question meets the ${difficulty} rule.`,
        `- For multiple_choice: return 4 distinct option strings in "options" without A/B/C/D letter prefixes, and set "correctOption" to "A", "B", "C", or "D".`,
        `- For true_false: state a clear declarative sentence in "question" and set "correctBoolean".`,
        `- For numerical: state all required figures, assumptions, unit, and rounding instructions in "question"; set "correctValue" to the unrounded numeric result, "unit" to the required unit, "decimals" to the integer decimal precision, and "calculation" as an object with four separate string fields: "formula", "substitution", "unroundedResult", and "roundedResult". Only ask numerical questions whose answer has a direct closed-form arithmetic formula using the numbers given in the question (for example, bond price from yield, total return, after-tax return, portfolio return/beta, margin calculation, or approximate YTM — do NOT ask for exact multi-period YTM or IRR of 3+ periods since those require iterative root-finding). Provide "answerExpression": a plain arithmetic expression computing the exact unrounded answer purely from the question inputs using ONLY numbers, +, -, *, /, ^, and parentheses (e.g. "30/(1.04)^1 + 30/(1.04)^2 + 30/(1.04)^3 + 1030/(1.04)^4"). For percentage or percentage-point answers, "answerExpression" must already evaluate to the percentage value (e.g. "(60/960)*100", not "60/960"). Do not use any letters, $, %, commas, or = inside "answerExpression".`
      );

      if (attempt === 2) {
        promptParts.push(
          `IMPORTANT REGENERATION NOTICE: Your previous attempt was rejected (${previousError ?? 'validation failure'}).${
            targetTopic
              ? ` You MUST write this question strictly on Topic ${targetTopic.topicId} — ${targetTopic.title} and set "topicId": "${targetTopic.topicId}".`
              : ''
          } Strictly satisfy "${difficulty}" difficulty rules (Easy=0 steps recall; Medium>=1 step applying one concept/formula; Hard>=2 steps connecting 2+ concepts or 2+ dependent calculation steps)${
            effectiveExpectedFormat ? ` and strictly use format "${effectiveExpectedFormat}"` : ''
          }. For numerical questions, ensure "answerExpression" uses only numbers, +, -, *, /, ^, and parentheses and matches "correctValue".`
        );
      }

      const schemaRequired = [
        'topicId',
        'topicTitle',
        'format',
        'question',
        'explanation',
        'reasoningSteps',
        'difficultyCheck',
      ];
      if (effectiveExpectedFormat === 'multiple_choice') {
        schemaRequired.push('options', 'correctOption');
      } else if (effectiveExpectedFormat === 'true_false') {
        schemaRequired.push('correctBoolean');
      } else if (effectiveExpectedFormat === 'numerical') {
        schemaRequired.push(
          'correctValue',
          'answerExpression',
          'unit',
          'decimals',
          'calculation'
        );
      }

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: promptParts.join('\n\n'),
        config: {
          systemInstruction: kbState.systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              topicId: { type: Type.STRING },
              topicTitle: { type: Type.STRING },
              format: {
                type: Type.STRING,
                enum: ['multiple_choice', 'true_false', 'numerical'],
              },
              question: { type: Type.STRING },
              options: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              correctOption: {
                type: Type.STRING,
                enum: ['A', 'B', 'C', 'D'],
              },
              correctBoolean: { type: Type.BOOLEAN },
              correctValue: { type: Type.NUMBER },
              answerExpression: {
                type: Type.STRING,
                description:
                  'Required whenever format is "numerical": plain arithmetic expression computing the unrounded answer purely from the question inputs using only numbers, +, -, *, /, ^, and parentheses.',
              },
              unit: {
                type: Type.STRING,
                enum: [
                  'dollars',
                  'percent',
                  'percentage points',
                  'shares',
                  'units',
                  'years',
                  'ratio',
                  'none',
                ],
              },
              decimals: { type: Type.INTEGER },
              explanation: { type: Type.STRING },
              calculation: {
                type: Type.OBJECT,
                properties: {
                  formula: { type: Type.STRING },
                  substitution: { type: Type.STRING },
                  unroundedResult: { type: Type.STRING },
                  roundedResult: { type: Type.STRING },
                },
                required: ['formula', 'substitution', 'unroundedResult', 'roundedResult'],
              },
              reasoningSteps: { type: Type.INTEGER },
              difficultyCheck: { type: Type.STRING },
            },
            required: schemaRequired,
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new Error('Empty response from Gemini.');
      }
      const parsed: unknown = JSON.parse(rawText);
      return validateGeneratedQuestion(
        parsed,
        effectiveExpectedFormat,
        targetTopic,
        difficulty,
        enforceFormatStrictly
      );
    });

    res.json(question);
  } catch (err) {
    console.error('Question generation error:', err);
    res.status(502).json({
      error: "Couldn't generate a question — try again",
    });
  }
});

app.post('/api/explain-error', async (req: Request, res: Response) => {
  if (!kbState.available) {
    res.status(503).json({
      error: 'Knowledge base unavailable. Practice is paused until access is restored.',
    });
    return;
  }

  const body = req.body as Record<string, unknown>;
  const topicId = typeof body.topicId === 'string' ? body.topicId.trim() : '';
  const topicTitle = typeof body.topicTitle === 'string' ? body.topicTitle.trim() : '';
  const format = typeof body.format === 'string' ? body.format.trim() : '';
  const question = typeof body.question === 'string' ? body.question.trim() : '';
  const learnerAnswer = typeof body.learnerAnswer === 'string' ? body.learnerAnswer.trim() : '';
  const correctAnswer = typeof body.correctAnswer === 'string' ? body.correctAnswer.trim() : '';
  const options = Array.isArray(body.options)
    ? body.options.filter((o): o is string => typeof o === 'string')
    : undefined;

  if (!topicId || !question || !learnerAnswer || !correctAnswer) {
    res.status(400).json({ error: 'Missing required fields for error explanation.' });
    return;
  }

  try {
    const ai = getGeminiClient();

    const result = await runWithSingleRetry(async () => {
      const promptLines = [
        `The learner answered a CSC practice question incorrectly.`,
        `Topic: ${topicId} — ${topicTitle}`,
        `Format: ${format}`,
        `Question: ${question}`,
      ];
      if (options && options.length === 4) {
        const letters = ['A', 'B', 'C', 'D'];
        promptLines.push(
          `Options:\n${options.map((o, i) => `${letters[i]}: ${o}`).join('\n')}`
        );
      }
      promptLines.push(
        `Your answer: ${learnerAnswer}`,
        `Correct answer: ${correctAnswer}`,
        `In 2 to 3 concise sentences, speak directly to the learner in the second person ("you", "your", e.g. "You may have divided by the face value...") and never refer to "the learner" in the third person. Identify the likely conceptual misunderstanding or calculation mistake that could lead to that answer, without assuming their exact thought process. Ground your note in Topic ${topicId}.`
      );

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: promptLines.join('\n\n'),
        config: {
          systemInstruction: kbState.systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              errorExplanation: { type: Type.STRING },
            },
            required: ['errorExplanation'],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new Error('Empty error-explanation response.');
      }
      const parsed = JSON.parse(rawText) as { errorExplanation?: unknown };
      if (typeof parsed.errorExplanation !== 'string' || !parsed.errorExplanation.trim()) {
        throw new Error('Invalid errorExplanation field.');
      }
      return { errorExplanation: parsed.errorExplanation.trim() };
    });

    res.json(result);
  } catch (err) {
    console.error('Explain error route failed:', err);
    res.status(502).json({
      error: "Couldn't load error analysis — please review the explanation above.",
    });
  }
});

app.post('/api/review-summary', async (req: Request, res: Response) => {
  if (!kbState.available) {
    res.status(503).json({
      error: 'Knowledge base unavailable. Practice is paused until access is restored.',
    });
    return;
  }

  const body = req.body as Record<string, unknown>;
  const sectionNumber = Number(body.sectionNumber);
  const sectionName = typeof body.sectionName === 'string' ? body.sectionName.trim() : '';
  const totalGraded = Number(body.totalGraded);
  const correctCount = Number(body.correctCount);
  const missedTopics: MissedTopicInput[] = Array.isArray(body.missedTopics)
    ? body.missedTopics
        .filter(
          (m): m is MissedTopicInput =>
            Boolean(m) &&
            typeof m === 'object' &&
            typeof (m as MissedTopicInput).topicId === 'string' &&
            typeof (m as MissedTopicInput).topicTitle === 'string' &&
            typeof (m as MissedTopicInput).count === 'number'
        )
        .slice(0, 30)
    : [];

  const practisedSections = Array.isArray(body.practisedSections)
    ? body.practisedSections
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= 8)
    : [];

  if (!Number.isInteger(sectionNumber) || sectionNumber < 1 || sectionNumber > 8 || !sectionName) {
    res.status(400).json({ error: 'Invalid session summary parameters.' });
    return;
  }

  try {
    const ai = getGeminiClient();

    const result = await runWithSingleRetry(async () => {
      const missedSummary =
        missedTopics.length > 0
          ? missedTopics.map((m) => `- Topic ${m.topicId}: ${m.topicTitle} (${m.count} missed)`).join('\n')
          : 'None — no topics were missed in graded attempts.';

      const sectionsLine =
        practisedSections.length > 0
          ? `Sections practised: ${practisedSections.join(', ')} (most recent: Section ${sectionNumber} — ${sectionName})`
          : `Section practised: Section ${sectionNumber} — ${sectionName}`;

      const prompt = [
        `Provide 2 to 4 short, practical study suggestions for the learner based on their completed CSC practice session.`,
        sectionsLine,
        `Valid graded attempts: ${Number.isFinite(totalGraded) ? totalGraded : 0}`,
        `Correct answers: ${Number.isFinite(correctCount) ? correctCount : 0}`,
        `Missed topics:\n${missedSummary}`,
        `If topics were missed, turn the missed topics into 2 to 4 focused study recommendations referencing the specific topic numbers and concepts from the knowledge base. If nothing was missed (or no questions were graded), provide 2 to 4 concise next-step study suggestions for the practised section(s) or advancing through the curriculum.`,
      ].join('\n\n');

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          systemInstruction: kbState.systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              suggestions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['suggestions'],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new Error('Empty review-summary response.');
      }
      const parsed = JSON.parse(rawText) as { suggestions?: unknown };
      if (!Array.isArray(parsed.suggestions)) {
        throw new Error('Invalid suggestions array.');
      }
      const cleaned = parsed.suggestions
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .map((s) => s.trim())
        .slice(0, 4);

      if (cleaned.length === 0) {
        throw new Error('No suggestions returned.');
      }
      return { suggestions: cleaned };
    });

    res.json(result);
  } catch (err) {
    console.error('Review summary route failed:', err);
    res.status(502).json({
      error: "Couldn't generate study recommendations — please try again.",
    });
  }
});

async function startServer(): Promise<void> {
  await loadKnowledgeBase();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CSC Study Assistant server listening on http://localhost:${PORT}`);
    console.log(`Knowledge base available: ${kbState.available}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
