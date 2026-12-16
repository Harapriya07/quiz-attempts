import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { QuizAttempts } from "./QuizAttempts";

const quiz = {
  id: "quiz-1",
  title: "Frontend fundamentals",
  description: "A quick check of your web knowledge.",
  published_at: "2026-12-01T10:00:00.000Z"
};
const questionRows = [
  { id: "question-1", question_text: "What does CSS stand for?", position: 1 },
  { id: "question-2", question_text: "Which tag creates a link?", position: 2 }
];
const optionRows = [
  { id: "option-1a", question_id: "question-1", option_text: "Cascading Style Sheets", position: 1 },
  { id: "option-1b", question_id: "question-1", option_text: "Computer Style Syntax", position: 2 },
  { id: "option-2a", question_id: "question-2", option_text: "<a>", position: 1 },
  { id: "option-2b", question_id: "question-2", option_text: "<linktext>", position: 2 }
];

function createSupabaseMock(overrides?: {
  quizzes?: unknown[];
  questionRows?: unknown[];
  optionRows?: unknown[];
  invoke?: ReturnType<typeof vi.fn>;
}) {
  let activeTable = "";
  const results: Record<string, unknown[]> = {
    quizzes: overrides?.quizzes ?? [quiz],
    quiz_questions: overrides?.questionRows ?? questionRows,
    quiz_options: overrides?.optionRows ?? optionRows
  };
  const query: Record<string, ReturnType<typeof vi.fn>> = {};
  for (const method of ["select", "eq", "in", "order", "insert"]) {
    query[method] = vi.fn().mockImplementation(() => {
      if (method === "order") return Promise.resolve({ data: results[activeTable] ?? [], error: null });
      return query;
    });
  }
  query.single = vi.fn().mockResolvedValue({ data: { id: "attempt-1" }, error: null });

  const supabase = {
    from: vi.fn((table: string) => {
      activeTable = table;
      return query;
    }),
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-1" } }, error: null }) },
    functions: {
      invoke: overrides?.invoke ?? vi.fn().mockResolvedValue({
        data: {
          resultId: "result-1",
          attemptId: "attempt-1",
          totalQuestions: 2,
          correctAnswers: 1,
          scorePercent: 50
        },
        error: null
      })
    }
  };
  return { supabase: supabase as unknown as SupabaseClient, query, raw: supabase };
}

async function startFirstQuiz() {
  fireEvent.click(await screen.findByRole("button", { name: /start quiz/i }));
  expect(await screen.findByText("What does CSS stand for?")).toBeInTheDocument();
}

function answerBothQuestions() {
  fireEvent.click(screen.getByRole("button", { name: /cascading style sheets/i }));
  fireEvent.click(screen.getByRole("button", { name: /next question/i }));
  fireEvent.click(screen.getByRole("button", { name: /<a>/i }));
  fireEvent.click(screen.getByRole("button", { name: /review answers/i }));
}

