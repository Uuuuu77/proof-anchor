import { useEffect, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

type SectionType = "built" | "learned" | "shipped" | "endured";

interface AddItemDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  section: SectionType;
  onAdd: (data: Record<string, string>) => void;
}

const sectionConfig: Record<
  SectionType,
  { title: string; fields: { name: string; label: string; multiline?: boolean; optional?: boolean }[] }
> = {
  built: {
    title: "Add Built Item",
    fields: [
      { name: "title", label: "Title" },
      { name: "description", label: "Description", multiline: true },
      { name: "link", label: "Link (optional)", optional: true },
      { name: "date", label: "Date (e.g., 2025-12)" },
    ],
  },
  learned: {
    title: "Add Learned Item",
    fields: [{ name: "text", label: "What did you learn?" }],
  },
  shipped: {
    title: "Add Shipped Item",
    fields: [
      { name: "title", label: "What shipped?" },
      { name: "date", label: "Date (e.g., 2025-12)" },
    ],
  },
  endured: {
    title: "Add Endured Item",
    fields: [{ name: "text", label: "What did you endure?" }],
  },
};

const DATE_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

export const AddItemDialog = ({
  open,
  onOpenChange,
  section,
  onAdd,
}: AddItemDialogProps) => {
  const [formData, setFormData] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const firstFieldRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
  const config = sectionConfig[section];

  useEffect(() => {
    if (open) {
      window.setTimeout(() => firstFieldRef.current?.focus(), 50);
    }
  }, [open]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const requiredFields = config.fields.filter((f) => !f.optional);
    const hasAllRequired = requiredFields.every((f) => formData[f.name]?.trim());

    if (!hasAllRequired) return;

    const nextErrors: Record<string, string> = {};
    if ("date" in formData && formData.date && !DATE_REGEX.test(formData.date.trim())) {
      nextErrors.date = "Use YYYY-MM format (example: 2026-04).";
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    onAdd(formData);
    toast.success(`Added to ${section.charAt(0).toUpperCase()}${section.slice(1)}`);
    setFormData({});
    onOpenChange(false);
  };

  const handleOpenChange = (newOpen: boolean) => {
    if (!newOpen) {
      setFormData({});
      setErrors({});
    }
    onOpenChange(newOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{config.title}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {config.fields.map((field, idx) => (
            <div key={field.name} className="space-y-2">
              <Label htmlFor={field.name}>{field.label}</Label>
              {field.multiline ? (
                <Textarea
                  ref={idx === 0 ? (firstFieldRef as React.RefObject<HTMLTextAreaElement>) : undefined}
                  id={field.name}
                  value={formData[field.name] || ""}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, [field.name]: e.target.value }))
                  }
                  className="min-h-[80px]"
                />
              ) : (
                <Input
                  ref={idx === 0 ? (firstFieldRef as React.RefObject<HTMLInputElement>) : undefined}
                  id={field.name}
                  value={formData[field.name] || ""}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, [field.name]: e.target.value }))
                  }
                />
              )}
              {errors[field.name] && <p className="text-xs text-destructive">{errors[field.name]}</p>}
            </div>
          ))}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">Add</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
