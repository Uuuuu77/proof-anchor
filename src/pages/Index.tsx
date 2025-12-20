import { useState, useEffect } from "react";
import { ProofLanding } from "@/components/ProofLanding";
import { ProofTabs } from "@/components/ProofTabs";
import { getProofData, ProofData } from "@/data/proofData";

const Index = () => {
  const [data, setData] = useState<ProofData | null>(null);
  const [view, setView] = useState<"landing" | "details">("landing");

  useEffect(() => {
    setData(getProofData());
  }, []);

  if (!data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <p className="text-text-muted">Loading...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-divider">
        <div className="container max-w-3xl mx-auto px-6 py-4 flex items-center justify-between">
          <button
            onClick={() => setView("landing")}
            className="text-xl font-medium text-title tracking-tight hover:text-accent transition-colors"
          >
            buddy
          </button>
          <nav className="flex items-center gap-1">
            <button
              onClick={() => setView("landing")}
              className={`px-3 py-1.5 text-sm rounded-md transition-colors ${
                view === "landing"
                  ? "bg-secondary text-title"
                  : "text-text-muted hover:text-body"
              }`}
            >
              Overview
            </button>
            <button
              onClick={() => setView("details")}
              className={`px-3 py-1.5 text-sm rounded-md transition-colors ${
                view === "details"
                  ? "bg-secondary text-title"
                  : "text-text-muted hover:text-body"
              }`}
            >
              Details
            </button>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="container max-w-3xl mx-auto px-6 py-12">
        {view === "landing" ? (
          <ProofLanding data={data} />
        ) : (
          <ProofTabs data={data} />
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-divider mt-auto">
        <div className="container max-w-3xl mx-auto px-6 py-6 text-center">
          <p className="text-text-muted text-xs">
            A quiet notebook for founder confidence
          </p>
        </div>
      </footer>
    </div>
  );
};

export default Index;
