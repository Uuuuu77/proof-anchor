import { memo, useState } from "react";
import { ExternalLink, X } from "lucide-react";
import { EditableText } from "./EditableText";
import type { BuiltItem, ShippedItem } from "@/data/proofData";

interface DeleteButtonProps {
  onClick: () => void;
}

const DeleteButton = ({ onClick }: DeleteButtonProps) => (
  <button
    onClick={onClick}
    className="text-text-muted hover:text-destructive transition-colors p-1 rounded hover:bg-destructive/10"
    aria-label="Delete item"
  >
    <X className="w-4 h-4" />
  </button>
);

const useSavedFlash = () => {
  const [savedFlash, setSavedFlash] = useState(false);
  const triggerFlash = () => {
    setSavedFlash(true);
    window.setTimeout(() => setSavedFlash(false), 600);
  };
  return { savedFlash, triggerFlash };
};

interface BuiltCardProps {
  item: BuiltItem;
  isEditMode?: boolean;
  onUpdate?: (updates: Partial<BuiltItem>) => void;
  onDelete?: () => void;
}

const BuiltCardComponent = ({ item, isEditMode = false, onUpdate, onDelete }: BuiltCardProps) => {
  const { savedFlash, triggerFlash } = useSavedFlash();

  return (
    <div className={`bg-card border border-border rounded-lg p-4 sm:p-6 space-y-2 sm:space-y-3 transition-all duration-200 ${isEditMode ? "ring-1 ring-border" : "hover:-translate-y-px hover:shadow-md"} ${savedFlash ? "bg-green-50" : ""}`}>
      <div className="flex items-start justify-between gap-2 sm:gap-4">
        <h3 className="text-base sm:text-lg font-medium text-title leading-snug flex-1">
          <EditableText
            value={item.title}
            onSave={(title) => onUpdate?.({ title })}
            isEditMode={isEditMode}
            placeholder="Title"
            onSaved={triggerFlash}
          />
        </h3>
        <div className="flex items-center gap-2 shrink-0">
          {item.link && !isEditMode && (
            <a
              href={item.link}
              className="text-text-muted hover:text-accent transition-colors"
              aria-label="View artifact"
            >
              <ExternalLink className="w-4 h-4" />
            </a>
          )}
          {isEditMode && onDelete && <DeleteButton onClick={onDelete} />}
        </div>
      </div>
      <p className="text-body text-sm leading-relaxed">
        <EditableText
          value={item.description}
          onSave={(description) => onUpdate?.({ description })}
          isEditMode={isEditMode}
          placeholder="Description"
          multiline
          onSaved={triggerFlash}
        />
      </p>
      {isEditMode && (
        <p className="text-body text-sm">
          <span className="text-text-muted">Link: </span>
          <EditableText
            value={item.link || ""}
            onSave={(link) => onUpdate?.({ link: link || undefined })}
            isEditMode={isEditMode}
            placeholder="https://..."
            onSaved={triggerFlash}
          />
        </p>
      )}
      <p className="text-text-muted text-xs">
        <EditableText
          value={item.date}
          onSave={(date) => onUpdate?.({ date })}
          isEditMode={isEditMode}
          placeholder="2025-12"
          onSaved={triggerFlash}
        />
      </p>
    </div>
  );
};

interface ShippedCardProps {
  item: ShippedItem;
  isEditMode?: boolean;
  onUpdate?: (updates: Partial<ShippedItem>) => void;
  onDelete?: () => void;
}

const ShippedCardComponent = ({ item, isEditMode = false, onUpdate, onDelete }: ShippedCardProps) => {
  const { savedFlash, triggerFlash } = useSavedFlash();

  return (
    <div className={`bg-card border border-border rounded-lg p-3 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4 transition-all duration-200 ${isEditMode ? "ring-1 ring-border" : "hover:-translate-y-px hover:shadow-md"} ${savedFlash ? "bg-green-50" : ""}`}>
      <span className="text-body text-sm sm:text-base flex-1">
        <EditableText
          value={item.title}
          onSave={(title) => onUpdate?.({ title })}
          isEditMode={isEditMode}
          placeholder="What shipped?"
          onSaved={triggerFlash}
        />
      </span>
      <div className="flex items-center gap-2 sm:gap-3 shrink-0 self-end sm:self-auto">
        <span className="text-text-muted text-xs sm:text-sm">
          <EditableText
            value={item.date}
            onSave={(date) => onUpdate?.({ date })}
            isEditMode={isEditMode}
            placeholder="2025-12"
            onSaved={triggerFlash}
          />
        </span>
        {isEditMode && onDelete && <DeleteButton onClick={onDelete} />}
      </div>
    </div>
  );
};

interface CheckItemProps {
  text: string;
  isEditMode?: boolean;
  onUpdate?: (text: string) => void;
  onDelete?: () => void;
}

const CheckItemComponent = ({ text, isEditMode = false, onUpdate, onDelete }: CheckItemProps) => {
  return (
    <div className={`flex items-center gap-3 py-2 ${isEditMode ? "bg-secondary/30 rounded px-2 -mx-2" : ""}`}>
      <span className="text-check text-lg">✓</span>
      <span className="text-body flex-1">
        <EditableText
          value={text}
          onSave={(newText) => onUpdate?.(newText)}
          isEditMode={isEditMode}
          placeholder="What did you learn?"
        />
      </span>
      {isEditMode && onDelete && <DeleteButton onClick={onDelete} />}
    </div>
  );
};

interface EnduredItemProps {
  text: string;
  isEditMode?: boolean;
  onUpdate?: (text: string) => void;
  onDelete?: () => void;
}

const EnduredItemComponent = ({ text, isEditMode = false, onUpdate, onDelete }: EnduredItemProps) => {
  return (
    <div className={`flex items-start gap-3 py-2 ${isEditMode ? "bg-secondary/30 rounded px-2 -mx-2" : ""}`}>
      <span className="text-text-muted mt-0.5">•</span>
      <span className="text-body flex-1">
        <EditableText
          value={text}
          onSave={(newText) => onUpdate?.(newText)}
          isEditMode={isEditMode}
          placeholder="What did you endure?"
        />
      </span>
      {isEditMode && onDelete && <DeleteButton onClick={onDelete} />}
    </div>
  );
};

export const BuiltCard = memo(BuiltCardComponent);
export const ShippedCard = memo(ShippedCardComponent);
export const CheckItem = memo(CheckItemComponent);
export const EnduredItem = memo(EnduredItemComponent);
