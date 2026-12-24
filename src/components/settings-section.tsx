import type { ReactNode } from "react";

/** One subject in a settings panel: what it is on the left, its controls beside it. */
export function SettingsSection({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="settings-section">
      <header>
        <h2>{title}</h2>
        <p>{description}</p>
        {action}
      </header>
      <div>{children}</div>
    </section>
  );
}
