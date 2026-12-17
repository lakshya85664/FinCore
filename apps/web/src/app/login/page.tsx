"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { AuthLayout } from "@/components/layout/auth-layout";

import {
  FormField,
  PrimaryButton,
  ErrorAlert,
} from "@/components/ui/form-controls";

import { useAuth } from "@/providers/auth-provider";

import {
  loginSchema,
  mfaSchema,
  type LoginInput,
  type MfaInput,
} from "@/schemas/auth";

import { errorMessage } from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const auth = useAuth();

  const [challengeId, setChallengeId] =
    useState<string | null>(null);

  const [error, setError] = useState("");

  const loginForm = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  const mfaForm = useForm<MfaInput>({
    resolver: zodResolver(mfaSchema),
    defaultValues: {
      challengeId: "",
      code: "",
    },
  });

  useEffect(() => {
    if (auth.status === "authenticated") {
      router.replace("/dashboard");
    }
  }, [auth.status, router]);

  async function submitLogin(input: LoginInput) {
    setError("");

    try {
      const challenge = await auth.login(input);

      setChallengeId(challenge.challengeId);

      mfaForm.reset({
        challengeId: challenge.challengeId,
        code: "",
      });

      loginForm.resetField("password");

    } catch (error) {
      setError(errorMessage(error));
    }
  }

  async function submitMfa(input: MfaInput) {
    setError("");

    try {
      await auth.verifyMfa(input);
      mfaForm.reset();
      router.replace("/dashboard");

    } catch (error) {
      setError(errorMessage(error));
    }
  }

  function restartLogin() {
    setChallengeId(null);
    setError("");
    mfaForm.reset();
  }

  return (
    <AuthLayout>
      {challengeId ? (
        <>
          <h2 className="text-2xl font-bold">
            Verify your identity
          </h2>

          <p className="mt-2 text-sm text-muted">
            Enter your six-digit verification code.
          </p>

          <div className="my-5 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
            Development simulation: the verification
            code is available in the Express API terminal.
          </div>

          <form
            onSubmit={mfaForm.handleSubmit(submitMfa)}
            className="space-y-5"
          >
            <ErrorAlert message={error} />

            <input
              type="hidden"
              {...mfaForm.register("challengeId")}
            />

            <FormField
              label="Verification code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              error={
                mfaForm.formState.errors.code?.message
              }
              {...mfaForm.register("code")}
            />

            <PrimaryButton
              type="submit"
              disabled={mfaForm.formState.isSubmitting}
            >
              {mfaForm.formState.isSubmitting
                ? "Verifying..."
                : "Verify and sign in"}
            </PrimaryButton>

            <button
              type="button"
              onClick={restartLogin}
              disabled={mfaForm.formState.isSubmitting}
              className="w-full text-sm text-primary"
            >
              Return to login
            </button>
          </form>
        </>
      ) : (
        <>
          <h2 className="text-2xl font-bold">
            Welcome back
          </h2>

          <p className="mt-2 text-sm text-muted">
            Sign in to your financial workspace.
          </p>

          <form
            onSubmit={loginForm.handleSubmit(submitLogin)}
            className="mt-8 space-y-5"
          >
            <ErrorAlert message={error} />

            <FormField
              label="Email address"
              type="email"
              autoComplete="email"
              error={
                loginForm.formState.errors.email?.message
              }
              {...loginForm.register("email")}
            />

            <FormField
              label="Password"
              type="password"
              autoComplete="current-password"
              error={
                loginForm.formState.errors.password?.message
              }
              {...loginForm.register("password")}
            />

            <PrimaryButton
              type="submit"
              disabled={
                loginForm.formState.isSubmitting ||
                auth.status === "loading"
              }
            >
              {loginForm.formState.isSubmitting
                ? "Signing in..."
                : "Continue securely"}
            </PrimaryButton>
          </form>

          <p className="mt-6 text-center text-sm text-muted">
            New to FinCore?{" "}
            <Link
              href="/register"
              className="font-medium text-primary"
            >
              Create an account
            </Link>
          </p>
        </>
      )}
    </AuthLayout>
  );
}