import { Outlet } from "react-router";
import { Fingerprint, ShieldCheck } from "lucide-react";

import { useAuth } from "../auth/auth-context";
import { roleLabels } from "../../lib/permissions";
import "../shared/pages.css";
import "./admin.css";

export function AdminLayout() {
  const { user } = useAuth();
  const environment = import.meta.env.PROD ? "Live" : "Sandbox";

  return (
    <>
      <section className="ap-workspace" aria-label="Administration workspace">
        <div className="ap-workspace-id">
          <span className="ap-workspace-mark">
            <ShieldCheck size={14} strokeWidth={1.9} />
          </span>

          <strong className="ap-workspace-title">
            Administration workspace
          </strong>

          <span className="ap-workspace-role">
            <Fingerprint size={11} strokeWidth={1.9} />
            {user ? roleLabels[user.role] : "Administrator"}
          </span>
        </div>

        <span
          className="ap-workspace-status"
          title="Environment derived from the build"
        >
          <span className="ap-workspace-status-dot" />
          {environment} · System operational
        </span>
      </section>

      <Outlet />
    </>
  );
}
