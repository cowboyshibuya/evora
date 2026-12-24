import { useLayoutEffect, useRef, type ReactNode } from "react";

/** Longer than the last block's delay and duration in `.page-arriving`. */
const ARRIVAL_MS = 1200;

/**
 * Plays the page entrance on a new page or company. Filters, sorting and
 * refreshed data never replay it, and nothing inside is remounted.
 */
export function PageArrival({
  path,
  scope,
  children,
}: {
  path: string;
  scope?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = ref.current!;
    node.classList.remove("page-arriving");
    void node.offsetWidth;
    node.classList.add("page-arriving");
    // Blocks added later should simply appear.
    const timer = setTimeout(
      () => node.classList.remove("page-arriving"),
      ARRIVAL_MS,
    );
    return () => clearTimeout(timer);
  }, [path, scope]);
  return <div ref={ref}>{children}</div>;
}
