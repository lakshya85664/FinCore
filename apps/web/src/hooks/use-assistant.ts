"use client";

import { useAuth } from "@/providers/auth-provider";
import { apiRequest } from "@/lib/api";

import {
  assistantQuestionSchema,
  assistantResponseSchema,
} from "@/types/assistant";

export function useAssistant() {
  const auth = useAuth();

  async function askQuestion(
    question: string,
    signal?: AbortSignal
  ) {
    const body = assistantQuestionSchema.parse({
      question,
    });

    const token = await auth.getAccessToken();

    return apiRequest(
      "/assistant/chat",
      assistantResponseSchema,
      {
        method: "POST",
        body,
        token,
        signal,
      }
    );
  }

  return {
    askQuestion,
  };
}