import { useMemo } from "react";
import { Copy, Download } from "lucide-react";
import { toast } from "sonner";
import { briefMarkdown, cfoBrief } from "@/lib/brief";
import { download } from "@/lib/export";
import { today } from "@/lib/utils";
import { useWorkspace } from "@/lib/workspace-context";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";

/** Shows exactly what will be shared before anything leaves the app. */
export function BriefDialog({ onClose }: { onClose: () => void }) {
  const { workspace } = useWorkspace(),
    brief = useMemo(() => cfoBrief(workspace, today()), [workspace]),
    text = useMemo(() => briefMarkdown(brief), [brief]),
    name = `cfo-brief-${brief.date}`;
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="CFO brief"
      description="A dated summary for a person or an AI with no other context."
      size="wide"
    >
      <div className="dialog-body">
        <p>
          This is made on your device and sent to nobody. It contains names of
          customers and suppliers.
        </p>
        <pre className="brief-text" tabIndex={0} aria-label="Brief">
          {text}
        </pre>
      </div>
      <div className="dialog-footer">
        <Button
          variant="outline"
          onClick={() =>
            navigator.clipboard.writeText(text).then(
              () => toast.success("Brief copied."),
              () => toast.error("Unable to copy. Download it instead."),
            )
          }
        >
          <Copy size={15} />
          Copy
        </Button>
        <Button
          onClick={() => {
            download(text, `${name}.md`, "text/markdown;charset=utf-8");
            download(
              JSON.stringify(brief, null, 2),
              `${name}.json`,
              "application/json",
            );
          }}
        >
          <Download size={15} />
          Download Markdown and JSON
        </Button>
      </div>
    </Dialog>
  );
}
