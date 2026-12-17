"use client";

import { useState } from "react";
import Link from "next/link";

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
  registrationSchema,
  type RegistrationInput,
} from "@/schemas/auth";

import { errorMessage } from "@/lib/api";

export default function RegisterPage() {
  const auth = useAuth();

  const [error, setError] = useState("");
  const [completed, setCompleted] = useState(false);

  const form = useForm<RegistrationInput>({
    resolver: zodResolver(registrationSchema),

    defaultValues: {
      fullName: "",
      email: "",
      password: "",
      confirmPassword: "",
    },
  });

  async function submit(input: RegistrationInput) {
    setError("");

    try {
      await auth.register(input);
      form.reset();
      setCompleted(true);

    } catch (error) {
      setError(errorMessage(error));
    }
  }

  return (
    <AuthLayout>
      {completed ? (
        <div className="space-y-5">
          <h2 className="text-2xl font-bold text-success">
            Account created
          </h2>

          <p className="text-sm text-muted">
            Your customer account is ready.
            Sign in to access your workspace.
          </p>

          <Link
            href="/login"
            className="block rounded-lg bg-primary px-4 py-3 text-center text-sm font-semibold text-white"
          >
            Continue to login
          </Link>
        </div>
      ) : (
        <>
          <h2 className="text-2xl font-bold">
            Create your account
          </h2>

          <p className="mt-2 text-sm text-muted">
            Register for the FinCore customer workspace.
          </p>

          <form
            onSubmit={form.handleSubmit(submit)}
            className="mt-8 space-y-5"
          >
            <ErrorAlert message={error} />

            <FormField
              label="Full name"
              autoComplete="name"
              error={form.formState.errors.fullName?.message}
              {...form.register("fullName")}
            />

            <FormField
              label="Email address"
              type="email"
              autoComplete="email"
              error={form.formState.errors.email?.message}
              {...form.register("email")}
            />

            <FormField
              label="Password"
              type="password"
              autoComplete="new-password"
              error={form.formState.errors.password?.message}
              {...form.register("password")}
            />

            <FormField
              label="Confirm password"
              type="password"
              autoComplete="new-password"
              error={
                form.formState.errors.confirmPassword?.message
              }
              {...form.register("confirmPassword")}
            />

            <p className="text-xs text-muted">
              Use at least 10 characters.
            </p>

            <PrimaryButton
              type="submit"
              disabled={form.formState.isSubmitting}
            >
              {form.formState.isSubmitting
                ? "Creating account..."
                : "Create customer account"}
            </PrimaryButton>
          </form>

          <p className="mt-6 text-center text-sm text-muted">
            Already registered?{" "}
            <Link
              href="/login"
              className="font-medium text-primary"
            >
              Sign in
            </Link>
          </p>
        </>
      )}
    </AuthLayout>
  );
}