import { useState } from "react";
import { AlertCircle, Download, RefreshCw } from "lucide-react";

import type { ReportKind, ReportRangeParams } from "./admin-reports-api";
import { downloadAdminReport } from "./admin-reports-api";

export function ReportPanelState({
  isLoading,
  isError,
  label,
  onRetry,
}: {
  isLoading: boolean;
  isError: boolean;
  label: string;
  onRetry: () => void;
}) {
  if (isLoading) {
    return (
      <div className="pg-empty pg-empty--compact">
        <RefreshCw size={18} className="sp-loading-icon" />
        <span>Loading {label}…</span>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="pg-empty pg-empty--compact">
        <AlertCircle size={18} strokeWidth={1.8} />
        <span>Unable to load {label}.</span>
        <button type="button" className="sp-button" onClick={onRetry}>
          Try again
        </button>
      </div>
    );
  }

  return null;
}

export function ReportExportButton({
  kind,
  range,
}: {
  kind: ReportKind;
  range: ReportRangeParams;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function handleExport() {
    setBusy(true);
    setError(false);

    try {
      const { blob, fileName } = await downloadAdminReport(kind, range);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="sp-button"
        onClick={() => void handleExport()}
        disabled={busy}
      >
        <Download size={14} strokeWidth={2} />
        {busy ? "Exporting…" : "Export CSV"}
      </button>
      {error && <span className="pg-note">Export failed.</span>}
    </>
  );
}
