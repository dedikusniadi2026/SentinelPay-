import { beforeEach, describe, expect, it, vi } from "vitest";

const getMock = vi.hoisted(() => vi.fn());

vi.mock("../../lib/api", () => ({
  api: { get: getMock },
}));

import { downloadStatement } from "./transfer-api";

describe("downloadStatement", () => {
  const createObjectURL = vi.fn(() => "blob:sentinelpay-statement");
  const revokeObjectURL = vi.fn();
  let clickedAnchor: HTMLAnchorElement | null = null;

  beforeEach(() => {
    getMock.mockReset();
    createObjectURL.mockClear();
    revokeObjectURL.mockClear();
    clickedAnchor = null;

    Object.defineProperty(URL, "createObjectURL", {
      value: createObjectURL,
      configurable: true,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      value: revokeObjectURL,
      configurable: true,
    });

    const createElement = document.createElement.bind(document);

    vi.spyOn(document, "createElement").mockImplementation(
      (tagName: string) => {
        const element = createElement(tagName);

        if (tagName === "a") {
          clickedAnchor = element as HTMLAnchorElement;
          element.click = vi.fn();
        }

        return element;
      },
    );
  });

  it("downloads the CSV using the server-provided filename", async () => {
    vi.useFakeTimers();

    try {
      getMock.mockResolvedValue({
        status: 200,
        data: new Blob(["a,b\r\n1,2\r\n"], { type: "text/csv" }),
        headers: {
          "content-disposition":
            'attachment; filename="sentinelpay-statement_2026-11-01_2026-11-05.csv"',
        },
      });

      const fileName = await downloadStatement({
        dateFrom: "2026-11-01",
        dateTo: "2026-11-05",
      });

      expect(getMock).toHaveBeenCalledWith("/transactions/statement", {
        params: { dateFrom: "2026-11-01", dateTo: "2026-11-05" },
        responseType: "blob",
        headers: { Accept: "text/csv" },
        validateStatus: expect.any(Function),
      });
      expect(fileName).toBe(
        "sentinelpay-statement_2026-11-01_2026-11-05.csv",
      );
      expect(clickedAnchor?.download).toBe(
        "sentinelpay-statement_2026-11-01_2026-11-05.csv",
      );
      expect(clickedAnchor?.click).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(60_000);

      expect(revokeObjectURL).toHaveBeenCalledWith(
        "blob:sentinelpay-statement",
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("surfaces the API message from a blob error response", async () => {
    getMock.mockResolvedValue({
      status: 400,
      data: new Blob([
        JSON.stringify({ message: "dateFrom must not be after dateTo" }),
      ]),
      headers: {},
    });

    await expect(
      downloadStatement({ dateFrom: "2026-11-05", dateTo: "2026-11-01" }),
    ).rejects.toThrow("dateFrom must not be after dateTo");
  });
});
