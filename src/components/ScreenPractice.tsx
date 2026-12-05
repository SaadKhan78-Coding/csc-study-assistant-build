import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  Flag,
  RotateCcw,
  SkipForward,
  SlidersHorizontal,
  XCircle,
} from 'lucide-react';
import {
  ActiveAttemptFeedback,
  CurriculumSection,
  DifficultyLevel,
  FormatPreference,
  PracticeQuestion,
  QuestionFormat,
  QuestionLifecycleStatus,
} from '../types/csc';
import {
  formatNumericalWithUnit,
  getCorrectAnswerDisplay,
  getUnitLabel,
  validateAndCheckNumerical,
} from '../utils/answerValidation';

interface ScreenPracticeProps {
  section: CurriculumSection;
  difficulty: DifficultyLevel;
  formatPreference: FormatPreference;
  focusMissedOnly: boolean;
  question: PracticeQuestion | null;
  questionLoading: boolean;
  questionError: string | null;
  questionStatus: QuestionLifecycleStatus;
  feedback: ActiveAttemptFeedback | null;
  gradedCount: number;
  correctCount: number;
  onRetryQuestion: () => void;
  onSubmitAnswer: (payload: {
    isCorrect: boolean;
    learnerAnswerDisplay: string;
    correctAnswerDisplay: string;
    rawLearnerAnswerForExplain: string;
  }) => void;
  onRetryErrorExplanation: () => void;
  onNextQuestion: () => void;
  onSkipQuestion: () => void;
  onShowAnswer: () => void;
  onReportQuestion: () => void;
  onChangeSettings: () => void;
  onFinishSession: () => void;
}

const OPTION_LETTERS: Array<'A' | 'B' | 'C' | 'D'> = ['A', 'B', 'C', 'D'];

function formatLabelForQuestion(format: QuestionFormat): string {
  if (format === 'multiple_choice') return 'Multiple-choice';
  if (format === 'true_false') return 'True or false';
  return 'Numerical';
}

function getRoundingHint(decimals: number | undefined): string {
  const dec = typeof decimals === 'number' ? decimals : 2;
  if (dec === 0) {
    return 'Round to the nearest whole number.';
  }
  if (dec === 1) {
    return 'Round to 1 decimal place.';
  }
  return `Round to ${dec} decimal places.`;
}

