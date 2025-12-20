import type { ProofData } from "@/data/proofData";

interface ProofLandingProps {
  data: ProofData;
}

export const ProofLanding = ({ data }: ProofLandingProps) => {
  const stats = [
    { label: "Built", count: data.built.length },
    { label: "Learned", count: data.learned.length },
    { label: "Shipped", count: data.shipped.length },
    { label: "Endured", count: data.endured.length },
  ];

  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center text-center space-y-12">
      <div className="space-y-4">
        <h1 className="text-4xl md:text-5xl font-medium text-title tracking-tight">
          Proof File
        </h1>
        <p className="text-text-muted text-lg italic">
          "Evidence compounds. Doubt fades."
        </p>
      </div>

      <div className="w-full max-w-md space-y-0">
        <div className="border-t border-divider" />
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="flex items-center justify-between py-3 border-b border-divider"
          >
            <span className="flex items-center gap-2 text-body">
              <span className="text-check">✓</span>
              {stat.label}
            </span>
            <span className="text-text-muted text-sm">
              {stat.count} {stat.count === 1 ? "item" : "items"}
            </span>
          </div>
        ))}
      </div>

      <p className="text-text-muted text-sm">
        Last updated: {data.lastUpdated}
      </p>
    </div>
  );
};
