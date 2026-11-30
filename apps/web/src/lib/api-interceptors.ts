import type { InternalAxiosRequestConfig } from "axios";
import { api } from "./api";
import { getCsrfToken } from "./csrf";

const unsafeMethods = new Set(["post", "put", "patch", "delete"]);

async function attachCsrfToken(
  config: InternalAxiosRequestConfig,
): Promise<InternalAxiosRequestConfig> {
  const method = config.method?.toLowerCase();

  if (method && unsafeMethods.has(method)) {
    const token = await getCsrfToken();

    config.headers.set("X-CSRF-Token", token);
  }

  return config;
}

api.interceptors.request.use(attachCsrfToken);