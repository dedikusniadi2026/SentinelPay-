import { describe, expect, it } from "vitest";

import { authSchema } from "./auth-schema";

describe("authSchema", () => {
  it("accepts a valid email and password", () => {
    const result = authSchema.safeParse({
      email: "user@example.com",
      password: "sentinelpay-password",
    });

    expect(result.success).toBe(true);
  });

  it("trims the email before validation", () => {
    const result = authSchema.safeParse({
      email: "  user@example.com  ",
      password: "sentinelpay-password",
    });

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.email).toBe("user@example.com");
    }
  });

  it("rejects an invalid email", () => {
    const result = authSchema.safeParse({
      email: "not-an-email",
      password: "sentinelpay-password",
    });

    expect(result.success).toBe(false);
  });

  it("rejects passwords shorter than 12 characters", () => {
    const result = authSchema.safeParse({
      email: "user@example.com",
      password: "short",
    });

    expect(result.success).toBe(false);
  });
});
