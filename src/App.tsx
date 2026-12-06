import { useCallback, useEffect, useRef, useState } from 'react';
import { BookMarked } from 'lucide-react';
import ScreenPractice from './components/ScreenPractice';
import ScreenSettings from './components/ScreenSettings';
import ScreenSummary from './components/ScreenSummary';
import { CURRICULUM_SECTIONS } from './data/sections';
import {
  ActiveAttemptFeedback,
  AppScreen,
  DifficultyLevel,
  FormatPreference,
  KnowledgeBaseTopic,
  MissedTopicRecord,
  PracticeQuestion,
  QuestionLifecycleStatus,
  SessionStats,
} from './types/csc';
import { getCorrectAnswerDisplay } from './utils/answerValidation';
import { selectTargetTopicAndFormat } from './utils/topicSelection';

const INITIAL_SESSION_STATS: SessionStats = {
  gradedAttempts: [],
  missedTopics: [],
  skippedCount: 0,
  revealedCount: 0,
  usedTopicIds: [],
  usedQuestionStems: [],
  practisedSections: [],
  coveredQuestions: [],
  lastChapter: null,
  lastTopicId: null,
  presentedCount: 0,
  revisitQueue: [],
  recentFormats: [],
};

function recomputeMissedTopics(
  attempts: SessionStats['gradedAttempts']
): MissedTopicRecord[] {
  const map = new Map<string, MissedTopicRecord>();
  for (const attempt of attempts) {
    if (!attempt.isCorrect) {
      const existing = map.get(attempt.topicId);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(attempt.topicId, {
          topicId: attempt.topicId,
          topicTitle: attempt.topicTitle,
          count: 1,
        });
      }
    }
  }
  return Array.from(map.values());
}

