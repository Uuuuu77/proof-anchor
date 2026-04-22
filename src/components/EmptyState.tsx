import { Button } from "@/components/ui/button";

interface EmptyStateProps {
  message: string;
  onAdd?: () => void;
}

export const EmptyState = ({ message, onAdd }: EmptyStateProps) => {
  return (
    <div className="text-center py-12 flex flex-col items-center gap-4 border border-dashed border-divider rounded-lg">
      <svg width="86" height="62" viewBox="0 0 86 62" fill="none" aria-hidden="true">
        <rect x="1" y="1" width="84" height="60" rx="12" stroke="currentColor" className="text-divider" />
        <circle cx="28" cy="31" r="7" className="fill-accent/20" />
        <rect x="40" y="24" width="28" height="4" rx="2" className="fill-divider" />
        <rect x="40" y="33" width="18" height="4" rx="2" className="fill-divider" />
      </svg>
      <p className="text-sm text-text-muted">{message}</p>
      {onAdd && (
        <Button variant="ghost" onClick={onAdd}>
          Add first item
        </Button>
      )}
    </div>
  );
};
