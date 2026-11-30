const API = import.meta.env.VITE_API_BASE_URL;

type CsrfResponse = {
  csrfToken: string;
};

type User = {
  id: string;
  email: string;
  created_at?: string;
};

async function readError(response: Response): Promise<never> {
  const body = await response.json().catch(() => null);
  const message =
    typeof body?.message === "string"
      ? body.message
      : "Request failed";

  throw new Error(message);
}

export async function getCsrfToken(): Promise<string> {
  const response = await fetch(`${API}/auth/csrf`, {
    credentials: "include",
  });

  if (!response.ok) {
    return readError(response);
  }

  const data = (await response.json()) as CsrfResponse;
  return data.csrfToken;
}

export async function login(
  email: string,
  password: string,
  csrfToken: string,
): Promise<{ user: User; csrfToken: string }> {
  const response = await fetch(`${API}/auth/login`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify({ email, password }),
  });

  if (!response.ok) {
    return readError(response);
  }

  return response.json();
}

export async function getCurrentUser(): Promise<{ user: User }> {
  const response = await fetch(`${API}/auth/me`, {
    credentials: "include",
  });

  if (!response.ok) {
    return readError(response);
  }

  return response.json();
}

export async function logout(csrfToken: string): Promise<void> {
  const response = await fetch(`${API}/auth/logout`, {
    method: "POST",
    credentials: "include",
    headers: {
      "X-CSRF-Token": csrfToken,
    },
  });

  if (!response.ok) {
    return readError(response);
  }
}