import { useState } from "react";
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

export const AddItemDialog = ({
  open,
  onOpenChange,
  section,
  onAdd,
}: AddItemDialogProps) => {
  const [formData, setFormData] = useState<Record<string, string>>({});
  const config = sectionConfig[section];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    const requiredFields = config.fields.filter((f) => !f.optional);
    const hasAllRequired = requiredFields.every((f) => formData[f.name]?.trim());
    
    if (!hasAllRequired) return;
    
    onAdd(formData);
    setFormData({});
    onOpenChange(false);
  };

  const handleOpenChange = (newOpen: boolean) => {
    if (!newOpen) {
      setFormData({});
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
          {config.fields.map((field) => (
            <div key={field.name} className="space-y-2">
              <Label htmlFor={field.name}>{field.label}</Label>
              {field.multiline ? (
                <Textarea
                  id={field.name}
                  value={formData[field.name] || ""}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, [field.name]: e.target.value }))
                  }
                  className="min-h-[80px]"
                />
              ) : (
                <Input
                  id={field.name}
                  value={formData[field.name] || ""}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, [field.name]: e.target.value }))
                  }
                />
              )}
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
