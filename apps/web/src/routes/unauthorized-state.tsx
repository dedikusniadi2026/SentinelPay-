import { Link } from "react-router";
import { ShieldAlert } from "lucide-react";

import "../features/shared/pages.css";

export function UnauthorizedState({
  title = "Access denied",
  description = "Your role does not include permission for this workspace. The server enforces the same rule, so no data is loaded.",
}: {
  title?: string;
  description?: string;
}) {
  return (
    <div className="pg-empty" role="alert">
      <ShieldAlert size={24} strokeWidth={1.6} />
      <strong>{title}</strong>
      <span>{description}</span>
      <div className="pg-header-actions">
        <Link to="/" className="sp-button">
          Back to dashboard
        </Link>
        <Link to="/admin" className="sp-button">
          Admin overview
        </Link>
      </div>
    </div>
  );
}
