import { AlertTriangle, ArrowRight, Check, RotateCcw } from 'lucide-react';
import { CURRICULUM_SECTIONS } from '../data/sections';
import { DifficultyLevel, FormatPreference } from '../types/csc';

interface ScreenSettingsProps {
  selectedSection: number | null;
  onSelectSection: (sectionNumber: number) => void;
  difficulty: DifficultyLevel;
  onSelectDifficulty: (difficulty: DifficultyLevel) => void;
  formatPreference: FormatPreference;
  onSelectFormat: (format: FormatPreference) => void;
  onStartPractice: () => void;
  kbAvailable: boolean;
  kbChecking: boolean;
  onRetryKb: () => void;
  hasInProgressSession: boolean;
  gradedCount: number;
  correctCount: number;
  onViewSummary: () => void;
  onResetSession: () => void;
}

const DIFFICULTIES: DifficultyLevel[] = ['Easy', 'Medium', 'Hard'];
const FORMATS: FormatPreference[] = ['Multiple-choice', 'True-or-false', 'Numerical', 'Mixed'];

export default function ScreenSettings({
  selectedSection,
  onSelectSection,
  difficulty,
  onSelectDifficulty,
  formatPreference,
  onSelectFormat,
  onStartPractice,
  kbAvailable,
  kbChecking,
  onRetryKb,
  hasInProgressSession,
  gradedCount,
  correctCount,
  onViewSummary,
  onResetSession,
}: ScreenSettingsProps) {
  const canStart = selectedSection !== null && kbAvailable && !kbChecking;

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
      {!kbAvailable && (
        <div
          role="alert"
          className="mb-6 flex flex-col gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
            <p className="text-base font-medium">
              Knowledge base unavailable. Practice is paused until access is restored.
            </p>
          </div>
          <button
            type="button"
            onClick={onRetryKb}
            disabled={kbChecking}
            className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 rounded-lg border border-amber-400 bg-white px-4 py-2 text-sm font-semibold text-amber-950 transition-colors hover:bg-amber-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1e3a5f] disabled:opacity-60 whitespace-nowrap"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            {kbChecking ? 'Checking...' : 'Retry access'}
          </button>
        </div>
      )}

      <div className="mb-8">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
          CSC Study Assistant
        </h1>
        <p className="mt-2 text-base text-slate-600 sm:text-lg">
          Practice the Canadian Securities Course one question at a time.
        </p>

        {hasInProgressSession && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
            <div className="text-sm text-slate-700">
              <span className="font-semibold text-slate-900">Session in progress</span>
              <span className="mx-2 text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="font-mono tabular-nums">
                {gradedCount > 0
                  ? `Score ${correctCount} / ${gradedCount} (${Math.round((correctCount / gradedCount) * 100)}%)`
                  : 'No graded attempts yet'}
              </span>
            </div>
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={onViewSummary}
                className="text-sm font-semibold text-[#1e3a5f] underline-offset-4 hover:underline whitespace-nowrap"
              >
                Finish &amp; view summary
              </button>
              <button
                type="button"
                onClick={onResetSession}
                className="text-sm font-medium text-slate-600 underline-offset-4 hover:text-slate-900 hover:underline whitespace-nowrap"
              >
                Reset session
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="space-y-8">
        <section aria-labelledby="section-heading">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="section-heading" className="text-lg font-semibold text-slate-900">
              Curriculum section
            </h2>
            <span className="text-sm text-slate-500">Required · Select one section</span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {CURRICULUM_SECTIONS.map((section) => {
              const isSelected = selectedSection === section.number;
              return (
                <button
                  key={section.number}
                  type="button"
                  onClick={() => onSelectSection(section.number)}
                  aria-pressed={isSelected}
                  className={`group flex min-h-[104px] w-full flex-col justify-between rounded-xl border p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1e3a5f] ${
                    isSelected
                      ? 'border-[#1e3a5f] bg-[#1e3a5f]/[0.04] ring-1 ring-[#1e3a5f]'
                      : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                  }`}
                >
                  <div className="flex w-full items-start justify-between gap-3">
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums ${
                        isSelected ? 'text-[#1e3a5f]' : 'text-slate-500'
                      }`}
                    >
                      Section {section.number}
                    </span>
                    {isSelected && (
                      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#1e3a5f] text-white">
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    )}
                  </div>
                  <div className="mt-2">
                    <p className="text-base font-semibold leading-snug text-slate-900">
                      {section.name}
                    </p>
                    <p className="mt-1 text-sm leading-snug text-slate-600">{section.focus}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <div className="grid grid-cols-1 gap-6 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 md:grid-cols-2">
          <section aria-labelledby="difficulty-heading">
            <h2 id="difficulty-heading" className="text-base font-semibold text-slate-900">
              Difficulty
            </h2>
            <div
              role="group"
              aria-labelledby="difficulty-heading"
              className="mt-3 grid grid-cols-3 gap-1.5 rounded-lg bg-slate-100 p-1"
            >
              {DIFFICULTIES.map((level) => {
                const active = difficulty === level;
                return (
                  <button
                    key={level}
                    type="button"
                    onClick={() => onSelectDifficulty(level)}
                    aria-pressed={active}
                    className={`min-h-[42px] rounded-md px-3 py-2 text-sm font-semibold transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1e3a5f] ${
                      active
                        ? 'bg-[#1e3a5f] text-white shadow-xs'
                        : 'text-slate-700 hover:bg-white/70 hover:text-slate-900'
                    }`}
                  >
                    {level}
                  </button>
                );
              })}
            </div>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
              Easy = recall · Medium = apply a concept or formula · Hard = connect concepts or multiple steps.
            </p>
          </section>

          <section aria-labelledby="format-heading">
            <h2 id="format-heading" className="text-base font-semibold text-slate-900">
              Question format
            </h2>
            <div
              role="group"
              aria-labelledby="format-heading"
              className="mt-3 grid grid-cols-2 gap-1.5 rounded-lg bg-slate-100 p-1"
            >
              {FORMATS.map((fmt) => {
                const active = formatPreference === fmt;
                return (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => onSelectFormat(fmt)}
                    aria-pressed={active}
                    className={`min-h-[42px] rounded-md px-3 py-2 text-sm font-semibold transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1e3a5f] ${
                      active
                        ? 'bg-[#1e3a5f] text-white shadow-xs'
                        : 'text-slate-700 hover:bg-white/70 hover:text-slate-900'
                    }`}
                  >
                    {fmt}
                  </button>
                );
              })}
            </div>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
              Mixed selects the best question type for each topic in the section.
            </p>
          </section>
        </div>

        <div className="flex flex-col items-start gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            {selectedSection === null && (
              <p className="text-sm font-medium text-slate-600">Choose a section to begin</p>
            )}
            {selectedSection !== null && !kbAvailable && (
              <p className="text-sm font-medium text-amber-800">
                Practice is paused until knowledge base access is restored.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onStartPractice}
            disabled={!canStart}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#1e3a5f] px-7 py-3 text-base font-semibold text-white transition-colors hover:bg-[#162c48] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1e3a5f] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 sm:w-auto whitespace-nowrap"
          >
            {hasInProgressSession ? 'Continue practice' : 'Start practice'}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
