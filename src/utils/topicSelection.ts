import {
  FormatPreference,
  KnowledgeBaseTopic,
  MissedTopicRecord,
  QuestionFormat,
  SessionStats,
} from '../types/csc';

export interface TopicSelectionResult {
  targetTopic: KnowledgeBaseTopic | null;
  targetFormat: QuestionFormat | null;
  revisitQuestionId: string | null;
}

function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function resolveMixedFormat(
  topic: KnowledgeBaseTopic,
  recentFormats: QuestionFormat[]
): QuestionFormat {
  const len = recentFormats.length;
  const twoInARow: QuestionFormat | null =
    len >= 2 && recentFormats[len - 1] === recentFormats[len - 2]
      ? recentFormats[len - 1]
      : null;

  if (topic.supportsNumerical) {
    if (twoInARow === 'numerical') {
      return pickRandom<QuestionFormat>(['multiple_choice', 'true_false']);
    }
    return 'numerical';
  }

  // Definitions / conceptual topic: multiple-choice or true-or-false
  if (twoInARow === 'multiple_choice') {
    return 'true_false';
  }
  if (twoInARow === 'true_false') {
    return 'multiple_choice';
  }
  return pickRandom<QuestionFormat>(['multiple_choice', 'true_false']);
}

export function resolveExplicitFormat(
  formatPreference: FormatPreference
): QuestionFormat | null {
  if (formatPreference === 'Multiple-choice') return 'multiple_choice';
  if (formatPreference === 'True-or-false') return 'true_false';
  if (formatPreference === 'Numerical') return 'numerical';
  return null;
}

export function selectTargetTopicAndFormat(params: {
  sectionNumber: number;
  formatPreference: FormatPreference;
  topicsCatalog: KnowledgeBaseTopic[];
  stats: SessionStats;
  focusMissedOnly: boolean;
  focusMissedTopics: MissedTopicRecord[];
}): TopicSelectionResult {
  const {
    sectionNumber,
    formatPreference,
    topicsCatalog,
    stats,
    focusMissedOnly,
    focusMissedTopics,
  } = params;

  const sectionTopics = topicsCatalog.filter((t) => t.section === sectionNumber);
  if (sectionTopics.length === 0) {
    return {
      targetTopic: null,
      targetFormat: resolveExplicitFormat(formatPreference),
      revisitQuestionId: null,
    };
  }

  const explicitFormat = resolveExplicitFormat(formatPreference);
  const nextQuestionNumber = stats.presentedCount + 1;

  // 1. Check for an eligible revisit of a missed topic (at least 2 questions later, once per miss)
  if (!focusMissedOnly) {
    const numericalTopicsExist = sectionTopics.some((t) => t.supportsNumerical);
    const dueRevisit = stats.revisitQueue.find(
      (entry) =>
        !entry.revisited &&
        entry.section === sectionNumber &&
        nextQuestionNumber >= entry.eligibleAtQuestionNumber &&
        (formatPreference !== 'Numerical' || !numericalTopicsExist || entry.supportsNumerical)
    );

    if (dueRevisit) {
      const matchedTopic =
        sectionTopics.find((t) => t.topicId === dueRevisit.topicId) ?? {
          topicId: dueRevisit.topicId,
          title: dueRevisit.title,
          section: dueRevisit.section,
          chapter: dueRevisit.chapter,
          supportsNumerical: dueRevisit.supportsNumerical,
        };
      const targetFormat =
        explicitFormat ?? resolveMixedFormat(matchedTopic, stats.recentFormats);
      return {
        targetTopic: matchedTopic,
        targetFormat,
        revisitQuestionId: dueRevisit.questionId,
      };
    }
  }

  // 2. Build candidate pool
  let candidatePool = sectionTopics;

  if (focusMissedOnly && focusMissedTopics.length > 0) {
    const missedIds = new Set(focusMissedTopics.map((m) => m.topicId));
    const missedInSection = sectionTopics.filter((t) => missedIds.has(t.topicId));
    if (missedInSection.length > 0) {
      candidatePool = missedInSection;
    }
  } else if (formatPreference === 'Numerical') {
    const numericalInSection = sectionTopics.filter((t) => t.supportsNumerical);
    if (numericalInSection.length > 0) {
      candidatePool = numericalInSection;
    }
  }

  // 3. Prefer unused topics; only reuse after every topic in the pool/section has been used
  const usedSet = new Set(stats.usedTopicIds);
  const unused = candidatePool.filter((t) => !usedSet.has(t.topicId));
  let pool = unused.length > 0 ? unused : candidatePool;

  // If reusing, avoid picking the exact same topic immediately back-to-back when alternatives exist
  if (unused.length === 0 && stats.lastTopicId && pool.length > 1) {
    const notLastTopic = pool.filter((t) => t.topicId !== stats.lastTopicId);
    if (notLastTopic.length > 0) {
      pool = notLastTopic;
    }
  }

  // 4. Pick from a different chapter than the previous question when available
  if (stats.lastChapter !== null) {
    const diffChapter = pool.filter((t) => t.chapter !== stats.lastChapter);
    if (diffChapter.length > 0) {
      pool = diffChapter;
    }
  }

  const chosenTopic = pickRandom(pool);
  const targetFormat =
    explicitFormat ?? resolveMixedFormat(chosenTopic, stats.recentFormats);

  return {
    targetTopic: chosenTopic,
    targetFormat,
    revisitQuestionId: null,
  };
}