export default function ScreenPractice({
  section,
  difficulty,
  formatPreference,
  focusMissedOnly,
  question,
  questionLoading,
  questionError,
  questionStatus,
  feedback,
  gradedCount,
  correctCount,
  onRetryQuestion,
  onSubmitAnswer,
  onRetryErrorExplanation,
  onNextQuestion,
  onSkipQuestion,
  onShowAnswer,
  onReportQuestion,
  onChangeSettings,
  onFinishSession,
}: ScreenPracticeProps) {
  const [selectedOption, setSelectedOption] = useState<'A' | 'B' | 'C' | 'D' | null>(null);
  const [selectedBoolean, setSelectedBoolean] = useState<boolean | null>(null);
  const [numericalInput, setNumericalInput] = useState<string>('');
  const [validationMessage, setValidationMessage] = useState<string | null>(null);
  const feedbackRef = useRef<HTMLElement | null>(null);

  // Reset local input state whenever a new question loads
  useEffect(() => {
    setSelectedOption(null);
    setSelectedBoolean(null);
    setNumericalInput('');
    setValidationMessage(null);
  }, [question?.id]);

  // Smoothly scroll feedback panel into view when it first appears for a question
  const hasFeedback = feedback !== null;
  useEffect(() => {
    if (hasFeedback && feedbackRef.current) {
      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      feedbackRef.current.scrollIntoView({
        behavior: prefersReduced ? 'auto' : 'smooth',
        block: 'nearest',
      });
    }
  }, [hasFeedback, question?.id]);

  const isLocked = questionStatus !== 'active';
  const hasFeedbackOrReveal = feedback !== null;
  const percentage = gradedCount > 0 ? Math.round((correctCount / gradedCount) * 100) : null;

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!question || isLocked || questionLoading) return;

    if (question.format === 'multiple_choice') {
      if (!selectedOption) {
        setValidationMessage('Please choose or enter one answer.');
        return;
      }
      setValidationMessage(null);
      const idx = OPTION_LETTERS.indexOf(selectedOption);
      const chosenText = question.options?.[idx] ?? '';
      const learnerDisplay = chosenText ? `${selectedOption} — ${chosenText}` : selectedOption;
      const correctDisplay = getCorrectAnswerDisplay(question);
      const isCorrect = selectedOption === question.correctOption;

      onSubmitAnswer({
        isCorrect,
        learnerAnswerDisplay: learnerDisplay,
        correctAnswerDisplay: correctDisplay,
        rawLearnerAnswerForExplain: learnerDisplay,
      });
      return;
    }

    if (question.format === 'true_false') {
      if (selectedBoolean === null) {
        setValidationMessage('Please choose or enter one answer.');
        return;
      }
      setValidationMessage(null);
      const learnerDisplay = selectedBoolean ? 'True' : 'False';
      const correctDisplay = getCorrectAnswerDisplay(question);
      const isCorrect = selectedBoolean === question.correctBoolean;

      onSubmitAnswer({
        isCorrect,
        learnerAnswerDisplay: learnerDisplay,
        correctAnswerDisplay: correctDisplay,
        rawLearnerAnswerForExplain: learnerDisplay,
      });
      return;
    }

    // numerical
    const result = validateAndCheckNumerical(
      numericalInput,
      question.correctValue ?? 0,
      question.unit ?? 'none',
      question.decimals ?? 2
    );

    if (!result.valid) {
      setValidationMessage(result.errorMessage ?? 'Please enter a valid number.');
      return;
    }

    setValidationMessage(null);
    const learnerFormatted = formatNumericalWithUnit(
      result.roundedLearnerValue!,
      question.unit,
      question.decimals
    );
    const correctFormatted = getCorrectAnswerDisplay(question);

    onSubmitAnswer({
      isCorrect: Boolean(result.isCorrect),
      learnerAnswerDisplay: learnerFormatted,
      correctAnswerDisplay: correctFormatted,
      rawLearnerAnswerForExplain: numericalInput.trim(),
    });
  };

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
      {/* Slim settings header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-slate-100 px-2.5 py-1 text-sm font-medium text-slate-800">
            Section {section.number}: {section.name}
          </span>
          <span className="rounded-md bg-slate-100 px-2.5 py-1 text-sm font-medium text-slate-700">
            {difficulty}
          </span>
          <span className="rounded-md bg-slate-100 px-2.5 py-1 text-sm font-medium text-slate-700">
            {formatPreference}
          </span>
          {focusMissedOnly && (
            <span className="rounded-md border border-[#1e3a5f]/25 bg-[#1e3a5f]/[0.06] px-2.5 py-1 text-sm font-medium text-[#1e3a5f]">
              Missed topics focus
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onChangeSettings}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1e3a5f] whitespace-nowrap"
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          Change settings
        </button>
      </div>

      {/* Score strip */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-1 py-1 text-sm text-slate-700">
        <div className="font-mono font-medium tabular-nums">
          {gradedCount > 0 ? (
            <span>
              Score {correctCount} / {gradedCount} · {percentage}%
            </span>
          ) : (
            <span>Score 0 / 0 · No graded attempts yet</span>
          )}
        </div>
      </div>

      {/* Question Card */}
      <div className="mt-3 rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:p-8">
        {questionLoading ? (
          <div className="space-y-5" aria-busy="true" aria-label="Generating question">
            <div className="flex items-center gap-2">
              <div className="h-6 w-28 animate-pulse rounded-md bg-slate-200" />
              <div className="h-6 w-20 animate-pulse rounded-md bg-slate-200" />
            </div>
            <div className="space-y-2.5">
              <div className="h-5 w-full animate-pulse rounded bg-slate-200" />
              <div className="h-5 w-11/12 animate-pulse rounded bg-slate-200" />
              <div className="h-5 w-3/4 animate-pulse rounded bg-slate-200" />
            </div>
            <div className="space-y-3 pt-2">
              <div className="h-14 w-full animate-pulse rounded-xl bg-slate-100" />
              <div className="h-14 w-full animate-pulse rounded-xl bg-slate-100" />
              <div className="h-14 w-full animate-pulse rounded-xl bg-slate-100" />
              <div className="h-14 w-full animate-pulse rounded-xl bg-slate-100" />
            </div>
          </div>
        ) : questionError ? (
          <div className="flex flex-col items-start gap-4 py-4">
            <div className="flex items-start gap-3 text-slate-800">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
              <div>
                <p className="text-base font-semibold text-slate-900">{questionError}</p>
                <p className="mt-1 text-sm text-slate-600">
                  Check your connection or try generating another question.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onRetryQuestion}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1e3a5f] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#162c48] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1e3a5f]"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Retry
            </button>
          </div>
        ) : question ? (
          <form onSubmit={handleSubmit}>
            {/* Format & Difficulty badges — Topic reference intentionally hidden until feedback */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                {formatLabelForQuestion(question.format)}
              </span>
              <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                {difficulty}
              </span>
            </div>

            <p className="mt-4 text-lg font-medium leading-relaxed text-slate-900">
              {question.question}
            </p>

            {/* Multiple-choice input */}
            {question.format === 'multiple_choice' && question.options && (
              <div className="mt-6 space-y-3" role="radiogroup" aria-label="Answer options">
                {question.options.map((optionText, idx) => {
                  const letter = OPTION_LETTERS[idx];
                  const isChosen = selectedOption === letter;
                  const isCorrectOption = hasFeedbackOrReveal && question.correctOption === letter;
                  const isWrongSelected =
                    hasFeedbackOrReveal &&
                    questionStatus === 'graded_incorrect' &&
                    isChosen &&
                    !isCorrectOption;

                  let cardClasses =
                    'border-slate-200 bg-white text-slate-900 hover:border-slate-300 hover:bg-slate-50';
                  let letterClasses = 'bg-slate-100 text-slate-700';

                  if (!hasFeedbackOrReveal && isChosen) {
                    cardClasses = 'border-[#1e3a5f] bg-[#1e3a5f]/[0.05] ring-1 ring-[#1e3a5f] text-slate-900';
                    letterClasses = 'bg-[#1e3a5f] text-white';
                  } else if (isCorrectOption) {
                    cardClasses = 'border-emerald-600 bg-emerald-50 text-emerald-950 ring-1 ring-emerald-600';
                    letterClasses = 'bg-emerald-700 text-white';
                  } else if (isWrongSelected) {
                    cardClasses = 'border-red-600 bg-red-50 text-red-950 ring-1 ring-red-600';
                    letterClasses = 'bg-red-700 text-white';
                  }

                  return (
                    <button
                      key={letter}
                      type="button"
                      disabled={isLocked}
                      onClick={() => {
                        setSelectedOption(letter);
                        if (validationMessage) setValidationMessage(null);
                      }}
                      aria-checked={isChosen}
                      role="radio"
                      className={`flex min-h-[54px] w-full items-center gap-3.5 rounded-xl border px-4 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1e3a5f] disabled:cursor-default ${cardClasses}`}
                    >
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg font-mono text-sm font-semibold ${letterClasses}`}
                      >
                        {letter}
                      </span>
                      <span className="flex-1 text-base leading-snug">{optionText}</span>
                      {isCorrectOption && (
                        <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" aria-label="Correct option" />
                      )}
                      {isWrongSelected && (
                        <XCircle className="h-5 w-5 shrink-0 text-red-700" aria-label="Selected incorrect option" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* True-or-false input */}
            {question.format === 'true_false' && (
              <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2" role="radiogroup" aria-label="True or False">
                {([true, false] as const).map((value) => {
                  const label = value ? 'True' : 'False';
                  const isChosen = selectedBoolean === value;
                  const isCorrectVal = hasFeedbackOrReveal && question.correctBoolean === value;
                  const isWrongSelected =
                    hasFeedbackOrReveal &&
                    questionStatus === 'graded_incorrect' &&
                    isChosen &&
                    !isCorrectVal;

                  let btnClasses =
                    'border-slate-200 bg-white text-slate-900 hover:border-slate-300 hover:bg-slate-50';

                  if (!hasFeedbackOrReveal && isChosen) {
                    btnClasses = 'border-[#1e3a5f] bg-[#1e3a5f]/[0.05] ring-1 ring-[#1e3a5f] text-[#1e3a5f]';
                  } else if (isCorrectVal) {
                    btnClasses = 'border-emerald-600 bg-emerald-50 text-emerald-950 ring-1 ring-emerald-600';
                  } else if (isWrongSelected) {
                    btnClasses = 'border-red-600 bg-red-50 text-red-950 ring-1 ring-red-600';
                  }

                  return (
                    <button
                      key={label}
                      type="button"
                      disabled={isLocked}
                      onClick={() => {
                        setSelectedBoolean(value);
                        if (validationMessage) setValidationMessage(null);
                      }}
                      role="radio"
                      aria-checked={isChosen}
                      className={`flex min-h-[58px] items-center justify-center gap-2.5 rounded-xl border px-5 py-3.5 text-base font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1e3a5f] disabled:cursor-default ${btnClasses}`}
                    >
                      {!hasFeedbackOrReveal && isChosen && (
                        <Check className="h-4 w-4 text-[#1e3a5f]" aria-hidden="true" />
                      )}
                      {isCorrectVal && (
                        <CheckCircle2 className="h-5 w-5 text-emerald-700" aria-label="Correct answer" />
                      )}
                      {isWrongSelected && (
                        <XCircle className="h-5 w-5 text-red-700" aria-label="Selected incorrect answer" />
                      )}
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Numerical input */}
            {question.format === 'numerical' && (
              <div className="mt-6">
                <label htmlFor="numerical-answer" className="block text-sm font-semibold text-slate-700">
                  Your numerical answer
                </label>
                <div className="mt-2 flex flex-col gap-2.5 sm:flex-row sm:items-stretch">
                  <input
                    id="numerical-answer"
                    type="text"
                    inputMode="decimal"
                    disabled={isLocked}
                    value={numericalInput}
                    onChange={(e) => {
                      setNumericalInput(e.target.value);
                      if (validationMessage) setValidationMessage(null);
                    }}
                    placeholder="Enter value"
                    className="min-h-[48px] flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-mono text-lg tabular-nums text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-[#1e3a5f] focus:ring-2 focus:ring-[#1e3a5f]/20 focus:outline-none disabled:bg-slate-100 disabled:text-slate-600"
                  />
                  <div className="flex min-h-[48px] items-center rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-semibold text-slate-700 whitespace-nowrap">
                    {getUnitLabel(question.unit)}
                  </div>
                </div>
                <p className="mt-2 text-sm text-slate-600">{getRoundingHint(question.decimals)}</p>
              </div>
            )}

            {/* Inline validation message */}
            {validationMessage && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-sm font-medium text-amber-950"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                <span>{validationMessage}</span>
              </div>
            )}

            <div className="mt-6 flex items-center justify-end">
              <button
                type="submit"
                disabled={isLocked}
                className="inline-flex min-h-[46px] w-full items-center justify-center rounded-xl bg-[#1e3a5f] px-6 py-2.5 text-base font-semibold text-white transition-colors hover:bg-[#162c48] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1e3a5f] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 sm:w-auto whitespace-nowrap"
              >
                Submit answer
              </button>
            </div>
          </form>
        ) : null}
      </div>

      {/* Feedback Panel (directly under the question card, only after valid answer or Show answer) */}
      {feedback && question && (
        <section
          ref={feedbackRef}
          aria-label="Question feedback"
          className="mt-5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs divide-y divide-slate-200"
        >
          {/* 1. Result */}
          {feedback.status === 'correct' && (
            <div className="flex items-center gap-3 bg-emerald-50 px-6 py-4 text-emerald-950">
              <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-700" aria-hidden="true" />
              <span className="text-lg font-bold">Correct</span>
            </div>
          )}

          {feedback.status === 'incorrect' && (
            <div className="flex items-center gap-3 bg-red-50 px-6 py-4 text-red-950">
              <XCircle className="h-6 w-6 shrink-0 text-red-700" aria-hidden="true" />
              <span className="text-lg font-bold">Incorrect</span>
            </div>
          )}

          {feedback.status === 'revealed' && (
            <div className="flex items-center gap-3 bg-slate-100 px-6 py-4 text-slate-900">
              <Eye className="h-5 w-5 shrink-0 text-slate-700" aria-hidden="true" />
              <span className="text-base font-bold">Revealed — not scored</span>
            </div>
          )}

          {/* 2. Correct answer */}
          <div className="px-6 py-5">
            <h3 className="text-sm font-semibold text-slate-500">Correct answer</h3>
            <p className="mt-1.5 text-base font-semibold text-slate-900">
              {feedback.correctAnswerDisplay}
            </p>
            {feedback.status !== 'revealed' && feedback.learnerAnswerDisplay && (
              <p className="mt-2 text-sm text-slate-600">
                Your answer:{' '}
                <span className="font-medium text-slate-800">{feedback.learnerAnswerDisplay}</span>
              </p>
            )}
          </div>

          {/* 3. Explanation */}
          <div className="px-6 py-5">
            <h3 className="text-sm font-semibold text-slate-500">Explanation</h3>
            <p className="mt-1.5 text-base leading-relaxed text-slate-800">{question.explanation}</p>
          </div>

          {/* 4. Calculation (numerical questions only) */}
          {question.format === 'numerical' && question.calculation && (
            <div className="px-6 py-5">
              <h3 className="text-sm font-semibold text-slate-500">Calculation</h3>
              <dl className="mt-2.5 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-slate-50">
                <div className="px-4 py-3 sm:grid sm:grid-cols-[150px_1fr] sm:gap-4">
                  <dt className="text-sm font-semibold text-slate-700">Formula</dt>
                  <dd className="mt-1 font-mono text-sm text-slate-900 sm:mt-0">
                    {question.calculation.formula}
                  </dd>
                </div>
                <div className="px-4 py-3 sm:grid sm:grid-cols-[150px_1fr] sm:gap-4">
                  <dt className="text-sm font-semibold text-slate-700">Substitution</dt>
                  <dd className="mt-1 font-mono text-sm text-slate-900 sm:mt-0">
                    {question.calculation.substitution}
                  </dd>
                </div>
                <div className="px-4 py-3 sm:grid sm:grid-cols-[150px_1fr] sm:gap-4">
                  <dt className="text-sm font-semibold text-slate-700">Unrounded result</dt>
                  <dd className="mt-1 font-mono text-sm tabular-nums text-slate-900 sm:mt-0">
                    {question.calculation.unroundedResult}
                  </dd>
                </div>
                <div className="px-4 py-3 sm:grid sm:grid-cols-[150px_1fr] sm:gap-4">
                  <dt className="text-sm font-semibold text-slate-700">Rounded result</dt>
                  <dd className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900 sm:mt-0">
                    {question.calculation.roundedResult}
                  </dd>
                </div>
              </dl>
            </div>
          )}

          {/* 5. Why your answer may differ (incorrect answers only) */}
          {feedback.status === 'incorrect' && (
            <div className="px-6 py-5">
              <h3 className="text-sm font-semibold text-slate-500">Why your answer may differ</h3>
              {feedback.errorExplanationLoading ? (
                <div className="mt-2 space-y-2" aria-busy="true">
                  <div className="h-4 w-full animate-pulse rounded bg-slate-200" />
                  <div className="h-4 w-5/6 animate-pulse rounded bg-slate-200" />
                </div>
              ) : feedback.errorExplanationFailed ? (
                <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-slate-600">
                  <span>Could not load targeted error note.</span>
                  <button
                    type="button"
                    onClick={onRetryErrorExplanation}
                    className="font-semibold text-[#1e3a5f] underline underline-offset-4 hover:text-[#162c48]"
                  >
                    Try again
                  </button>
                </div>
              ) : (
                <p className="mt-1.5 text-base leading-relaxed text-slate-800">
                  {feedback.errorExplanation}
                </p>
              )}
            </div>
          )}

          {/* 6. Topic reference */}
          <div className="bg-slate-50/70 px-6 py-4">
            <h3 className="text-sm font-semibold text-slate-500">Topic reference</h3>
            <p className="mt-1 text-base font-medium text-slate-900">
              Review Topic {question.topicId} — {question.topicTitle}.
            </p>
          </div>
        </section>
      )}

      {/* Controls below the feedback panel (or below the card when unanswered) */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {hasFeedbackOrReveal && (
            <button
              type="button"
              onClick={onNextQuestion}
              disabled={questionLoading}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1e3a5f] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#162c48] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1e3a5f] disabled:opacity-60 whitespace-nowrap"
            >
              Next question
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={onSkipQuestion}
            disabled={questionLoading || !question || isLocked}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1e3a5f] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
          >
            <SkipForward className="h-4 w-4" aria-hidden="true" />
            Skip
          </button>

          <button
            type="button"
            onClick={onShowAnswer}
            disabled={questionLoading || !question || isLocked}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1e3a5f] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
          >
            <Eye className="h-4 w-4" aria-hidden="true" />
            Show answer
          </button>

          <button
            type="button"
            onClick={onReportQuestion}
            disabled={questionLoading || !question}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1e3a5f] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
          >
            <Flag className="h-4 w-4" aria-hidden="true" />
            Report a problem with this question
          </button>
        </div>

        <button
          type="button"
          onClick={onFinishSession}
          className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1e3a5f] whitespace-nowrap"
        >
          Finish session
        </button>
      </div>
    </div>
  );
}
