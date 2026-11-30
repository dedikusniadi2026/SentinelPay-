import axios from "axios";

export function getApiErrorMessage(
  error: unknown,
  fallback = "Something went wrong. Please try again.",
): string {
  if (axios.isAxiosError(error)) {
    const payload: unknown = error.response?.data;
    const message =
      typeof payload === "object" && payload !== null && "message" in payload
        ? payload.message
        : undefined;

    if (Array.isArray(message)) {
      return message.join(", ");
    }

    if (typeof message === "string" && message.length > 0) {
      return message;
    }

    if (error.code === "ERR_NETWORK") {
      return "Unable to reach the server. Check your connection.";
    }
  }

  if (error instanceof Error && error.message.length > 0) {
    return error.message;
  }

  return fallback;
}
