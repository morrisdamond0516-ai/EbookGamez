import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Play, Eye } from "lucide-react";

type State = { onRestart: boolean; forcedOffByEnv: boolean; loaded: boolean; running: boolean };
type Preview = {
  pendingJobs: number;
  interruptedDrafts: number;
  bulkWriteQueue: { total: number; completed: number; remaining: number; next: string };
  illustrations: { books: number; images: number; estimatedCostUsd: number };
};
const hdr = () => ({ "x-admin-token": localStorage.getItem("ebgz_admin_token") || "", "Content-Type": "application/json" });

function describe(p: Preview): string {
  return [
    `• Unfinished/pending generation jobs: ${p.pendingJobs}`,
    `• Interrupted drafts: ${p.interruptedDrafts}`,
    `• Dialogue/chapter writing queue: ${p.bulkWriteQueue.remaining} book(s) left${p.bulkWriteQueue.next ? ` (next: ${p.bulkWriteQueue.next})` : ""}`,
    `• Illustrations: ${p.illustrations.images} image(s) across ${p.illustrations.books} book(s) — about $${p.illustrations.estimatedCostUsd} of OpenAI usage`,
  ].join("\n");
}

/**
 * Auto-resume is YOUR decision. With the switch OFF (default) nothing resumes by itself when the server restarts;
 * "Resume now" runs it once, only when you click.
 */
export function AutoResumeControl() {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [msg, setMsg] = useState("");
  const { data } = useQuery<State>({
    queryKey: ["/api/admin/auto-resume"],
    queryFn: async () => (await fetch("/api/admin/auto-resume", { headers: hdr() })).json(),
    refetchInterval: 15000,
  });
  const loadPreview = async () => {
    const p: Preview = await (await fetch("/api/admin/auto-resume/preview", { headers: hdr() })).json();
    setPreview(p);
    return p;
  };
  const toggle = async (on: boolean) => {
    if (on && !window.confirm("Turn ON 'Resume on server restart'?\n\nEvery time this site restarts (deploy, publish, crash) it will automatically start paid generation (dialogue + illustrations).\n\nThis once cost about $300 before it was noticed. Keep it OFF unless you really want that.")) return;
    setBusy(true);
    await fetch("/api/admin/auto-resume", { method: "POST", headers: hdr(), body: JSON.stringify({ onRestart: on }) });
    await qc.invalidateQueries({ queryKey: ["/api/admin/auto-resume"] });
    setBusy(false);
  };
  const resumeNow = async () => {
    setBusy(true);
    const p = await loadPreview();
    const nothing = !p.pendingJobs && !p.interruptedDrafts && !p.bulkWriteQueue.remaining && !p.illustrations.images;
    if (nothing) { setMsg("Nothing to resume."); setBusy(false); return; }
    if (!window.confirm(`Resume now will start paid generation:\n\n${describe(p)}\n\nContinue?`)) { setBusy(false); return; }
    const r = await fetch("/api/admin/auto-resume/run", { method: "POST", headers: hdr() });
    setMsg(r.ok ? "Resume started. Watch the progress bars." : (await r.json()).error || "Could not start.");
    await qc.invalidateQueries({ queryKey: ["/api/admin/auto-resume"] });
    setBusy(false);
  };

  if (!data) return null;
  return (
    <div className="border-t border-white/10 bg-black/20 px-4 py-2" data-testid="auto-resume-control">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-xs font-semibold text-white/80">Auto-resume</span>
        <div className="flex items-center gap-2">
          <Switch checked={data.onRestart} disabled={busy || data.forcedOffByEnv} onCheckedChange={toggle} data-testid="switch-resume-on-restart" />
          <span className="text-xs text-white/70">Resume on server restart</span>
          <Badge className={data.onRestart ? "bg-red-500/20 text-red-300 border-red-500/40 text-xs" : "bg-emerald-500/20 text-emerald-300 border-emerald-500/40 text-xs"}>
            {data.onRestart ? "ON — restarts will spend money" : "OFF — only runs when you click"}
          </Badge>
          {data.forcedOffByEnv && <Badge className="bg-white/10 text-white/60 border-white/20 text-xs">forced off (DISABLE_STARTUP_AUTO_RESUME)</Badge>}
        </div>
        <Button size="sm" variant="outline" onClick={loadPreview} disabled={busy} className="h-7 text-xs" data-testid="button-resume-preview">
          <Eye className="h-3 w-3 mr-1" /> Preview
        </Button>
        <Button size="sm" onClick={resumeNow} disabled={busy || data.running} className="h-7 text-xs" data-testid="button-resume-now">
          <Play className="h-3 w-3 mr-1" /> {data.running ? "Resuming…" : "Resume now"}
        </Button>
        {msg && <span className="text-xs text-amber-300">{msg}</span>}
      </div>
      {preview && (
        <pre className="mt-2 text-[11px] leading-snug text-white/70 whitespace-pre-wrap" data-testid="resume-preview">
          {"What 'Resume now' would start:\n" + describe(preview)}
        </pre>
      )}
    </div>
  );
}
