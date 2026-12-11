import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CheckCircle, AlertTriangle, RefreshCw } from "lucide-react";

type Listed<T> = { total: number; items: T[] };
type LiveCompare =
  | { applicable: false; reason: string }
  | { applicable: true; error: string }
  | {
      applicable: true;
      checkedAt: string;
      liveUrl: string;
      inSync: boolean;
      counts: {
        drafts: { cursor: number; live: number };
        published: { cursor: number; live: number };
        storefront: { cursor: number; live: number };
        cursorByStatus: Record<string, number>;
        liveByStatus: Record<string, number>;
      };
      onlyInCursorDrafts: Listed<{ id: number; title: string; status: string }>;
      onlyOnLiveDrafts: Listed<{ id: number; title: string; status: string }>;
      statusDiffers: Listed<{ title: string; cursor: string; live: string }>;
      storefrontOnlyInCursor: Listed<string>;
      storefrontOnlyOnLive: Listed<string>;
      coverDiffers: Listed<{ title: string; cursor: string; live: string }>;
    };

const token = () => localStorage.getItem("ebgz_admin_token") || "";

/** Read-only "Cursor vs live" status. Never writes to live. Shows exactly where the two databases disagree. */
export function LiveSyncStatus() {
  const [open, setOpen] = useState(false);
  const { data, isFetching, refetch } = useQuery<LiveCompare>({
    queryKey: ["/api/admin/live-compare"],
    queryFn: async () => {
      const r = await fetch("/api/admin/live-compare", { headers: { "x-admin-token": token() } });
      return r.json();
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  const recheck = async () => {
    await fetch("/api/admin/live-compare?refresh=1", { headers: { "x-admin-token": token() } });
    refetch();
  };

  if (!data || ("applicable" in data && data.applicable === false)) return null; // not applicable on the live site itself
  if ("error" in data) {
    return (
      <div className="px-4 py-2 border-t border-white/10 text-xs text-amber-300 flex items-center gap-2" data-testid="live-sync-status">
        <AlertTriangle className="h-4 w-4" /> Cursor vs live check unavailable: {data.error}
        <Button size="sm" variant="ghost" onClick={recheck} className="h-6 px-2 text-xs">Retry</Button>
      </div>
    );
  }
  const c = data.counts;
  const diffs: { label: string; list: string[]; total: number }[] = [
    { label: "Drafts only in Cursor", total: data.onlyInCursorDrafts.total, list: data.onlyInCursorDrafts.items.map((d) => `#${d.id} [${d.status}] ${d.title}`) },
    { label: "Drafts only on live", total: data.onlyOnLiveDrafts.total, list: data.onlyOnLiveDrafts.items.map((d) => `#${d.id} [${d.status}] ${d.title}`) },
    { label: "Same title, different status", total: data.statusDiffers.total, list: data.statusDiffers.items.map((d) => `${d.title}: Cursor ${d.cursor} / live ${d.live}`) },
    { label: "Store books only in Cursor", total: data.storefrontOnlyInCursor.total, list: data.storefrontOnlyInCursor.items },
    { label: "Store books only on live", total: data.storefrontOnlyOnLive.total, list: data.storefrontOnlyOnLive.items },
    { label: "Store cover differs", total: data.coverDiffers.total, list: data.coverDiffers.items.map((d) => `${d.title}: Cursor ${d.cursor} / live ${d.live}`) },
  ].filter((d) => d.total > 0);

  return (
    <div className="border-t border-white/10 bg-black/20" data-testid="live-sync-status">
      <div className="flex flex-wrap items-center gap-2 px-4 py-2">
        {data.inSync ? (
          <Badge className="bg-emerald-500/20 text-emerald-300 border-emerald-500/40 text-xs"><CheckCircle className="h-3 w-3 mr-1" />Cursor and live match</Badge>
        ) : (
          <Badge className="bg-amber-500/20 text-amber-300 border-amber-500/40 text-xs"><AlertTriangle className="h-3 w-3 mr-1" />Cursor and live differ</Badge>
        )}
        <span className="text-xs text-white/70">
          Drafts {c.drafts.cursor} / {c.drafts.live} live · Published {c.published.cursor} / {c.published.live} · Store {c.storefront.cursor} / {c.storefront.live}
        </span>
        <span className="text-[10px] text-white/40">checked {new Date(data.checkedAt).toLocaleTimeString()} (read-only)</span>
        <Button size="sm" variant="ghost" onClick={recheck} disabled={isFetching} className="h-6 px-2 text-xs">
          <RefreshCw className={`h-3 w-3 mr-1 ${isFetching ? "animate-spin" : ""}`} /> Re-check
        </Button>
        {!data.inSync && (
          <Button size="sm" variant="ghost" onClick={() => setOpen(!open)} className="h-6 px-2 text-xs">{open ? "Hide" : "Show"} differences</Button>
        )}
      </div>
      {open && !data.inSync && (
        <div className="px-4 pb-3 space-y-2 text-xs text-white/80">
          {diffs.length === 0 && <p>Only the draft totals differ.</p>}
          {diffs.map((d) => (
            <div key={d.label}>
              <p className="font-semibold text-amber-300">{d.label} ({d.total})</p>
              <ul className="list-disc ml-5 text-white/60">
                {d.list.map((x, i) => <li key={i}>{x}</li>)}
                {d.total > d.list.length && <li>…and {d.total - d.list.length} more</li>}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
