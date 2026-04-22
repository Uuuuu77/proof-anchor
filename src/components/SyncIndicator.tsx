interface SyncIndicatorProps {
  status: "loading" | "synced" | "syncing" | "error";
  onRetry?: () => void;
}

export const SyncIndicator = ({ status, onRetry }: SyncIndicatorProps) => {
  const classes = {
    loading: "bg-muted-foreground/40 animate-pulse",
    synced: "bg-green-500",
    syncing: "bg-amber-500 animate-pulse",
    error: "bg-red-500",
  };

  const label = {
    loading: "Loading",
    synced: "All saved",
    syncing: "Saving",
    error: "Save failed",
  };

  return (
    <button
      type="button"
      className="inline-flex items-center gap-2"
      onClick={() => status === "error" && onRetry?.()}
      title={status === "error" ? "Save failed. Click to retry." : label[status]}
    >
      <span className={`w-2 h-2 rounded-full ${classes[status]}`} />
    </button>
  );
};
