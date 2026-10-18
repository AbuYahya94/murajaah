"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQueue } from "@/lib/review/store";
import { Icon } from "./Icon";

export function Nav() {
  const path = usePathname();
  const queue = useQueue();
  const due = queue.length;
  const current = (href: string) => (href === "/" ? path === "/" : path.startsWith(href)) ? "page" : undefined;
  return (
    <nav className="nav" aria-label="Main">
      <Link prefetch={false} href="/surah/2" aria-current={current("/surah")}>
        <Icon name="book" />
        <span className="nav-label">Read</span>
      </Link>
      <Link prefetch={false} href="/review" aria-current={current("/review")}>
        <Icon name="bookmark" />
        <span className="nav-label">
          Review<span className="label-long"> again</span>
        </span>
        {due > 0 && (
          <span className="count" aria-label={`${due} saved`}>
            {due}
          </span>
        )}
      </Link>
    </nav>
  );
}
