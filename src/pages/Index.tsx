import { lazy, Suspense, useEffect, useState } from "react";
import { Pencil, X, Download, Bot, LogOut, MoreHorizontal } from "lucide-react";
import { ProofLanding } from "@/components/ProofLanding";
import { ProofTabs } from "@/components/ProofTabs";
import { AddItemDialog } from "@/components/AddItemDialog";
import { ExportDialog } from "@/components/ExportDialog";
import { useCloudProofData } from "@/hooks/useCloudProofData";
import { useAuth } from "@/hooks/useAuth";
import { SyncIndicator } from "@/components/SyncIndicator";
import { UserAvatar } from "@/components/UserAvatar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { supabase } from "@/integrations/supabase/client";

const AssistantPanel = lazy(() => import("@/components/AssistantPanel").then((mod) => ({ default: mod.AssistantPanel })));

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
    syncStatus,
    retrySync,
  } = useCloudProofData();

  const { signOut, user } = useAuth();
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [view, setView] = useState<"landing" | "details">("landing");
  const [isEditMode, setIsEditMode] = useState(false);
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [addDialogSection, setAddDialogSection] = useState<SectionType>("built");

  useEffect(() => {
    const loadProfile = async () => {
      if (!user) return;
      const { data: profile } = await supabase
        .from("profiles")
        .select("display_name")
        .eq("user_id", user.id)
        .maybeSingle();
      setDisplayName(profile?.display_name ?? user.user_metadata?.display_name ?? null);
    };
    void loadProfile();
  }, [user]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setAssistantOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleOpenAddDialog = (section: SectionType) => {
    setAddDialogSection(section);
    setAddDialogOpen(true);
  };

  const handleAddItem = (formData: Record<string, string>) => {
    switch (addDialogSection) {
      case "built":
        addBuiltItem({ title: formData.title, description: formData.description, link: formData.link || undefined, date: formData.date });
        break;
      case "learned":
        addLearnedItem(formData.text);
        break;
      case "shipped":
        addShippedItem({ title: formData.title, date: formData.date });
        break;
      case "endured":
        addEnduredItem(formData.text);
        break;
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-divider">
        <div className="container max-w-3xl mx-auto px-4 sm:px-6 py-3 sm:py-4 flex items-center justify-between gap-2">
          <button onClick={() => setView("landing")} className="text-lg sm:text-xl font-medium text-title tracking-tight hover:text-accent transition-colors shrink-0 flex items-center gap-2">
            buddy
            <SyncIndicator status={syncStatus} onRetry={retrySync} />
          </button>
          <div className="flex items-center gap-2 sm:gap-4">
            <nav className="flex items-center gap-0.5 sm:gap-1">
              <button onClick={() => setView("landing")} className={`px-2 sm:px-3 py-1.5 text-xs sm:text-sm rounded-md transition-colors ${view === "landing" ? "bg-secondary text-title" : "text-text-muted hover:text-body"}`}>Overview</button>
              <button onClick={() => setView("details")} className={`px-2 sm:px-3 py-1.5 text-xs sm:text-sm rounded-md transition-colors ${view === "details" ? "bg-secondary text-title" : "text-text-muted hover:text-body"}`}>Details</button>
            </nav>
            <button onClick={() => setAssistantOpen(true)} className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-md transition-colors text-xs sm:text-sm ${assistantOpen ? "bg-accent/15 text-accent" : "text-text-muted hover:text-body hover:bg-secondary"}`} aria-label="Open assistant">
              <Bot className="w-4 h-4" /><span className="hidden sm:inline">Ask</span>
            </button>

            <div className="hidden sm:flex items-center gap-2">
              <button onClick={() => setExportDialogOpen(true)} className="p-1.5 sm:p-2 rounded-md transition-colors text-text-muted hover:text-body hover:bg-secondary" aria-label="Export to PDF"><Download className="w-4 h-4" /></button>
              {view === "details" && (
                <button onClick={() => setIsEditMode(!isEditMode)} className={`p-1.5 sm:p-2 rounded-md transition-colors ${isEditMode ? "bg-accent text-accent-foreground" : "text-text-muted hover:text-body hover:bg-secondary"}`} aria-label={isEditMode ? "Exit edit mode" : "Enter edit mode"}>
                  {isEditMode ? <X className="w-4 h-4" /> : <Pencil className="w-4 h-4" />}
                </button>
              )}
            </div>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="sm:hidden p-1.5 rounded-md text-text-muted hover:bg-secondary"><MoreHorizontal className="w-4 h-4" /></button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setExportDialogOpen(true)}>Download PDF</DropdownMenuItem>
                {view === "details" && <DropdownMenuItem onClick={() => setIsEditMode((v) => !v)}>{isEditMode ? "Exit edit mode" : "Edit"}</DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>

            <UserAvatar displayName={displayName} />

            <button onClick={signOut} className="p-1.5 sm:p-2 rounded-md transition-colors text-text-muted hover:text-body hover:bg-secondary" aria-label="Sign out" title="Sign out"><LogOut className="w-4 h-4" /></button>
          </div>
        </div>
      </header>

      {isEditMode && view === "details" && <div className="bg-accent/10 border-b border-accent/20"><div className="container max-w-3xl mx-auto px-4 sm:px-6 py-2"><p className="text-xs sm:text-sm text-accent">Edit mode — Click to edit, use × to delete</p></div></div>}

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

      <footer className="border-t border-divider mt-auto"><div className="container max-w-3xl mx-auto px-4 sm:px-6 py-4 sm:py-6 text-center"><p className="text-text-muted text-xs">A quiet notebook for founder confidence</p></div></footer>

      <AddItemDialog open={addDialogOpen} onOpenChange={setAddDialogOpen} section={addDialogSection} onAdd={handleAddItem} />
      <ExportDialog open={exportDialogOpen} onOpenChange={setExportDialogOpen} data={data} displayName={displayName} />

      <Suspense fallback={null}>
        <AssistantPanel open={assistantOpen} onClose={() => setAssistantOpen(false)} proofData={data} />
      </Suspense>
    </div>
  );
};

export default Index;
