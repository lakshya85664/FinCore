"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";

import { useAssistant } from "@/hooks/use-assistant";
import { errorMessage } from "@/lib/api";

import {
  assistantQuestionSchema,
  assistantStatusLabels,
  type ChatExchange,
  type AssistantFeedback,
} from "@/types/assistant";

const suggestions = [
  "What is the financial transfer policy?",
  "How does the refund process work?",
  "How can I dispute a transaction?",
  "How does FinCore protect my account?",
];

export function AssistantWorkspace() {
  const { askQuestion } = useAssistant();

  const [question, setQuestion] = useState("");
  const [history, setHistory] = useState<ChatExchange[]>([]);
  const [busy, setBusy] = useState(false);
  const [validationError, setValidationError] = useState("");

  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => controller.current?.abort();
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();

    if (controller.current) return;

    const parsed = assistantQuestionSchema.safeParse({
      question,
    });

    if (!parsed.success) {
      setValidationError(
        "Enter a question between 3 and 2000 characters."
      );
      return;
    }

    const id = crypto.randomUUID();
    const request = new AbortController();

    controller.current = request;

    setValidationError("");
    setBusy(true);
    setQuestion("");

    setHistory(previous => [
      ...previous,
      {
        id,
        question: parsed.data.question,
        createdAt: new Date().toISOString(),
      },
    ]);

    try {
      const response = await askQuestion(
        parsed.data.question,
        request.signal
      );

      if (request.signal.aborted) return;

      setHistory(previous =>
        previous.map(item =>
          item.id === id
            ? { ...item, response }
            : item
        )
      );
    } catch (error) {
      setHistory(previous =>
        previous.map(item =>
          item.id === id
            ? {
                ...item,
                cancelled: request.signal.aborted,
                error: request.signal.aborted
                  ? undefined
                  : errorMessage(error),
              }
            : item
        )
      );
    } finally {
      if (request.signal.aborted) {
        setHistory(previous =>
          previous.map(item =>
            item.id === id
              ? { ...item, cancelled: true }
              : item
          )
        );
      }

      controller.current = null;
      setBusy(false);
    }
  }

  function feedback(
    id: string,
    value: AssistantFeedback
  ) {
    setHistory(previous =>
      previous.map(item =>
        item.id === id
          ? { ...item, feedback: value }
          : item
      )
    );
  }

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm text-primary">
          Financial intelligence
        </p>

        <h1 className="mt-2 text-3xl font-bold">
          AI Assistant
        </h1>

        <p className="mt-2 text-muted">
          Ask questions about FinCore policies,
          financial services and account security.
        </p>
      </header>

      <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
        Simulation environment. The assistant provides
        information and decision support only.
        It cannot directly execute financial transactions.
        Do not enter passwords, OTPs or payment credentials.
      </div>

      <section className="rounded-xl border border-border bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">
            Conversation
          </h2>

          <button
            type="button"
            disabled={busy}
            onClick={() => setHistory([])}
            className="rounded-lg border border-border px-4 py-2 text-sm disabled:opacity-40"
          >
            Clear conversation
          </button>
        </div>

        {history.length === 0 && (
          <div className="py-8">
            <h3 className="font-semibold">
              How can I help you today?
            </h3>

            <p className="mt-2 text-sm text-muted">
              Select a suggested question or enter your own.
            </p>

            <div className="mt-5 grid gap-3 md:grid-cols-2">
              {suggestions.map(suggestion => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => setQuestion(suggestion)}
                  className="rounded-lg border border-border p-4 text-left text-sm hover:border-primary hover:bg-blue-50"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        )}

        <div
          className="mt-5 space-y-6"
          aria-live="polite"
        >
          {history.map(item => (
            <article key={item.id} className="space-y-3">
              <div className="ml-auto max-w-3xl rounded-xl bg-blue-50 p-4">
                <p className="text-xs font-semibold text-primary">
                  You
                </p>

                <p className="mt-2 whitespace-pre-wrap wrap-break-word">
                  {item.question}
                </p>
              </div>

              <div className="max-w-4xl rounded-xl border border-border bg-slate-50 p-5">
                <p className="text-xs font-semibold text-muted">
                  FinCore Assistant
                </p>

                {item.cancelled ? (
                  <p className="mt-3 text-sm text-muted">
                    Request cancelled in the browser.
                  </p>
                ) : item.error ? (
                  <p
                    role="alert"
                    className="mt-3 text-sm text-red-700"
                  >
                    {item.error}
                  </p>
                ) : item.response ? (
                  <>
                    <p className="mt-3 text-xs font-semibold text-primary">
                      {
                        assistantStatusLabels[
                          item.response.status
                        ]
                      }
                    </p>

                    <p className="mt-3 whitespace-pre-wrap wrap-break-word leading-relaxed">
                      {item.response.answer}
                    </p>

                    {item.response.requires_human_review && (
                      <div className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                        Human review is recommended.
                      </div>
                    )}

                    {item.response.fallback_used && (
                      <div className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                        A fallback response was used.
                      </div>
                    )}

                    {item.response.citations.length > 0 && (
                      <div className="mt-5 border-t border-border pt-4">
                        <h3 className="text-sm font-semibold">
                          Knowledge sources
                        </h3>

                        <div className="mt-3 space-y-2">
                          {item.response.citations.map(source => (
                            <div
                              key={source.chunk_id}
                              className="rounded-lg border border-border bg-white p-3"
                            >
                              <p className="text-sm font-medium">
                                {source.title}
                              </p>

                              <p className="mt-1 wrap-break-word text-xs text-muted">
                                {source.source_reference}
                              </p>

                              <p className="mt-1 text-xs text-muted">
                                Retrieval score:{" "}
                                {source.similarity_score.toFixed(3)}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <details className="mt-5 rounded-lg border border-border bg-white p-3 text-sm">
                      <summary className="cursor-pointer font-medium">
                        Response details
                      </summary>

                      <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                        <div>
                          <dt className="text-muted">Provider</dt>
                          <dd>{item.response.provider}</dd>
                        </div>

                        <div>
                          <dt className="text-muted">Model</dt>
                          <dd>{item.response.model}</dd>
                        </div>

                        <div>
                          <dt className="text-muted">Prompt version</dt>
                          <dd>{item.response.prompt_version}</dd>
                        </div>

                        <div>
                          <dt className="text-muted">Latency</dt>
                          <dd>{item.response.latency_ms} ms</dd>
                        </div>

                        <div>
                          <dt className="text-muted">Total tokens</dt>
                          <dd>
                            {item.response.token_usage.total_tokens}
                            {item.response.token_usage.estimated
                              ? " (estimated)"
                              : ""}
                          </dd>
                        </div>

                        <div>
                          <dt className="text-muted">Simulation</dt>
                          <dd>
                            {item.response.simulation ? "Yes" : "No"}
                          </dd>
                        </div>

                        <div className="sm:col-span-2">
                          <dt className="text-muted">Correlation ID</dt>
                          <dd className="wrap-break-word">
                            {item.response.correlation_id}
                          </dd>
                        </div>
                      </dl>
                    </details>

                    <p className="mt-4 text-xs text-muted">
                      {item.response.disclaimer}
                    </p>

                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      <span className="text-xs text-muted">
                        Was this helpful?
                      </span>

                      {(["helpful", "unhelpful"] as const).map(value => (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={item.feedback === value}
                          onClick={() => feedback(item.id, value)}
                          className={`rounded-lg border px-3 py-2 text-xs ${
                            item.feedback === value
                              ? "border-primary bg-blue-50 text-primary"
                              : "border-border bg-white"
                          }`}
                        >
                          {value === "helpful" ? "Yes" : "No"}
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  <p role="status" className="mt-3 animate-pulse text-sm text-muted">
                    Retrieving knowledge and preparing a response...
                  </p>
                )}
              </div>
            </article>
          ))}
        </div>

        <form onSubmit={submit} className="mt-6 space-y-3">
          <label
            htmlFor="assistant-question"
            className="block text-sm font-medium"
          >
            Your question
          </label>

          <textarea
            id="assistant-question"
            value={question}
            onChange={event => setQuestion(event.target.value)}
            maxLength={2000}
            rows={4}
            disabled={busy}
            placeholder="Ask a financial policy question..."
            className="w-full rounded-lg border border-border p-3 focus:outline-primary disabled:opacity-50"
          />

          <p className="text-right text-xs text-muted">
            {question.length}/2000 characters
          </p>

          {validationError && (
            <p role="alert" className="text-sm text-red-700">
              {validationError}
            </p>
          )}

          <div className="flex gap-3">
            <button
              type="submit"
              disabled={busy || question.trim().length < 3}
              className="flex-1 rounded-lg bg-primary px-4 py-3 font-medium text-white disabled:opacity-50"
            >
              {busy ? "Processing..." : "Send question"}
            </button>

            {busy && (
              <button
                type="button"
                onClick={() => controller.current?.abort()}
                className="rounded-lg border border-border px-4 py-3"
              >
                Cancel
              </button>
            )}
          </div>
        </form>

        <p className="mt-4 text-xs text-muted">
          Conversation history and feedback are temporary.
          Each question is processed independently.
          Cancelling a request does not guarantee that
          server-side processing stops.
        </p>
      </section>
    </div>
  );
}