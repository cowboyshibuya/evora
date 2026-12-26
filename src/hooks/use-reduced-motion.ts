import { useSyncExternalStore } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";
const subscribe = (update: () => void) => {
  const query = window.matchMedia(QUERY);
  query.addEventListener("change", update);
  return () => query.removeEventListener("change", update);
};

/** Follows the system setting, for motion that CSS media queries cannot reach. */
export const useReducedMotion = () =>
  useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    // Server markup cannot know the setting; the browser corrects it at once.
    () => false,
  );
