import { api } from "./api";

interface CsrfResponse {
  csrfToken: string;
}

let csrfToken: string | null = null;
let csrfRequest: Promise<string> | null = null;

export async function getCsrfToken(): Promise<string> {
  if (csrfToken) {
    return csrfToken;
  }

  if (csrfRequest) {
    return csrfRequest;
  }

  csrfRequest = api
    .get<CsrfResponse>("/auth/csrf")
    .then(({ data }) => {
      if (
        typeof data.csrfToken !== "string" ||
        data.csrfToken.length === 0
      ) {
        throw new Error("API returned an invalid CSRF token");
      }

      csrfToken = data.csrfToken;
      return csrfToken;
    })
    .finally(() => {
      csrfRequest = null;
    });

  return csrfRequest;
}

export async function refreshCsrfToken(): Promise<string> {
  csrfToken = null;
  return getCsrfToken();
}

export function clearCsrfToken(): void {
  csrfToken = null;
  csrfRequest = null;
}