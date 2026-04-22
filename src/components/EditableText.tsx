import { useState, useRef, useEffect } from "react";
import { Pencil } from "lucide-react";

interface EditableTextProps {
  value: string;
  onSave: (value: string) => void;
  isEditMode: boolean;
  className?: string;
  placeholder?: string;
  multiline?: boolean;
  onSaved?: () => void;
}

export const EditableText = ({
  value,
  onSave,
  isEditMode,
  className = "",
  placeholder = "Enter text...",
  multiline = false,
  onSaved,
}: EditableTextProps) => {
  const [isEditing, setIsEditing] = useState(false);
  const [localValue, setLocalValue] = useState(value);
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
  const isSavingRef = useRef(false);

  useEffect(() => {
    setLocalValue(value);
  }, [value]);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  const handleSave = () => {
    if (isSavingRef.current) return;
    isSavingRef.current = true;

    const trimmed = localValue.trim();
    if (trimmed && trimmed !== value) {
      onSave(trimmed);
      onSaved?.();
    } else {
      setLocalValue(value);
    }
    setIsEditing(false);

    window.setTimeout(() => {
      isSavingRef.current = false;
    }, 0);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !multiline) {
      e.preventDefault();
      handleSave();
    }
    if (e.key === "Escape") {
      setLocalValue(value);
      setIsEditing(false);
    }
  };

  if (!isEditMode) {
    return <span className={className}>{value}</span>;
  }

  if (isEditing) {
    const baseInputStyles =
      "w-full bg-card border border-border rounded px-2 py-1 focus:outline-none focus:ring-1 focus:ring-ring text-body";

    if (multiline) {
      return (
        <textarea
          ref={inputRef as React.RefObject<HTMLTextAreaElement>}
          value={localValue}
          onChange={(e) => setLocalValue(e.target.value)}
          onBlur={() => window.requestAnimationFrame(handleSave)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className={`${baseInputStyles} min-h-[60px] resize-y ${className}`}
          rows={3}
        />
      );
    }

    return (
      <input
        ref={inputRef as React.RefObject<HTMLInputElement>}
        type="text"
        value={localValue}
        onChange={(e) => setLocalValue(e.target.value)}
        onBlur={() => window.requestAnimationFrame(handleSave)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        className={`${baseInputStyles} ${className}`}
      />
    );
  }

  return (
    <span
      onClick={() => setIsEditing(true)}
      className={`group inline-flex items-center gap-1 cursor-pointer hover:bg-secondary/50 rounded px-1 -mx-1 transition-colors ${className}`}
      title="Click to edit"
    >
      {value || <span className="text-text-muted italic">{placeholder}</span>}
      <Pencil className="w-3 h-3 opacity-0 group-hover:opacity-40 transition-opacity" />
    </span>
  );
};
