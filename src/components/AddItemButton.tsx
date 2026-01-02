import { Plus } from "lucide-react";

interface AddItemButtonProps {
  onClick: () => void;
  label?: string;
}

export const AddItemButton = ({ onClick, label = "Add" }: AddItemButtonProps) => {
  return (
    <button
      onClick={onClick}
      className="w-full py-3 border-2 border-dashed border-border hover:border-accent rounded-lg text-text-muted hover:text-accent transition-colors flex items-center justify-center gap-2"
    >
      <Plus className="w-4 h-4" />
      <span className="text-sm">{label}</span>
    </button>
  );
};
