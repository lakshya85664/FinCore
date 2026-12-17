"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { z } from "zod";

import {
  apiRequest,
  requestJson,
  ApiError,
} from "@/lib/api";

import {
  accessTokenSchema,
  challengeSchema,
  userSchema,
  type User,
  type AuthStatus,
  type AuthChallenge,
} from "@/types/auth";

import type {
  LoginInput,
  RegistrationInput,
  MfaInput,
} from "@/schemas/auth";

const sessionSchema = z.object({
  success: z.literal(true),
  data: accessTokenSchema,
});

type AuthContextValue = {
  user: User | null;
  status: AuthStatus;

  login: (
    input: LoginInput
  ) => Promise<AuthChallenge>;

  register: (
    input: RegistrationInput
  ) => Promise<User>;

  verifyMfa: (
    input: MfaInput
  ) => Promise<User>;

  getAccessToken: () => Promise<string>;

  logout: () => Promise<void>;
};

const AuthContext =
  createContext<AuthContextValue | null>(null);

export function AuthProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [user, setUser] =
    useState<User | null>(null);

  const [status, setStatus] =
    useState<AuthStatus>("loading");

  const tokenRef = useRef<string | null>(null);

  const expiresRef = useRef(0);

  const refreshRef =
    useRef<Promise<string> | null>(null);

  const rememberToken = useCallback(
    (token: string) => {
      tokenRef.current = token;

      // Refresh before the backend's 15-minute TTL.
      expiresRef.current =
        Date.now() + 14 * 60 * 1000;
    },
    []
  );

  const clearSession = useCallback(() => {
    tokenRef.current = null;
    expiresRef.current = 0;

    setUser(null);
    setStatus("anonymous");
  }, []);

  const refresh = useCallback(() => {
    if (refreshRef.current) {
      return refreshRef.current;
    }

    const operation = (async () => {
      try {
        const result = await requestJson(
          "/api/session/refresh",
          sessionSchema,
          { method: "POST" }
        );

        const token = result.data.accessToken;

        rememberToken(token);

        return token;

      } catch (error) {
        if (
          error instanceof ApiError &&
          error.status === 401
        ) {
          clearSession();
        }

        throw error;
      }
    })();

    refreshRef.current = operation;

    void operation.then(
      () => {
        refreshRef.current = null;
      },
      () => {
        refreshRef.current = null;
      }
    );

    return operation;
  }, [clearSession, rememberToken]);

  const getAccessToken = useCallback(async () => {
    if (
      tokenRef.current &&
      Date.now() < expiresRef.current
    ) {
      return tokenRef.current;
    }

    return refresh();
  }, [refresh]);

  const loadProfile = useCallback(
    async (token: string) => {
      const profile = await apiRequest(
        "/auth/me",
        userSchema,
        { token }
      );

      setUser(profile);
      setStatus("authenticated");

      return profile;
    },
    []
  );

  useEffect(() => {
    let active = true;

    async function restore() {
      try {
        const token = await refresh();

        if (!active) return;

        await loadProfile(token);

      } catch (error) {
        if (!active) return;

        if (
          error instanceof ApiError &&
          error.status === 401
        ) {
          clearSession();
        } else {
          setStatus("unavailable");
        }
      }
    }

    void restore();

    return () => {
      active = false;
    };
  }, [refresh, loadProfile, clearSession]);

  async function login(input: LoginInput) {
    return apiRequest(
      "/auth/login",
      challengeSchema,
      {
        method: "POST",
        body: input,
      }
    );
  }

  async function register(
    input: RegistrationInput
  ) {
    return apiRequest(
      "/auth/register",
      userSchema,
      {
        method: "POST",

        body: {
          fullName: input.fullName,
          email: input.email,
          password: input.password,
        },
      }
    );
  }

  async function verifyMfa(input: MfaInput) {
    const result = await requestJson(
      "/api/session/verify",
      sessionSchema,
      {
        method: "POST",
        body: input,
      }
    );

    rememberToken(result.data.accessToken);

    return loadProfile(
      result.data.accessToken
    );
  }

  async function logout() {
    // Avoid racing against an in-flight refresh.
    if (refreshRef.current) {
      await refreshRef.current.catch(() => undefined);
    }

    await requestJson(
      "/api/session/logout",

      z.object({
        success: z.literal(true),
      }),

      {
        method: "POST",
        token: tokenRef.current ?? undefined,
      }
    );

    clearSession();
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        status,
        login,
        register,
        verifyMfa,
        getAccessToken,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error(
      "useAuth must be used inside AuthProvider"
    );
  }

  return context;
}