import type { SupabaseClient } from "@supabase/supabase-js";

export type AttemptView = "catalog" | "quiz" | "review" | "result";

export interface PublishedQuiz {
  id: string;
  title: string;
  description: string | null;
  published_at: string | null;
}

export interface QuizOption {
  id: string;
  question_id: string;
  option_text: string;
  position: number;
}

export interface QuizQuestion {
  id: string;
  question_text: string;
  position: number;
  options: QuizOption[];
}

export interface QuizAttemptResult {
  resultId: string;
  attemptId?: string;
  totalQuestions: number;
  correctAnswers: number;
  scorePercent: number;
  message?: string;
}

export interface QuizAttemptsProps {
  supabase: SupabaseClient;
}