export default function App() {
  const [screen, setScreen] = useState<AppScreen>('settings');
  const [kbAvailable, setKbAvailable] = useState<boolean>(true);
  const [kbChecking, setKbChecking] = useState<boolean>(true);
  const [topicsCatalog, setTopicsCatalog] = useState<KnowledgeBaseTopic[]>([]);

  // Preferences
  const [selectedSectionNumber, setSelectedSectionNumber] = useState<number | null>(null);
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('Medium');
  const [formatPreference, setFormatPreference] = useState<FormatPreference>('Mixed');
  const [focusMissedOnly, setFocusMissedOnly] = useState<boolean>(false);
  const [focusMissedTopics, setFocusMissedTopics] = useState<MissedTopicRecord[]>([]);

  // Session stats (in memory only)
  const [sessionStats, setSessionStats] = useState<SessionStats>(INITIAL_SESSION_STATS);
  const [hasInProgressSession, setHasInProgressSession] = useState<boolean>(false);

  // Active question state
  const [activeQuestion, setActiveQuestion] = useState<PracticeQuestion | null>(null);
  const [questionLoading, setQuestionLoading] = useState<boolean>(false);
  const [questionError, setQuestionError] = useState<string | null>(null);
  const [questionStatus, setQuestionStatus] = useState<QuestionLifecycleStatus>('active');
  const [feedback, setFeedback] = useState<ActiveAttemptFeedback | null>(null);

  // Track latest request ID to discard stale responses if user navigates or skips
  const activeRequestIdRef = useRef<number>(0);

  const checkKbStatus = useCallback(async (isRetry = false) => {
    setKbChecking(true);
    try {
      const res = await fetch(isRetry ? '/api/knowledge-base/retry' : '/api/status', {
        method: isRetry ? 'POST' : 'GET',
      });
      const data = (await res.json()) as {
        available?: boolean;
        topics?: KnowledgeBaseTopic[];
      };
      setKbAvailable(Boolean(data.available));
      if (Array.isArray(data.topics)) {
        setTopicsCatalog(data.topics);
      }
    } catch {
      setKbAvailable(false);
    } finally {
      setKbChecking(false);
    }
  }, []);

  useEffect(() => {
    checkKbStatus(false);
  }, [checkKbStatus]);

  const activeSection =
    CURRICULUM_SECTIONS.find((s) => s.number === selectedSectionNumber) ?? CURRICULUM_SECTIONS[0];

  const fetchNextQuestion = useCallback(
    async (opts: {
      sectionNumber: number;
      diff: DifficultyLevel;
      fmt: FormatPreference;
      stats: SessionStats;
      missedOnly: boolean;
      missedList: MissedTopicRecord[];
    }) => {
      const sec = CURRICULUM_SECTIONS.find((s) => s.number === opts.sectionNumber);
      if (!sec) return;

      const selection = selectTargetTopicAndFormat({
        sectionNumber: sec.number,
        formatPreference: opts.fmt,
        topicsCatalog,
        stats: opts.stats,
        focusMissedOnly: opts.missedOnly,
        focusMissedTopics: opts.missedList,
      });

      const reqId = ++activeRequestIdRef.current;
      setQuestionLoading(true);
      setQuestionError(null);
      setActiveQuestion(null);
      setQuestionStatus('active');
      setFeedback(null);

      try {
        const res = await fetch('/api/question', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sectionNumber: sec.number,
            sectionName: sec.name,
            difficulty: opts.diff,
            formatPreference: opts.fmt,
            targetTopicId: selection.targetTopic?.topicId,
            targetFormat: selection.targetFormat,
            usedTopicIds: opts.stats.usedTopicIds,
            usedQuestionStems: opts.stats.usedQuestionStems,
            missedTopics: opts.missedOnly ? opts.missedList : opts.stats.missedTopics,
            focusMissedOnly: opts.missedOnly,
          }),
        });

        if (reqId !== activeRequestIdRef.current) return;

        if (res.status === 503) {
          setKbAvailable(false);
          setScreen('settings');
          return;
        }

        const data = (await res.json()) as PracticeQuestion & { error?: string };
        if (!res.ok || !data.question) {
          throw new Error(data.error || "Couldn't generate a question — try again");
        }

        const newQuestion: PracticeQuestion = {
          ...data,
          id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        };

        const matchedTopic =
          selection.targetTopic ??
          topicsCatalog.find((t) => t.topicId === newQuestion.topicId);

        setActiveQuestion(newQuestion);
        setSessionStats((prev) => ({
          ...prev,
          usedTopicIds: [...prev.usedTopicIds, newQuestion.topicId],
          usedQuestionStems: [...prev.usedQuestionStems, newQuestion.question],
          practisedSections: prev.practisedSections.includes(sec.number)
            ? prev.practisedSections
            : [...prev.practisedSections, sec.number],
          coveredQuestions: [
            ...prev.coveredQuestions,
            { questionId: newQuestion.id, topicId: newQuestion.topicId },
          ],
          lastChapter: matchedTopic ? matchedTopic.chapter : prev.lastChapter,
          lastTopicId: newQuestion.topicId,
          presentedCount: prev.presentedCount + 1,
          recentFormats: [...prev.recentFormats, newQuestion.format],
          revisitQueue: selection.revisitQuestionId
            ? prev.revisitQueue.map((entry) =>
                entry.questionId === selection.revisitQuestionId
                  ? { ...entry, revisited: true }
                  : entry
              )
            : prev.revisitQueue,
        }));
      } catch (err) {
        if (reqId !== activeRequestIdRef.current) return;
        setQuestionError(
          err instanceof Error && err.message
            ? err.message
            : "Couldn't generate a question — try again"
        );
      } finally {
        if (reqId === activeRequestIdRef.current) {
          setQuestionLoading(false);
        }
      }
    },
    [topicsCatalog]
  );

  const fetchErrorExplanation = useCallback(
    async (question: PracticeQuestion, rawLearnerAnswer: string, correctDisplay: string) => {
      try {
        const res = await fetch('/api/explain-error', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            topicId: question.topicId,
            topicTitle: question.topicTitle,
            format: question.format,
            question: question.question,
            options: question.options,
            learnerAnswer: rawLearnerAnswer,
            correctAnswer: correctDisplay,
            unit: question.unit,
          }),
        });

        const data = (await res.json()) as { errorExplanation?: string };
        if (!res.ok || !data.errorExplanation) {
          throw new Error('Failed to load error explanation.');
        }

        setFeedback((prev) => {
          if (!prev || prev.status !== 'incorrect') return prev;
          return {
            ...prev,
            errorExplanation: data.errorExplanation ?? null,
            errorExplanationLoading: false,
            errorExplanationFailed: false,
          };
        });
      } catch {
        setFeedback((prev) => {
          if (!prev || prev.status !== 'incorrect') return prev;
          return {
            ...prev,
            errorExplanationLoading: false,
            errorExplanationFailed: true,
          };
        });
      }
    },
    []
  );

  const handleStartPractice = () => {
    if (selectedSectionNumber === null || !kbAvailable) return;
    setHasInProgressSession(true);
    setScreen('practice');
    fetchNextQuestion({
      sectionNumber: selectedSectionNumber,
      diff: difficulty,
      fmt: formatPreference,
      stats: sessionStats,
      missedOnly: focusMissedOnly,
      missedList: focusMissedTopics,
    });
  };

  const handleSubmitAnswer = ({
    isCorrect,
    learnerAnswerDisplay,
    correctAnswerDisplay,
    rawLearnerAnswerForExplain,
  }: {
    isCorrect: boolean;
    learnerAnswerDisplay: string;
    correctAnswerDisplay: string;
    rawLearnerAnswerForExplain: string;
  }) => {
    if (!activeQuestion || questionStatus !== 'active') return;

    // Record graded attempt exactly once
    setSessionStats((prev) => {
      if (prev.gradedAttempts.some((a) => a.questionId === activeQuestion.id)) {
        return prev;
      }
      const nextAttempts = [
        ...prev.gradedAttempts,
        {
          questionId: activeQuestion.id,
          topicId: activeQuestion.topicId,
          topicTitle: activeQuestion.topicTitle,
          isCorrect,
        },
      ];

      let nextRevisitQueue = prev.revisitQueue;
      if (!isCorrect && !focusMissedOnly) {
        const alreadyScheduled = prev.revisitQueue.some(
          (entry) => entry.topicId === activeQuestion.topicId
        );
        if (!alreadyScheduled) {
          const catalogTopic = topicsCatalog.find(
            (t) => t.topicId === activeQuestion.topicId
          );
          nextRevisitQueue = [
            ...prev.revisitQueue,
            {
              questionId: activeQuestion.id,
              topicId: activeQuestion.topicId,
              title: catalogTopic?.title ?? activeQuestion.topicTitle,
              section: catalogTopic?.section ?? selectedSectionNumber ?? activeSection.number,
              chapter: catalogTopic?.chapter ?? prev.lastChapter ?? 0,
              supportsNumerical: catalogTopic?.supportsNumerical ?? false,
              eligibleAtQuestionNumber: prev.presentedCount + 2,
              revisited: false,
            },
          ];
        }
      }

      return {
        ...prev,
        gradedAttempts: nextAttempts,
        missedTopics: recomputeMissedTopics(nextAttempts),
        revisitQueue: nextRevisitQueue,
      };
    });

    if (isCorrect) {
      setQuestionStatus('graded_correct');
      setFeedback({
        status: 'correct',
        learnerAnswerDisplay,
        correctAnswerDisplay,
        errorExplanation: null,
        errorExplanationLoading: false,
        errorExplanationFailed: false,
      });
    } else {
      setQuestionStatus('graded_incorrect');
      setFeedback({
        status: 'incorrect',
        learnerAnswerDisplay,
        correctAnswerDisplay,
        errorExplanation: null,
        errorExplanationLoading: true,
        errorExplanationFailed: false,
      });
      fetchErrorExplanation(activeQuestion, rawLearnerAnswerForExplain, correctAnswerDisplay);
    }
  };

  const handleRetryErrorExplanation = () => {
    if (!activeQuestion || !feedback || feedback.status !== 'incorrect') return;
    setFeedback((prev) =>
      prev
        ? {
            ...prev,
            errorExplanationLoading: true,
            errorExplanationFailed: false,
          }
        : prev
    );
    fetchErrorExplanation(
      activeQuestion,
      feedback.learnerAnswerDisplay,
      feedback.correctAnswerDisplay
    );
  };

  const handleNextQuestion = () => {
    if (selectedSectionNumber === null) return;
    fetchNextQuestion({
      sectionNumber: selectedSectionNumber,
      diff: difficulty,
      fmt: formatPreference,
      stats: sessionStats,
      missedOnly: focusMissedOnly,
      missedList: focusMissedTopics,
    });
  };

  const handleSkipQuestion = () => {
    if (!activeQuestion || questionStatus !== 'active' || selectedSectionNumber === null) return;
    const updatedStats: SessionStats = {
      ...sessionStats,
      skippedCount: sessionStats.skippedCount + 1,
    };
    setSessionStats(updatedStats);
    fetchNextQuestion({
      sectionNumber: selectedSectionNumber,
      diff: difficulty,
      fmt: formatPreference,
      stats: updatedStats,
      missedOnly: focusMissedOnly,
      missedList: focusMissedTopics,
    });
  };

  const handleShowAnswer = () => {
    if (!activeQuestion || questionStatus !== 'active') return;
    setQuestionStatus('revealed');
    setSessionStats((prev) => ({
      ...prev,
      revealedCount: prev.revealedCount + 1,
    }));
    setFeedback({
      status: 'revealed',
      learnerAnswerDisplay: '',
      correctAnswerDisplay: getCorrectAnswerDisplay(activeQuestion),
      errorExplanation: null,
      errorExplanationLoading: false,
      errorExplanationFailed: false,
    });
  };

  const handleReportQuestion = () => {
    if (!activeQuestion || selectedSectionNumber === null) return;
    const reportedId = activeQuestion.id;

    // Remove attempt from graded score and missed topics if already graded;
    // also remove revealed count if it was revealed.
    const nextAttempts = sessionStats.gradedAttempts.filter((a) => a.questionId !== reportedId);
    const nextStats: SessionStats = {
      ...sessionStats,
      gradedAttempts: nextAttempts,
      missedTopics: recomputeMissedTopics(nextAttempts),
      coveredQuestions: sessionStats.coveredQuestions.filter((q) => q.questionId !== reportedId),
      revisitQueue: sessionStats.revisitQueue.filter((r) => r.questionId !== reportedId),
      revealedCount:
        questionStatus === 'revealed'
          ? Math.max(0, sessionStats.revealedCount - 1)
          : sessionStats.revealedCount,
    };

    setQuestionStatus('reported');
    setSessionStats(nextStats);
    fetchNextQuestion({
      sectionNumber: selectedSectionNumber,
      diff: difficulty,
      fmt: formatPreference,
      stats: nextStats,
      missedOnly: focusMissedOnly,
      missedList: focusMissedTopics,
    });
  };

  const handleChangeSettings = () => {
    // Changing settings closes any unanswered question ungraded and keeps earlier results
    activeRequestIdRef.current += 1;
    setActiveQuestion(null);
    setQuestionLoading(false);
    setQuestionError(null);
    setFeedback(null);
    setQuestionStatus('active');
    setScreen('settings');
  };

  const handleFinishSession = () => {
    // Closes any unanswered question ungraded and goes to summary
    activeRequestIdRef.current += 1;
    setActiveQuestion(null);
    setQuestionLoading(false);
    setQuestionError(null);
    setFeedback(null);
    setQuestionStatus('active');
    setScreen('summary');
  };

  const handleStartNewSession = () => {
    activeRequestIdRef.current += 1;
    setSessionStats(INITIAL_SESSION_STATS);
    setHasInProgressSession(false);
    setFocusMissedOnly(false);
    setFocusMissedTopics([]);
    setActiveQuestion(null);
    setQuestionError(null);
    setFeedback(null);
    setQuestionStatus('active');
    setScreen('settings');
  };

  const handlePractiseMissedTopics = () => {
    if (selectedSectionNumber === null || sessionStats.missedTopics.length === 0) return;
    const missedSnapshot = [...sessionStats.missedTopics];
    const freshStats: SessionStats = { ...INITIAL_SESSION_STATS };
    setSessionStats(freshStats);
    setHasInProgressSession(true);
    setFocusMissedOnly(true);
    setFocusMissedTopics(missedSnapshot);
    setScreen('practice');
    fetchNextQuestion({
      sectionNumber: selectedSectionNumber,
      diff: difficulty,
      fmt: formatPreference,
      stats: freshStats,
      missedOnly: true,
      missedList: missedSnapshot,
    });
  };

  const gradedCount = sessionStats.gradedAttempts.length;
  const correctCount = sessionStats.gradedAttempts.filter((a) => a.isCorrect).length;
  const topicsCoveredCount = new Set(sessionStats.coveredQuestions.map((q) => q.topicId)).size;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <BookMarked className="h-5 w-5 text-[#1e3a5f]" aria-hidden="true" />
            <span className="text-lg font-bold tracking-tight text-slate-900">
              CSC Study Assistant
            </span>
          </div>

          <div className="text-sm text-slate-500 whitespace-nowrap shrink-0">
            Legacy CSC Curriculum
          </div>
        </div>
      </header>

      <main>
        {screen === 'settings' && (
          <ScreenSettings
            selectedSection={selectedSectionNumber}
            onSelectSection={(num) => {
              setSelectedSectionNumber(num);
              if (num !== selectedSectionNumber) {
                setFocusMissedOnly(false);
                setFocusMissedTopics([]);
              }
            }}
            difficulty={difficulty}
            onSelectDifficulty={setDifficulty}
            formatPreference={formatPreference}
            onSelectFormat={setFormatPreference}
            onStartPractice={handleStartPractice}
            kbAvailable={kbAvailable}
            kbChecking={kbChecking}
            onRetryKb={() => checkKbStatus(true)}
            hasInProgressSession={hasInProgressSession}
            gradedCount={gradedCount}
            correctCount={correctCount}
            onViewSummary={handleFinishSession}
            onResetSession={handleStartNewSession}
          />
        )}

        {screen === 'practice' && (
          <ScreenPractice
            section={activeSection}
            difficulty={difficulty}
            formatPreference={formatPreference}
            focusMissedOnly={focusMissedOnly}
            question={activeQuestion}
            questionLoading={questionLoading}
            questionError={questionError}
            questionStatus={questionStatus}
            feedback={feedback}
            gradedCount={gradedCount}
            correctCount={correctCount}
            onRetryQuestion={handleNextQuestion}
            onSubmitAnswer={handleSubmitAnswer}
            onRetryErrorExplanation={handleRetryErrorExplanation}
            onNextQuestion={handleNextQuestion}
            onSkipQuestion={handleSkipQuestion}
            onShowAnswer={handleShowAnswer}
            onReportQuestion={handleReportQuestion}
            onChangeSettings={handleChangeSettings}
            onFinishSession={handleFinishSession}
          />
        )}

        {screen === 'summary' && (
          <ScreenSummary
            section={activeSection}
            practisedSections={sessionStats.practisedSections}
            topicsCoveredCount={topicsCoveredCount}
            gradedCount={gradedCount}
            correctCount={correctCount}
            skippedCount={sessionStats.skippedCount}
            revealedCount={sessionStats.revealedCount}
            missedTopics={sessionStats.missedTopics}
            onStartNewSession={handleStartNewSession}
            onPractiseMissedTopics={handlePractiseMissedTopics}
          />
        )}
      </main>
    </div>
  );
}
