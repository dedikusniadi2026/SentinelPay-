import type { Request } from "express";

export function clientIp(request: Request): string | null {
  const value = request.ip ?? request.socket?.remoteAddress ?? "";
  const trimmed = value.trim().slice(0, 64);

  return trimmed.length > 0 ? trimmed : null;
}

export function clientUserAgent(request: Request): string | null {
  const value = request.get("user-agent") ?? "";
  const trimmed = value.trim().slice(0, 500);

  return trimmed.length > 0 ? trimmed : null;
}

export function clientDeviceId(request: Request): string {
  const header = (request.get("x-device-id") ?? "").trim().slice(0, 128);

  return header.length >= 8 ? header : (clientUserAgent(request) ?? "unknown-device");
}

export function deviceLabel(userAgent: string | null): string {
  if (!userAgent) {
    return "Unknown device";
  }

  const browser =
    /Edg\//.test(userAgent)
      ? "Edge"
      : /Firefox\//.test(userAgent)
        ? "Firefox"
        : /Chrome\//.test(userAgent)
          ? "Chrome"
          : /Safari\//.test(userAgent)
            ? "Safari"
            : "Browser";
  const platform =
    /Windows/i.test(userAgent)
      ? "Windows"
      : /Macintosh|Mac OS X/i.test(userAgent)
        ? "macOS"
        : /Android/i.test(userAgent)
          ? "Android"
          : /iPhone|iPad/i.test(userAgent)
            ? "iOS"
            : /Linux/i.test(userAgent)
              ? "Linux"
              : "Unknown OS";

  return `${browser} on ${platform}`.slice(0, 80);
}