describe("QuizAttempts", () => {
  it("loads and displays published quizzes", async () => {
    const { supabase } = createSupabaseMock();
    render(<QuizAttempts supabase={supabase} />);

    expect(await screen.findByRole("heading", { name: "Frontend fundamentals" })).toBeInTheDocument();
    expect(screen.getByText("A quick check of your web knowledge.")).toBeInTheDocument();
    expect(supabase.from).toHaveBeenCalledWith("quizzes");
  });

  it("shows an empty state when no published quizzes exist", async () => {
    const { supabase } = createSupabaseMock({ quizzes: [] });
    render(<QuizAttempts supabase={supabase} />);
    expect(await screen.findByText(/no quizzes just yet/i)).toBeInTheDocument();
  });

  it("creates an authenticated attempt and loads questions and options", async () => {
    const { supabase, raw } = createSupabaseMock();
    render(<QuizAttempts supabase={supabase} />);
    await startFirstQuiz();

    expect(raw.auth.getUser).toHaveBeenCalledOnce();
    expect(supabase.from).toHaveBeenCalledWith("quiz_attempts");
    expect(supabase.from).toHaveBeenCalledWith("quiz_questions");
    expect(supabase.from).toHaveBeenCalledWith("quiz_options");
    expect(screen.getByRole("button", { name: /cascading style sheets/i })).toBeInTheDocument();
  });

  it("allows answer selection, changing, and question navigation", async () => {
    const { supabase } = createSupabaseMock();
    render(<QuizAttempts supabase={supabase} />);
    await startFirstQuiz();

    const firstOption = screen.getByRole("button", { name: /cascading style sheets/i });
    fireEvent.click(firstOption);
    expect(firstOption).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: /computer style syntax/i }));
    expect(screen.getByRole("button", { name: /computer style syntax/i })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: /next question/i }));
    expect(screen.getByText("Which tag creates a link?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /previous/i }));
    expect(screen.getByText("What does CSS stand for?")).toBeInTheDocument();
  });

  it("prevents review submission while questions remain unanswered", async () => {
    const invoke = vi.fn();
    const { supabase } = createSupabaseMock({ invoke });
    render(<QuizAttempts supabase={supabase} />);
    await startFirstQuiz();

    fireEvent.click(screen.getByRole("button", { name: /next question/i }));
    fireEvent.click(screen.getByRole("button", { name: /review answers/i }));
    expect(screen.getByText(/answer all 2 questions to unlock submission/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /submit my answers/i })).toBeDisabled();
    expect(invoke).not.toHaveBeenCalled();
  });

  it("submits through submit-quiz and displays the server-generated score", async () => {
    const invoke = vi.fn().mockResolvedValue({
      data: { resultId: "result-1", totalQuestions: 2, correctAnswers: 1, scorePercent: 50 },
      error: null
    });
    const { supabase } = createSupabaseMock({ invoke });
    render(<QuizAttempts supabase={supabase} />);
    await startFirstQuiz();
    answerBothQuestions();

    fireEvent.click(screen.getByRole("button", { name: /submit my answers/i }));
    expect(await screen.findByRole("heading", { name: /you showed up/i })).toBeInTheDocument();
    expect(screen.getByText("50%" )).toBeInTheDocument();
    expect(invoke).toHaveBeenCalledWith("submit-quiz", {
      body: {
        attemptId: "attempt-1",
        answers: [
          { questionId: "question-1", selectedOptionId: "option-1a" },
          { questionId: "question-2", selectedOptionId: "option-2a" }
        ]
      }
    });
    expect(supabase.from).not.toHaveBeenCalledWith("quiz_attempt_answers");
    expect(supabase.from).not.toHaveBeenCalledWith("quiz_answer_keys");
  });

  it("guards against duplicate submissions", async () => {
    let resolveSubmission: ((value: unknown) => void) | undefined;
    const invoke = vi.fn().mockImplementation(() => new Promise((resolve) => { resolveSubmission = resolve; }));
    const { supabase } = createSupabaseMock({ invoke });
    render(<QuizAttempts supabase={supabase} />);
    await startFirstQuiz();
    answerBothQuestions();

    const submitButton = screen.getByRole("button", { name: /submit my answers/i });
    fireEvent.click(submitButton);
    fireEvent.click(submitButton);
    expect(invoke).toHaveBeenCalledOnce();

    resolveSubmission?.({
      data: { resultId: "result-1", totalQuestions: 2, correctAnswers: 1, scorePercent: 50 },
      error: null
    });
    expect(await screen.findByRole("heading", { name: /you showed up/i })).toBeInTheDocument();
  });

  it("keeps the review available and reports Edge Function failures", async () => {
    const invoke = vi.fn().mockResolvedValue({ data: null, error: new Error("Network unavailable") });
    const { supabase } = createSupabaseMock({ invoke });
    render(<QuizAttempts supabase={supabase} />);
    await startFirstQuiz();
    answerBothQuestions();
    fireEvent.click(screen.getByRole("button", { name: /submit my answers/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Network unavailable");
    expect(screen.getByRole("heading", { name: /ready to make it official/i })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: /submit my answers/i })).toBeEnabled());
  });

  it("requires authentication before creating an attempt", async () => {
    const { supabase, raw } = createSupabaseMock();
    raw.auth.getUser.mockResolvedValue({ data: { user: null }, error: null });
    render(<QuizAttempts supabase={supabase} />);
    fireEvent.click(await screen.findByRole("button", { name: /start quiz/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/please sign in/i);
    expect(supabase.from).not.toHaveBeenCalledWith("quiz_attempts");
  });
});
