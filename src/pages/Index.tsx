import { useState } from "react";
import { Pencil, X, Download, Bot, LogOut } from "lucide-react";
import { ProofLanding } from "@/components/ProofLanding";
import { ProofTabs } from "@/components/ProofTabs";
import { AddItemDialog } from "@/components/AddItemDialog";
import { ExportDialog } from "@/components/ExportDialog";
import { AssistantPanel } from "@/components/AssistantPanel";
import { useProofData } from "@/hooks/useProofData";
import { useAuth } from "@/hooks/useAuth";

type SectionType = "built" | "learned" | "shipped" | "endured";

const Index = () => {
  const {
    data,
    addBuiltItem,
    updateBuiltItem,
    deleteBuiltItem,
    addLearnedItem,
    updateLearnedItem,
    deleteLearnedItem,
    addShippedItem,
    updateShippedItem,
    deleteShippedItem,
    addEnduredItem,
    updateEnduredItem,
    deleteEnduredItem,
  } = useProofData();

  const { signOut } = useAuth();
  const [view, setView] = useState<"landing" | "details">("landing");
  const [isEditMode, setIsEditMode] = useState(false);
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [addDialogSection, setAddDialogSection] = useState<SectionType>("built");

  const handleOpenAddDialog = (section: SectionType) => {
    setAddDialogSection(section);
    setAddDialogOpen(true);
  };

  const handleAddItem = (formData: Record<string, string>) => {
    switch (addDialogSection) {
      case "built":
        addBuiltItem({
          title: formData.title,
          description: formData.description,
          link: formData.link || undefined,
          date: formData.date,
        });
        break;
      case "learned":
        addLearnedItem(formData.text);
        break;
      case "shipped":
        addShippedItem({
          title: formData.title,
          date: formData.date,
        });
        break;
      case "endured":
        addEnduredItem(formData.text);
        break;
    }
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-divider">
        <div className="container max-w-3xl mx-auto px-4 sm:px-6 py-3 sm:py-4 flex items-center justify-between gap-2">
          <button
            onClick={() => setView("landing")}
            className="text-lg sm:text-xl font-medium text-title tracking-tight hover:text-accent transition-colors shrink-0"
          >
            buddy
          </button>
          <div className="flex items-center gap-2 sm:gap-4">
            <nav className="flex items-center gap-0.5 sm:gap-1">
              <button
                onClick={() => setView("landing")}
                className={`px-2 sm:px-3 py-1.5 text-xs sm:text-sm rounded-md transition-colors ${
                  view === "landing"
                    ? "bg-secondary text-title"
                    : "text-text-muted hover:text-body"
                }`}
              >
                Overview
              </button>
              <button
                onClick={() => setView("details")}
                className={`px-2 sm:px-3 py-1.5 text-xs sm:text-sm rounded-md transition-colors ${
                  view === "details"
                    ? "bg-secondary text-title"
                    : "text-text-muted hover:text-body"
                }`}
              >
                Details
              </button>
            </nav>
            <button
              onClick={() => setAssistantOpen(true)}
              className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-md transition-colors text-xs sm:text-sm ${
                assistantOpen
                  ? "bg-accent/15 text-accent"
                  : "text-text-muted hover:text-body hover:bg-secondary"
              }`}
              aria-label="Open assistant"
            >
              <Bot className="w-4 h-4" />
              <span className="hidden sm:inline">Ask</span>
            </button>
            <button
              onClick={() => setExportDialogOpen(true)}
              className="p-1.5 sm:p-2 rounded-md transition-colors text-text-muted hover:text-body hover:bg-secondary"
              aria-label="Export to PDF"
            >
              <Download className="w-4 h-4" />
            </button>
            {view === "details" && (
              <button
                onClick={() => setIsEditMode(!isEditMode)}
                className={`p-1.5 sm:p-2 rounded-md transition-colors ${
                  isEditMode
                    ? "bg-accent text-accent-foreground"
                    : "text-text-muted hover:text-body hover:bg-secondary"
                }`}
                aria-label={isEditMode ? "Exit edit mode" : "Enter edit mode"}
              >
                {isEditMode ? <X className="w-4 h-4" /> : <Pencil className="w-4 h-4" />}
              </button>
            )}
            <button
              onClick={signOut}
              className="p-1.5 sm:p-2 rounded-md transition-colors text-text-muted hover:text-body hover:bg-secondary"
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Edit Mode Indicator */}
      {isEditMode && view === "details" && (
        <div className="bg-accent/10 border-b border-accent/20">
          <div className="container max-w-3xl mx-auto px-4 sm:px-6 py-2">
            <p className="text-xs sm:text-sm text-accent">
              Edit mode — Click to edit, use × to delete
            </p>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="container max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-12">
        {view === "landing" ? (
          <ProofLanding data={data} />
        ) : (
          <ProofTabs
            data={data}
            isEditMode={isEditMode}
            onUpdateBuilt={updateBuiltItem}
            onDeleteBuilt={deleteBuiltItem}
            onUpdateLearned={updateLearnedItem}
            onDeleteLearned={deleteLearnedItem}
            onUpdateShipped={updateShippedItem}
            onDeleteShipped={deleteShippedItem}
            onUpdateEndured={updateEnduredItem}
            onDeleteEndured={deleteEnduredItem}
            onOpenAddDialog={handleOpenAddDialog}
          />
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-divider mt-auto">
        <div className="container max-w-3xl mx-auto px-4 sm:px-6 py-4 sm:py-6 text-center">
          <p className="text-text-muted text-xs">
            A quiet notebook for founder confidence
          </p>
        </div>
      </footer>

      {/* Add Item Dialog */}
      <AddItemDialog
        open={addDialogOpen}
        onOpenChange={setAddDialogOpen}
        section={addDialogSection}
        onAdd={handleAddItem}
      />

      {/* Export Dialog */}
      <ExportDialog
        open={exportDialogOpen}
        onOpenChange={setExportDialogOpen}
        data={data}
      />

      {/* Assistant Panel */}
      <AssistantPanel open={assistantOpen} onClose={() => setAssistantOpen(false)} proofData={data} />
    </div>
  );
};

export default Index;
