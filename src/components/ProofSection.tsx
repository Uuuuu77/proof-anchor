import { ReactNode } from "react";

interface ProofSectionProps {
  title: string;
  subtitle: string;
  children: ReactNode;
}

export const ProofSection = ({ title, subtitle, children }: ProofSectionProps) => {
  return (
    <section className="space-y-6">
      <div className="space-y-1">
        <h2 className="text-2xl font-medium text-title tracking-tight">
          {title}
        </h2>
        <p className="text-text-muted text-sm italic">
          "{subtitle}"
        </p>
      </div>
      <div className="border-t border-divider pt-6">
        {children}
      </div>
    </section>
  );
};
