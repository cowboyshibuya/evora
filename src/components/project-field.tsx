import { t, useI18n } from "@/lib/i18n/react";
import { useId } from "react";
import { projectNames } from "@/lib/upcoming";
import { useWorkspace } from "@/lib/workspace-context";
import { Field, Input } from "./ui/input";

/** Groups money under a project. A new name starts a new project. */
export function ProjectField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  useI18n();
  const { workspace } = useWorkspace(),
    list = useId();
  return (
    <Field label={t("Project (optional)")}>
      <Input
        list={list}
        maxLength={100}
        placeholder={t("e.g. Website redesign")}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <datalist id={list}>
        {projectNames(workspace).map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
    </Field>
  );
}
