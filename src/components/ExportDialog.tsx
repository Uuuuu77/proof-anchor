import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { exportProofToPdf } from "@/utils/exportPdf";
import type { ProofData } from "@/data/proofData";

interface ExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  data: ProofData;
}

export const ExportDialog = ({ open, onOpenChange, data }: ExportDialogProps) => {
  const [includeEndured, setIncludeEndured] = useState(false);

  const handleExport = () => {
    exportProofToPdf(data, includeEndured);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Export to PDF</DialogTitle>
          <DialogDescription>
            Generate a shareable document of your proof file.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="flex items-center space-x-3">
            <Checkbox
              id="include-endured"
              checked={includeEndured}
              onCheckedChange={(checked) => setIncludeEndured(checked === true)}
            />
            <Label htmlFor="include-endured" className="text-sm cursor-pointer">
              Include "Endured" section
              <span className="block text-xs text-text-muted">
                This section is private by default
              </span>
            </Label>
          </div>

          <div className="bg-secondary/50 rounded-lg p-4 text-sm text-body">
            <p className="font-medium mb-2">Will include:</p>
            <ul className="space-y-1 text-text-muted">
              <li>• {data.built.length} built items</li>
              <li>• {data.learned.length} learned items</li>
              <li>• {data.shipped.length} shipped items</li>
              {includeEndured && <li>• {data.endured.length} endured items</li>}
            </ul>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleExport}>
            Download PDF
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
