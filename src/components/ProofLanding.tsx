import { memo } from "react";
import type { ProofData } from "@/data/proofData";

interface ProofLandingProps {
  data: ProofData;
}

const ProofLandingComponent = ({ data }: ProofLandingProps) => {
  const stats = [
    { label: "Built", count: data.built.length },
    { label: "Learned", count: data.learned.length },
    { label: "Shipped", count: data.shipped.length },
    { label: "Endured", count: data.endured.length },
  ];

  return (
    <div className="min-h-[50vh] sm:min-h-[60vh] flex flex-col items-center justify-center text-center space-y-8 sm:space-y-12 py-6 sm:py-0">
      <div className="space-y-3 sm:space-y-4">
        <h1 className="text-3xl sm:text-4xl md:text-5xl font-medium text-title tracking-tight">Proof File</h1>
        <p className="text-text-muted text-base sm:text-lg italic px-4">"Evidence compounds. Doubt fades."</p>
      </div>

      <div className="w-full max-w-md space-y-0 px-2">
        <div className="border-t border-divider" />
        {stats.map((stat, index) => (
          <div
            key={stat.label}
            className="flex items-center justify-between py-2.5 sm:py-3 border-b border-divider opacity-0 translate-y-2 animate-[fadeInUp_.35s_ease-out_forwards]"
            style={{ animationDelay: `${index * 60}ms` }}
          >
            <span className="flex items-center gap-2 text-body text-sm sm:text-base">
              <span className="text-check">✓</span>
              {stat.label}
            </span>
            <span className="text-text-muted text-xs sm:text-sm">{stat.count} {stat.count === 1 ? "item" : "items"}</span>
          </div>
        ))}
      </div>

      <p className="text-text-muted text-xs sm:text-sm">Last updated: {data.lastUpdated}</p>
    </div>
  );
};

export const ProofLanding = memo(ProofLandingComponent);
