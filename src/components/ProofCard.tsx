import { ExternalLink } from "lucide-react";
import type { BuiltItem, ShippedItem } from "@/data/proofData";

interface BuiltCardProps {
  item: BuiltItem;
}

export const BuiltCard = ({ item }: BuiltCardProps) => {
  return (
    <div className="bg-card border border-border rounded-lg p-6 space-y-3">
      <div className="flex items-start justify-between gap-4">
        <h3 className="text-lg font-medium text-title leading-snug">
          {item.title}
        </h3>
        {item.link && (
          <a
            href={item.link}
            className="text-text-muted hover:text-accent transition-colors shrink-0"
            aria-label="View artifact"
          >
            <ExternalLink className="w-4 h-4" />
          </a>
        )}
      </div>
      <p className="text-body text-sm leading-relaxed">
        {item.description}
      </p>
      <p className="text-text-muted text-xs">
        {item.date}
      </p>
    </div>
  );
};

interface ShippedCardProps {
  item: ShippedItem;
}

export const ShippedCard = ({ item }: ShippedCardProps) => {
  return (
    <div className="bg-card border border-border rounded-lg p-5 flex items-center justify-between gap-4">
      <span className="text-body">
        {item.title}
      </span>
      <span className="text-text-muted text-sm shrink-0">
        {item.date}
      </span>
    </div>
  );
};

interface CheckItemProps {
  text: string;
}

export const CheckItem = ({ text }: CheckItemProps) => {
  return (
    <div className="flex items-center gap-3 py-2">
      <span className="text-check text-lg">✓</span>
      <span className="text-body">{text}</span>
    </div>
  );
};

interface EnduredItemProps {
  text: string;
}

export const EnduredItem = ({ text }: EnduredItemProps) => {
  return (
    <div className="flex items-start gap-3 py-2">
      <span className="text-text-muted mt-0.5">•</span>
      <span className="text-body">{text}</span>
    </div>
  );
};
