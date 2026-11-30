import { useState } from "react";
import {
  AlertCircle,
  MonitorSmartphone,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";

import { useConfirm } from "../../components/ui/confirm-dialog";
import { describeDevice } from "../../lib/device";
import { getApiErrorMessage } from "../../lib/errors";
import { useDevices, useSecurityMutations } from "./security-api";

const deviceFormatter = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
});

export function DevicesPanel() {
  const { devices, isLoading, isError, refetch } = useDevices();
  const mutations = useSecurityMutations();
  const confirm = useConfirm();
  const [feedback, setFeedback] = useState<
    { tone: "success" | "error"; message: string } | null
  >(null);

  async function handleRevoke(deviceId: string, current: boolean) {
    setFeedback(null);

    const approved = await confirm({
      title: current ? "Revoke this device?" : "Revoke device access?",
      description: current
        ? "Revoking the device you are using now signs you out immediately."
        : "This device will need to be verified again before it can access your account.",
      confirmLabel: "Revoke access",
      tone: "danger",
    });

    if (!approved) {
      return;
    }

    mutations.revokeDevice.mutate(deviceId, {
      onSuccess: () => {
        if (current) {
          window.location.assign("/login");
          return;
        }

        setFeedback({
          tone: "success",
          message: "Device access revoked.",
        });
      },
      onError: (error) => {
        setFeedback({
          tone: "error",
          message: getApiErrorMessage(
            error,
            "Unable to revoke this device.",
          ),
        });
      },
    });
  }

  const activeDevices = devices.filter((device) => !device.revokedAt);

  return (
    <section className="pg-panel">
      <div className="pg-panel-head">
        <h2 className="pg-panel-title">Recognized devices</h2>
        <MonitorSmartphone size={17} strokeWidth={1.9} />
      </div>

      <p className="pg-helper">
        Every sign-in records a device fingerprint. New devices raise the risk
        score of money movements and can be revoked here.
      </p>

      {isLoading && (
        <div className="pg-empty pg-empty--compact">
          <RefreshCw size={18} className="sp-loading-icon" />
          <span>Loading devices…</span>
        </div>
      )}

      {!isLoading && isError && (
        <div className="pg-empty pg-empty--compact">
          <AlertCircle size={20} strokeWidth={1.8} />
          <span>Unable to load recognized devices.</span>
          <button
            type="button"
            className="sp-button"
            onClick={() => void refetch()}
          >
            Try again
          </button>
        </div>
      )}

      {!isLoading && !isError && activeDevices.length === 0 && (
        <div className="pg-empty pg-empty--compact">
          <MonitorSmartphone size={20} strokeWidth={1.8} />
          <span>No active devices are recorded.</span>
        </div>
      )}

      {!isLoading && !isError && activeDevices.length > 0 && (
        <ul className="pg-session-list">
          {activeDevices.map((device) => (
            <li key={device.id} className="pg-session-row">
              <span className="pg-session-main">
                <span className="pg-session-title">
                  <MonitorSmartphone size={15} strokeWidth={1.9} />
                  {device.label ?? describeDevice(device.userAgent)}
                  {device.current && (
                    <span className="pg-badge pg-badge--positive">
                      This device
                    </span>
                  )}
                </span>
                <span className="pg-session-meta">
                  {describeDevice(device.userAgent)} · IP{" "}
                  {device.ipAddress ?? "unknown"}
                </span>
                <span className="pg-session-meta">
                  Last active {deviceFormatter.format(new Date(device.lastSeenAt))}
                </span>
              </span>

              <button
                type="button"
                className="pg-session-revoke"
                onClick={() => handleRevoke(device.id, device.current)}
                disabled={mutations.revokeDevice.isPending}
                aria-label={`Revoke ${device.label ?? "device"}`}
              >
                <Trash2 size={14} strokeWidth={2} />
                Revoke
              </button>
            </li>
          ))}
        </ul>
      )}

      {feedback && (
        <div
          className={`pg-feedback pg-feedback--${feedback.tone}`}
          role={feedback.tone === "error" ? "alert" : "status"}
        >
          {feedback.message}
        </div>
      )}

      <p className="pg-note">
        <ShieldCheck size={13} strokeWidth={1.9} aria-hidden="true" /> Blocked
        or revoked devices cannot reuse an existing session; the server also
        revokes every session bound to that device.
      </p>
    </section>
  );
}
