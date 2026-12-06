import { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, RotateCcw, Target } from 'lucide-react';
import { CURRICULUM_SECTIONS } from '../data/sections';
import { CurriculumSection, MissedTopicRecord } from '../types/csc';

interface ScreenSummaryProps {
  section: CurriculumSection;
  practisedSections: number[];
  topicsCoveredCount: number;
  gradedCount: number;
  correctCount: number;
  skippedCount: number;
  revealedCount: number;
  missedTopics: MissedTopicRecord[];
  onStartNewSession: () => void;
  onPractiseMissedTopics: () => void;
}

export default function ScreenSummary({
  section,
  practisedSections,
  topicsCoveredCount,
  gradedCount,
  correctCount,
  skippedCount,
  revealedCount,
  missedTopics,
  onStartNewSession,
  onPractiseMissedTopics,
}: ScreenSummaryProps) {
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState<boolean>(true);
  const [suggestionsError, setSuggestionsError] = useState<string | null>(null);

  const displayedSections = useMemo(
    () => (practisedSections.length > 0 ? practisedSections : [section.number]),
    [practisedSections, section.number]
  );

  const sectionNamesLine = useMemo(
    () =>
      displayedSections
        .map((num) => {
          const found = CURRICULUM_SECTIONS.find((s) => s.number === num);
          return found ? `${found.number}. ${found.name}` : `Section ${num}`;
        })
        .join(' · '),
    [displayedSections]
  );

  const loadRecommendations = useCallback(async () => {
    setLoadingSuggestions(true);
    setSuggestionsError(null);
    try {
      const response = await fetch('/api/review-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sectionNumber: section.number,
          sectionName: section.name,
          practisedSections: displayedSections,
          totalGraded: gradedCount,
          correctCount,
          missedTopics,
        }),
      });
      const data = (await response.json()) as { suggestions?: string[]; error?: string };
      if (!response.ok || !Array.isArray(data.suggestions)) {
        throw new Error(data.error || 'Could not load study recommendations.');
      }
      setSuggestions(data.suggestions);
    } catch (err) {
      setSuggestionsError(
        err instanceof Error ? err.message : 'Could not load study recommendations.'
      );
    } finally {
      setLoadingSuggestions(false);
    }
  }, [section.number, section.name, displayedSections, gradedCount, correctCount, missedTopics]);

  useEffect(() => {
    loadRecommendations();
  }, [loadRecommendations]);

  const percentage = gradedCount > 0 ? Math.round((correctCount / gradedCount) * 100) : null;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-6">
        <p className="font-mono text-sm font-semibold text-[#1e3a5f] tabular-nums">
          Sections practised: {displayedSections.join(' · ')}
        </p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">Session summary</h1>
        <p className="mt-1.5 text-sm text-slate-600">{sectionNamesLine}</p>
      </div>

      <div className="space-y-6">
        {/* Performance overview */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">Performance</h2>

          {gradedCount === 0 ? (
            <p className="mt-4 text-lg font-medium text-slate-700">
              No questions were graded this session
            </p>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
                <p className="text-sm text-slate-600">Valid graded attempts</p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
                  {gradedCount}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
                <p className="text-sm text-slate-600">Correct answers</p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
                  {correctCount}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
                <p className="text-sm text-slate-600">Score</p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#1e3a5f]">
                  {percentage}%
                </p>
              </div>
            </div>
          )}

          {/* Topics covered and ungraded activity shown separately from score */}
          <div className="mt-5 flex flex-wrap items-center gap-4 border-t border-slate-200 pt-4 text-sm text-slate-600">
            <span className="font-mono font-medium text-slate-800 tabular-nums">
              Topics covered: {topicsCoveredCount}
            </span>
            <span className="text-slate-300" aria-hidden="true">
              ·
            </span>
            <span className="font-mono tabular-nums">Skipped: {skippedCount}</span>
            <span className="text-slate-300" aria-hidden="true">
              ·
            </span>
            <span className="font-mono tabular-nums">Revealed: {revealedCount}</span>
          </div>
        </section>

        {/* Missed topics */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">Missed topics</h2>
          {missedTopics.length === 0 ? (
            <p className="mt-3 text-base text-slate-600">
              No missed topics were recorded during this session.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-200">
              {missedTopics.map((topic) => (
                <li
                  key={topic.topicId}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-1 last:pb-0"
                >
                  <div className="text-base text-slate-900">
                    <span className="font-mono text-sm font-semibold text-[#1e3a5f] tabular-nums">
                      {topic.topicId}
                    </span>
                    <span className="mx-2 text-slate-300" aria-hidden="true">
                      —
                    </span>
                    <span className="font-medium">{topic.topicTitle}</span>
                  </div>
                  <span className="font-mono text-sm text-slate-600 tabular-nums">
                    {topic.count} {topic.count === 1 ? 'miss' : 'misses'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Recommended review areas */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-[#1e3a5f]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900">Recommended review areas</h2>
          </div>

          {loadingSuggestions ? (
            <div className="mt-4 space-y-2.5" aria-busy="true">
              <div className="h-4 w-full animate-pulse rounded bg-slate-200" />
              <div className="h-4 w-11/12 animate-pulse rounded bg-slate-200" />
              <div className="h-4 w-4/5 animate-pulse rounded bg-slate-200" />
            </div>
          ) : suggestionsError ? (
            <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-slate-600">
              <span>{suggestionsError}</span>
              <button
                type="button"
                onClick={loadRecommendations}
                className="inline-flex items-center gap-1.5 font-semibold text-[#1e3a5f] underline underline-offset-4 hover:text-[#162c48]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Retry
              </button>
            </div>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {suggestions.map((item, idx) => (
                <li key={idx} className="flex items-start gap-3 text-base leading-relaxed text-slate-800">
                  <span className="mt-0.5 font-mono text-sm font-semibold text-[#1e3a5f] tabular-nums">
                    {idx + 1}.
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Actions */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          {missedTopics.length > 0 && (
            <button
              type="button"
              onClick={onPractiseMissedTopics}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#1e3a5f] px-6 py-3 text-base font-semibold text-white transition-colors hover:bg-[#162c48] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1e3a5f] whitespace-nowrap"
            >
              <Target className="h-4 w-4" aria-hidden="true" />
              Practise missed topics
            </button>
          )}
          <button
            type="button"
            onClick={onStartNewSession}
            className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-6 py-3 text-base font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1e3a5f] whitespace-nowrap ${
              missedTopics.length === 0
                ? 'bg-[#1e3a5f] text-white hover:bg-[#162c48]'
                : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
            }`}
          >
            Start a new session
          </button>
        </div>

        <footer className="border-t border-slate-200 pt-4 text-sm text-slate-500">
          Practice results only — not official CSC examination results.
        </footer>
      </div>
    </div>
  );
}
