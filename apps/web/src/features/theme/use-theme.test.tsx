import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { useTheme } from "./use-theme";

describe("useTheme", () => {
  beforeEach(() => {
    document.head.innerHTML =
      '<meta name="theme-color" content="#0a0a0b" />';
  });

  it("defaults to dark when no theme is persisted", () => {
    document.documentElement.dataset.theme = "dark";

    const { result } = renderHook(() => useTheme());

    expect(result.current.theme).toBe("dark");
  });

  it("reads the theme from the document element", () => {
    document.documentElement.dataset.theme = "light";

    const { result } = renderHook(() => useTheme());

    expect(result.current.theme).toBe("light");
  });

  it("toggles the theme, persists it and updates the theme-color meta", () => {
    document.documentElement.dataset.theme = "dark";

    const { result } = renderHook(() => useTheme());

    act(() => {
      result.current.toggleTheme();
    });

    expect(result.current.theme).toBe("light");
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(localStorage.getItem("sentinelpay-theme")).toBe("light");
    expect(
      document
        .querySelector('meta[name="theme-color"]')
        ?.getAttribute("content"),
    ).toBe("#f4f6fa");

    act(() => {
      result.current.toggleTheme();
    });

    expect(result.current.theme).toBe("dark");
    expect(localStorage.getItem("sentinelpay-theme")).toBe("dark");
  });
});
