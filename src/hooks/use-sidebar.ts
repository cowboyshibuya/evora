import { useCallback, useEffect, useRef, useState } from "react";

const STORAGE_KEY = "evora:sidebar-collapsed";

/**
 * The desktop sidebar folds away and remembers it. On a narrow screen the same
 * sidebar opens over the page, and focus follows it in and out.
 */
export function useSidebar() {
  const [collapsed, setCollapsed] = useState(
      () => localStorage.getItem(STORAGE_KEY) === "true",
    ),
    [mobileNav, setMobileNav] = useState(false),
    wasOpen = useRef(false);
  const toggleSidebar = useCallback(() => setCollapsed((v) => !v), []);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, String(collapsed));
  }, [collapsed]);
  useEffect(() => {
    if (mobileNav || wasOpen.current)
      document
        .querySelector<HTMLElement>(
          mobileNav ? ".mobile-close" : ".mobile-menu",
        )
        ?.focus();
    wasOpen.current = mobileNav;
    if (!mobileNav) return;
    const wide = window.matchMedia("(min-width: 761px)");
    const close = () => setMobileNav(false);
    const escape = (event: KeyboardEvent) => {
      // An open menu inside the sidebar takes Escape first.
      if (event.key === "Escape" && !event.defaultPrevented) close();
    };
    wide.addEventListener("change", close);
    window.addEventListener("keydown", escape);
    return () => {
      wide.removeEventListener("change", close);
      window.removeEventListener("keydown", escape);
    };
  }, [mobileNav]);
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() !== "b" ||
        !(event.metaKey || event.ctrlKey) ||
        event.shiftKey ||
        event.altKey ||
        event.repeat ||
        event.isComposing ||
        event.defaultPrevented
      )
        return;
      const target = event.target instanceof Element ? event.target : null;
      if (
        target?.closest("input, textarea, select, [contenteditable]") ||
        document.querySelector('[role="dialog"], [role="menu"]')
      )
        return;
      event.preventDefault();
      toggleSidebar();
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [toggleSidebar]);
  return { collapsed, toggleSidebar, mobileNav, setMobileNav };
}
