# @quiz-platform/quiz-attempts

An independently buildable React + TypeScript quiz-taking package for the Quiz Platform. It follows the existing `quiz-management` Vite library conventions and injects the application's authenticated Supabase client through component props.

## Requirements

- React 18 or 19
- `@supabase/supabase-js` 2.x
- A Supabase project with the Quiz Platform migrations and deployed `submit-quiz` Edge Function

## Install

```bash
npm install @quiz-platform/quiz-attempts
```

For the polyrepo POC, use a local dependency from the integration repository:

```json
{
  "dependencies": {
    "@quiz-platform/quiz-attempts": "file:../quiz-attempts"
  }
}
```

## Usage

```tsx
import { createClient } from "@supabase/supabase-js";
import { QuizAttempts } from "@quiz-platform/quiz-attempts";
import "@quiz-platform/quiz-attempts/styles.css";

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
);

export function LearnerPage() {
  return <QuizAttempts supabase={supabase} />;
}
```

Pass the same browser Supabase client used by the host application. The package does not create a global client or implement authentication. The user must already have an authenticated session.

## Data and security contract

- Published quizzes are read from `quizzes` with `status = 'published'`.
- Quiz questions are read from `quiz_questions` in `position` order.
- Public answer choices are read from `quiz_options` in `position` order.
- Starting an attempt inserts `{ quiz_id, user_id, status: 'in_progress' }` into `quiz_attempts` using the authenticated session, then reads the generated attempt ID.
- Selected answers remain in component state until submission.
- Submission invokes `supabase.functions.invoke('submit-quiz', { body: { attemptId, answers } })` with `{ questionId, selectedOptionId }` for each question.
- The Edge Function verifies the user's JWT and invokes the trusted database scoring function. The UI displays only the server-returned `resultId`, `totalQuestions`, `correctAnswers`, and `scorePercent`.

This package never queries `quiz_answer_keys`, never writes to `quiz_attempt_answers`, never calculates the authoritative score, and never contains a service-role key. Database RLS remains the authorization boundary.

## Development

```bash
npm install
npm run dev
npm run typecheck
npm run test
npm run build
```

## Exports

- `QuizAttempts` — reusable feature component.
- `QuizAttemptsProps`, `PublishedQuiz`, `QuizQuestion`, `QuizOption`, `QuizAttemptResult`, `AttemptView` — public TypeScript types.
- `@quiz-platform/quiz-attempts/styles.css` — feature styles.
