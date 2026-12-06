export type DifficultyLevel = 'Easy' | 'Medium' | 'Hard';

export type FormatPreference = 'Multiple-choice' | 'True-or-false' | 'Numerical' | 'Mixed';

export type QuestionFormat = 'multiple_choice' | 'true_false' | 'numerical';

export type NumericalUnit =
  | 'dollars'
  | 'percent'
  | 'percentage points'
  | 'shares'
  | 'units'
  | 'years'
  | 'ratio'
  | 'none';

export interface CurriculumSection {
  number: number;
  name: string;
  focus: string;
}

export interface CalculationSteps {
  formula: string;
  substitution: string;
  unroundedResult: string;
  roundedResult: string;
}

export interface PracticeQuestion {
  id: string;
  topicId: string;
  topicTitle: string;
  format: QuestionFormat;
  question: string;
  options?: string[];
  correctOption?: 'A' | 'B' | 'C' | 'D';
  correctBoolean?: boolean;
  correctValue?: number;
  unit?: NumericalUnit;
  decimals?: number;
  explanation: string;
  calculation?: CalculationSteps;
  reasoningSteps?: number;
  difficultyCheck?: string;
}

export interface MissedTopicRecord {
  topicId: string;
  topicTitle: string;
  count: number;
}

export type QuestionLifecycleStatus =
  | 'active'
  | 'graded_correct'
  | 'graded_incorrect'
  | 'revealed'
  | 'reported';

export interface ActiveAttemptFeedback {
  status: 'correct' | 'incorrect' | 'revealed';
  learnerAnswerDisplay: string;
  correctAnswerDisplay: string;
  errorExplanation: string | null;
  errorExplanationLoading: boolean;
  errorExplanationFailed: boolean;
}

export interface KnowledgeBaseTopic {
  topicId: string;
  title: string;
  section: number;
  chapter: number;
  supportsNumerical: boolean;
}

export interface RevisitEntry {
  questionId: string;
  topicId: string;
  title: string;
  section: number;
  chapter: number;
  supportsNumerical: boolean;
  eligibleAtQuestionNumber: number;
  revisited: boolean;
}

export interface CoveredQuestionRecord {
  questionId: string;
  topicId: string;
}

export interface GradedAttemptRecord {
  questionId: string;
  topicId: string;
  topicTitle: string;
  isCorrect: boolean;
}

export interface SessionStats {
  gradedAttempts: GradedAttemptRecord[];
  missedTopics: MissedTopicRecord[];
  skippedCount: number;
  revealedCount: number;
  usedTopicIds: string[];
  usedQuestionStems: string[];
  practisedSections: number[];
  coveredQuestions: CoveredQuestionRecord[];
  lastChapter: number | null;
  lastTopicId: string | null;
  presentedCount: number;
  revisitQueue: RevisitEntry[];
  recentFormats: QuestionFormat[];
}

export type AppScreen = 'settings' | 'practice' | 'summary';
