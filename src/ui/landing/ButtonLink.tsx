"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { buttonClass, cx } from "../primitives";

/** A link that navigates but looks like a Button. Never carries arrows. */
export function ButtonLink({
  href,
  variant = "primary",
  size = "lg",
  className,
  children,
}: {
  href: string;
  variant?: Parameters<typeof buttonClass>[0];
  size?: Parameters<typeof buttonClass>[1];
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link href={href} className={cx(buttonClass(variant, size), className)}>
      {children}
    </Link>
  );
}
