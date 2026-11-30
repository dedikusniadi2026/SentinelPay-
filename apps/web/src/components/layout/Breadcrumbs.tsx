import { ChevronRight } from "lucide-react";
import { Link, useLocation } from "react-router";

import { useI18n } from "../../lib/i18n";
import { BRAND_NAME } from "../brand/brand-mark";
import { resolveBreadcrumbs } from "./navigation";

export function Breadcrumbs({
  showCurrent = true,
}: {
  showCurrent?: boolean;
}) {
  const { pathname } = useLocation();
  const { t } = useI18n();
  const crumbs = resolveBreadcrumbs(pathname);
  const visible =
    showCurrent || crumbs.length <= 1 ? crumbs : crumbs.slice(0, -1);

  return (
    <nav className="sp-breadcrumbs" aria-label="Breadcrumb">
      <Link to="/" className="sp-breadcrumb-link">
        {BRAND_NAME}
      </Link>

      {visible.map((crumb, index) => (
        <span key={`${crumb}-${index}`} className="sp-breadcrumb-segment">
          <ChevronRight size={12} strokeWidth={2.2} aria-hidden="true" />
          <span
            className={
              index === visible.length - 1 && showCurrent
                ? "sp-breadcrumb-current"
                : "sp-breadcrumb-link"
            }
            aria-current={
              index === visible.length - 1 && showCurrent ? "page" : undefined
            }
          >
            {t(crumb)}
          </span>
        </span>
      ))}
    </nav>
  );
}
