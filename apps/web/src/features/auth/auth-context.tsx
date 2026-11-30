import { createContext,useContext, type ReactNode, } from "react";
import { useMutation, useQuery,useQueryClient } from "@tanstack/react-query";
import axios from 'axios';
import {
    getCurrentUser,
    login,
    logout,
    register,
    verifyMfaCode,
    type LoginOutcome,
} from "./auth-api";
import type {
    AuthCredentials,AuthUser,
} from '../../types/auth';

interface AuthContextValue {
    user: AuthUser | null;
    isAuthenticated: boolean;
    isLoading: boolean;
    loginUser: (credentials: AuthCredentials) => Promise<LoginOutcome>;
    completeMfaLogin: (code: string) => Promise<AuthUser>;
    registerUser: (credentials: AuthCredentials) => Promise<void>;
    logoutUser: () => Promise<void>;
    isLoggingIn: boolean;
    isRegistering: boolean;
    isLoggingOut: boolean;
}

const AuthContext = createContext<AuthContextValue | undefined>(
    undefined
);

export const authQueryKey = ["auth","me"] as const;

function isUnauthorized(error: unknown): boolean {
    return axios.isAxiosError(error) && error.response?.status === 401;
}

export function AuthProvider({children} : {children: ReactNode}) {
    const queryClient = useQueryClient();

    const userQuery = useQuery({
        queryKey: authQueryKey,
        queryFn: async () => {
            try {
                return await getCurrentUser();
            } catch (error) {
                if(isUnauthorized(error)) {
                    return null;
                }

                throw error;
            }
        },

        retry: false,
        staleTime: 30_000,
        refetchOnWindowFocus: true,
    });

    const loginMutation = useMutation({
        mutationFn: login,
        onSuccess: (outcome) => {
            if (!outcome.mfaRequired) {
                queryClient.setQueryData(authQueryKey, outcome.user);
            }
        },
    });

    const mfaMutation = useMutation({
        mutationFn: verifyMfaCode,
        onSuccess: (user) => {
            queryClient.setQueryData(authQueryKey, user);
        },
    });

    const registerMuation = useMutation({
        mutationFn: register,
    });

    const logoutMutation = useMutation({
        mutationFn: logout,
        onSuccess: async () => {
            queryClient.clear();
        },
    });

    const value: AuthContextValue = {
        user: userQuery.data ?? null,
        isAuthenticated: Boolean(userQuery.data),
        isLoading : userQuery.isPending,

        loginUser: (credentials) => loginMutation.mutateAsync(credentials),
        completeMfaLogin: (code) => mfaMutation.mutateAsync(code),
        registerUser: (credentials) => 
            registerMuation.mutateAsync(credentials),

        logoutUser: () => logoutMutation.mutateAsync(),

        isLoggingIn: loginMutation.isPending,
        isRegistering: registerMuation.isPending,
        isLoggingOut: logoutMutation.isPending,
    };

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider");
  }

  return context;
}