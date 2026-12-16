import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  QuizAttemptResult,
  QuizAttemptsProps,
  QuizQuestion,
  PublishedQuiz
} from "./types";
import "./styles.css";

const optionLetters = ["A", "B", "C", "D", "E", "F"];

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function formatDate(value: string | null): string {
  if (!value) return "Recently published";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Published";
  return `Published ${new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric"
  }).format(date)}`;
}

export function QuizAttempts({ supabase }: QuizAttemptsProps) {
  const [quizzes, setQuizzes] = useState<PublishedQuiz[]>([]);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [view, setView] = useState<"catalog" | "quiz" | "review" | "result">("catalog");
  const [selectedQuiz, setSelectedQuiz] = useState<PublishedQuiz | null>(null);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [attemptId, setAttemptId] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [result, setResult] = useState<QuizAttemptResult | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const submittingRef = useRef(false);

  const loadQuizzes = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data, error: fetchError } = await supabase
        .from("quizzes")
        .select("id,title,description,published_at")
        .eq("status", "published")
        .order("published_at", { ascending: false });

      if (fetchError) throw fetchError;
      setQuizzes((data ?? []) as PublishedQuiz[]);
    } catch (err) {
      setError(getErrorMessage(err, "Unable to load published quizzes."));
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    void loadQuizzes();
  }, [loadQuizzes]);

  const answeredCount = useMemo(
    () => questions.filter((question) => Boolean(answers[question.id])).length,
    [answers, questions]
  );
  const currentQuestion = questions[currentIndex];
  const progress = questions.length ? (answeredCount / questions.length) * 100 : 0;

  const startQuiz = async (quiz: PublishedQuiz) => {
    if (starting) return;
    setStarting(true);
    setError("");
    setNotice("");

    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) throw new Error("Please sign in to start a quiz.");

      const { data: attempt, error: attemptError } = await supabase
        .from("quiz_attempts")
        .insert({
          quiz_id: quiz.id,
          user_id: authData.user.id,
          status: "in_progress"
        })
        .select("id")
        .single();

      if (attemptError) throw attemptError;
      if (!attempt?.id) throw new Error("The quiz attempt could not be created.");

      const { data: questionRows, error: questionError } = await supabase
        .from("quiz_questions")
        .select("id,question_text,position")
        .eq("quiz_id", quiz.id)
        .order("position", { ascending: true });

      if (questionError) throw questionError;
      const questionList = (questionRows ?? []) as Omit<QuizQuestion, "options">[];
      if (!questionList.length) throw new Error("This quiz does not have any questions yet.");

      const questionIds = questionList.map((question) => question.id);
      const { data: optionRows, error: optionError } = await supabase
        .from("quiz_options")
        .select("id,question_id,option_text,position")
        .in("question_id", questionIds)
        .order("position", { ascending: true });

      if (optionError) throw optionError;

      const options = optionRows ?? [];
      const loadedQuestions: QuizQuestion[] = questionList.map((question) => ({
        ...question,
        options: options.filter((option: { question_id: string }) => option.question_id === question.id)
      }));

      if (loadedQuestions.some((question) => question.options.length < 2)) {
        throw new Error("One or more questions do not have enough answer options.");
      }

      setSelectedQuiz(quiz);
      setAttemptId(attempt.id as string);
      setQuestions(loadedQuestions);
      setAnswers({});
      setCurrentIndex(0);
      setResult(null);
      setView("quiz");
    } catch (err) {
      setError(getErrorMessage(err, "Unable to start this quiz. Please try again."));
    } finally {
      setStarting(false);
    }
  };

  const selectAnswer = (questionId: string, optionId: string) => {
    setAnswers((current) => ({ ...current, [questionId]: optionId }));
    setError("");
  };

  const submitQuiz = async () => {
    if (submittingRef.current || submitting) return;
    const missingCount = questions.length - answeredCount;
    if (missingCount > 0) {
      setError(`Please answer all questions before submitting. ${missingCount} remaining.`);
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setError("");

    try {
      const payload = {
        attemptId,
        answers: questions.map((question) => ({
          questionId: question.id,
          selectedOptionId: answers[question.id]
        }))
      };
      const { data, error: functionError } = await supabase.functions.invoke(
        "submit-quiz",
        { body: payload }
      );

      if (functionError) throw functionError;
      if (data?.error) throw new Error(data.error);
      if (
        !data ||
        typeof data.resultId !== "string" ||
        typeof data.totalQuestions !== "number" ||
        typeof data.correctAnswers !== "number" ||
        typeof data.scorePercent !== "number"
      ) {
        throw new Error("The server returned an invalid quiz result. Please retry.");
      }

      setResult(data as QuizAttemptResult);
      setView("result");
    } catch (err) {
      setError(getErrorMessage(err, "Your answers could not be submitted. Please try again."));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const backToCatalog = () => {
    setView("catalog");
    setSelectedQuiz(null);
    setQuestions([]);
    setAnswers({});
    setAttemptId("");
    setResult(null);
    setError("");
    setNotice("");
    void loadQuizzes();
  };

  return (
    <main className="qa-app">
      <header className="qa-topbar">
        <button className="qa-brand" onClick={backToCatalog} aria-label="Quizflow home">
          <span className="qa-brand-icon">Q</span>
          <span>quiz<span>flow</span></span>
        </button>
        <div className="qa-topbar-right">
          <span className="qa-live-dot" />
          <span>Learning space</span>
        </div>
      </header>

      <div className="qa-shell">
        {error && (
          <div className="qa-alert" role="alert">
            <span>{error}</span>
            <button onClick={() => setError("")} aria-label="Dismiss error">×</button>
          </div>
        )}
        {notice && <div className="qa-notice" role="status">{notice}</div>}

        {view === "catalog" && (
          <section className="qa-catalog" aria-labelledby="qa-catalog-title">
            <div className="qa-hero">
              <div className="qa-hero-copy">
                <span className="qa-eyebrow">YOUR NEXT WIN STARTS HERE</span>
                <h1 id="qa-catalog-title">A little challenge.<br /><span>A lot of progress.</span></h1>
                <p>Pick a quiz, trust what you know, and make every question count.</p>
              </div>
              <div className="qa-hero-art" aria-hidden="true">
                <div className="qa-orbit qa-orbit-one" />
                <div className="qa-orbit qa-orbit-two" />
                <div className="qa-hero-bubble">✦</div>
                <div className="qa-hero-card"><span>✧</span><strong>Ready?</strong><small>Let's find out.</small></div>
                <span className="qa-spark qa-spark-one">✦</span>
                <span className="qa-spark qa-spark-two">＋</span>
              </div>
            </div>

            <div className="qa-section-heading">
              <div>
                <span className="qa-eyebrow">THE LINEUP</span>
                <h2>Explore quizzes</h2>
                <p>Fresh challenges, ready when you are.</p>
              </div>
              <span className="qa-count-pill">{quizzes.length} {quizzes.length === 1 ? "quiz" : "quizzes"}</span>
            </div>

            {loading ? (
              <div className="qa-state-card" role="status"><span className="qa-spinner" />Loading your quizzes…</div>
            ) : quizzes.length === 0 ? (
              <div className="qa-state-card qa-empty">
                <div className="qa-empty-icon">✦</div>
                <h3>No quizzes just yet</h3>
                <p>When a quiz is published, you’ll find it here. Check back soon!</p>
                <button className="qa-button qa-button-secondary" onClick={() => void loadQuizzes()}>Refresh quizzes</button>
              </div>
            ) : (
              <div className="qa-quiz-grid">
                {quizzes.map((quiz, index) => (
                  <article className="qa-quiz-card" key={quiz.id}>
                    <div className={`qa-quiz-card-art qa-art-${index % 3}`}>
                      <span className="qa-card-number">{String(index + 1).padStart(2, "0")}</span>
                      <span className="qa-card-symbol">{["✦", "◈", "✳"][index % 3]}</span>
                      <span className="qa-published-tag"><i /> Published</span>
                    </div>
                    <div className="qa-quiz-card-content">
                      <span className="qa-card-meta">{formatDate(quiz.published_at)}</span>
                      <h3>{quiz.title}</h3>
                      <p>{quiz.description?.trim() || "Put your knowledge to the test with this quiz."}</p>
                      <button className="qa-button qa-button-primary qa-start-button" onClick={() => void startQuiz(quiz)} disabled={starting}>
                        {starting ? "Getting ready…" : "Start quiz"}<span aria-hidden="true">→</span>
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {(view === "quiz" || view === "review") && selectedQuiz && (
          <section className="qa-taking" aria-labelledby="qa-quiz-title">
            <div className="qa-taking-header">
              <button className="qa-back-link" onClick={() => setView("catalog")}>← <span>Exit quiz</span></button>
              <div className="qa-taking-title"><span>NOW PLAYING</span><strong>{selectedQuiz.title}</strong></div>
              <span className="qa-progress-label">{answeredCount}/{questions.length} answered</span>
            </div>
            <div className="qa-progress-track" aria-label={`${Math.round(progress)}% answered`}>
              <div className="qa-progress-fill" style={{ width: `${progress}%` }} />
            </div>

            {view === "quiz" && currentQuestion && (
              <div className="qa-question-layout">
                <aside className="qa-question-rail">
                  <span className="qa-rail-label">YOUR PROGRESS</span>
                  <div className="qa-question-dots">
                    {questions.map((question, index) => (
                      <button
                        key={question.id}
                        className={`qa-question-dot ${index === currentIndex ? "active" : ""} ${answers[question.id] ? "answered" : ""}`}
                        onClick={() => setCurrentIndex(index)}
                        aria-label={`Go to question ${index + 1}${answers[question.id] ? ", answered" : ", unanswered"}`}
                        aria-current={index === currentIndex ? "step" : undefined}
                      >{index + 1}</button>
                    ))}
                  </div>
                  <div className="qa-rail-tip"><span>✦</span><p>Take your time. You can change an answer anytime before submitting.</p></div>
                </aside>

                <div className="qa-question-main">
                  <div className="qa-question-card">
                    <div className="qa-question-kicker"><span>QUESTION {currentIndex + 1}</span><span>{questions.length} TOTAL</span></div>
                    <h2 id="qa-quiz-title">{currentQuestion.question_text}</h2>
                    <p className="qa-select-hint">Choose one answer below</p>
                    <div className="qa-options" role="group" aria-label="Answer options">
                      {currentQuestion.options.map((option, index) => {
                        const selected = answers[currentQuestion.id] === option.id;
                        return (
                          <button
                            type="button"
                            key={option.id}
                            className={`qa-option ${selected ? "selected" : ""}`}
                            onClick={() => selectAnswer(currentQuestion.id, option.id)}
                            aria-pressed={selected}
                          >
                            <span className="qa-option-letter">{optionLetters[index] ?? index + 1}</span>
                            <span className="qa-option-text">{option.option_text}</span>
                            <span className="qa-option-check" aria-hidden="true">{selected ? "✓" : ""}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="qa-question-actions">
                    <button className="qa-button qa-button-secondary" onClick={() => setCurrentIndex((index) => Math.max(0, index - 1))} disabled={currentIndex === 0}>← Previous</button>
                    {currentIndex < questions.length - 1 ? (
                      <button className="qa-button qa-button-primary" onClick={() => setCurrentIndex((index) => Math.min(questions.length - 1, index + 1))}>Next question <span>→</span></button>
                    ) : (
                      <button className="qa-button qa-button-primary" onClick={() => setView("review")}>Review answers <span>→</span></button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {view === "review" && (
              <div className="qa-review-wrap">
                <div className="qa-review-card">
                  <div className="qa-review-icon">✦</div>
                  <span className="qa-eyebrow">FINAL CHECK</span>
                  <h2>Ready to make it official?</h2>
                  <p>Take one last look at your answers. You can jump back to any question before you submit.</p>
                  <div className="qa-review-summary">
                    <div><strong>{answeredCount}</strong><span>Answered</span></div>
                    <div><strong>{questions.length - answeredCount}</strong><span>Unanswered</span></div>
                    <div><strong>{questions.length}</strong><span>Total</span></div>
                  </div>
                  <div className="qa-review-list">
                    {questions.map((question, index) => {
                      const selectedOption = question.options.find((option) => option.id === answers[question.id]);
                      return (
                        <button className="qa-review-row" key={question.id} onClick={() => { setCurrentIndex(index); setView("quiz"); }}>
                          <span className={`qa-review-status ${selectedOption ? "complete" : "incomplete"}`}>{selectedOption ? "✓" : "!"}</span>
                          <span className="qa-review-question"><strong>Question {index + 1}</strong><small>{question.question_text}</small></span>
                          <span className="qa-review-answer">{selectedOption?.option_text ?? "Not answered"}</span>
                          <span className="qa-review-edit">Edit →</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="qa-review-actions">
                    <button className="qa-button qa-button-secondary" onClick={() => { setCurrentIndex(questions.length - 1); setView("quiz"); }}>← Back to quiz</button>
                    <button className="qa-button qa-button-primary" onClick={() => void submitQuiz()} disabled={submitting || answeredCount !== questions.length}>
                      {submitting ? "Submitting…" : "Submit my answers"}<span>→</span>
                    </button>
                  </div>
                  {answeredCount !== questions.length && <p className="qa-review-warning">Answer all {questions.length} questions to unlock submission.</p>}
                </div>
              </div>
            )}
          </section>
        )}

        {view === "result" && result && selectedQuiz && (
          <section className="qa-result-view" aria-labelledby="qa-result-title">
            <div className="qa-result-card">
              <div className="qa-result-confetti" aria-hidden="true"><span>✦</span><span>＋</span><span>✧</span><span>✳</span></div>
              <div className="qa-result-medal">🏆</div>
              <span className="qa-eyebrow">QUIZ COMPLETED</span>
              <h1 id="qa-result-title">You showed up. <span>That counts.</span></h1>
              <p className="qa-result-quiz-name">{selectedQuiz.title}</p>
              <div className="qa-score-ring" style={{ "--score": `${Math.max(0, Math.min(100, result.scorePercent))}%` } as React.CSSProperties}>
                <div><strong>{result.scorePercent}%</strong><span>Your score</span></div>
              </div>
              <div className="qa-result-stats">
                <div><strong>{result.correctAnswers}</strong><span>Correct answers</span></div>
                <div><strong>{result.totalQuestions}</strong><span>Total questions</span></div>
                <div><strong>✓</strong><span>Result saved</span></div>
              </div>
              <p className="qa-result-note">Your score was calculated and saved securely by Quizflow.</p>
              <button className="qa-button qa-button-primary" onClick={backToCatalog}>Explore more quizzes <span>→</span></button>
            </div>
          </section>
        )}
      </div>
      <footer className="qa-footer"><span>quiz<span>flow</span></span><span>Keep curious. Keep growing.</span></footer>
    </main>
  );
}
