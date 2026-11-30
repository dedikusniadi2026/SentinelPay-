import { Compass, Home, LogIn } from "lucide-react";
import { Link } from "react-router";

import { useAuth } from "../auth/auth-context";
import "../shared/pages.css";

export function NotFoundPage() {
  const { user } = useAuth();

  return (
    <main className="pg-notfound">
      <span className="pg-notfound-icon">
        <Compass size={30} strokeWidth={1.7} />
      </span>
      <p className="sp-eyebrow">ERROR 404</p>
      <h1>Page not found</h1>
      <p className="pg-notfound-text">
        The page you are looking for does not exist or may have moved.
      </p>

      <div className="pg-notfound-actions">
        <Link to={user ? "/" : "/login"} className="sp-button sp-button--primary">
          {user ? (
            <>
              <Home size={15} strokeWidth={2} />
              Back to dashboard
            </>
          ) : (
            <>
              <LogIn size={15} strokeWidth={2} />
              Go to sign in
            </>
          )}
        </Link>
        <Link to="/help" className="sp-button">
          Help &amp; support
        </Link>
      </div>
    </main>
  );
}
