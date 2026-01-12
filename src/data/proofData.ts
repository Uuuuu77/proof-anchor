import { z } from "zod";

export interface BuiltItem {
  id: string;
  title: string;
  description: string;
  link?: string;
  date: string;
}

export interface ShippedItem {
  id: string;
  title: string;
  date: string;
}

export interface ProofData {
  built: BuiltItem[];
  learned: string[];
  shipped: ShippedItem[];
  endured: string[];
  lastUpdated: string;
}

// Zod schema for runtime validation of localStorage data
const BuiltItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  link: z.string().optional(),
  date: z.string(),
});

const ShippedItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  date: z.string(),
});

const ProofDataSchema = z.object({
  built: z.array(BuiltItemSchema),
  learned: z.array(z.string()),
  shipped: z.array(ShippedItemSchema),
  endured: z.array(z.string()),
  lastUpdated: z.string(),
});

export const defaultProofData: ProofData = {
  built: [
    {
      id: "1",
      title: "CoinByte Whitepaper v1.2",
      description: "Layer-1 protocol with HFBA consensus, stablecoin mechanics, and zk-privacy layer",
      link: "#",
      date: "2025-12"
    },
    {
      id: "2",
      title: "Protocol Architecture Document",
      description: "Complete technical specification for node communication and transaction flow",
      date: "2025-11"
    }
  ],
  learned: [
    "Federated Byzantine Agreement",
    "zk-SNARK transaction flows",
    "Stablecoin reserve mechanics",
    "API-first protocol design",
    "Consensus algorithm tradeoffs"
  ],
  shipped: [
    {
      id: "1",
      title: "CLI prototype scaffolded",
      date: "2025-11"
    },
    {
      id: "2",
      title: "Protocol architecture defined",
      date: "2025-10"
    },
    {
      id: "3",
      title: "Whitepaper publicly shared",
      date: "2025-12"
    }
  ],
  endured: [
    "Built solo without funding",
    "Continued execution under uncertainty",
    "Self-taught advanced cryptography",
    "Maintained focus through setbacks"
  ],
  lastUpdated: "December 2025"
};

export const getProofData = (): ProofData => {
  try {
    const stored = localStorage.getItem('buddy-proof-data');
    if (stored) {
      const parsed = JSON.parse(stored);
      // Validate with Zod schema - returns default data if validation fails
      const validated = ProofDataSchema.safeParse(parsed);
      if (validated.success) {
        return validated.data as ProofData;
      }
      // Invalid data structure, reset to defaults
      console.warn("Invalid proof data in localStorage, resetting to defaults");
      localStorage.setItem('buddy-proof-data', JSON.stringify(defaultProofData));
      return defaultProofData;
    }
    localStorage.setItem('buddy-proof-data', JSON.stringify(defaultProofData));
    return defaultProofData;
  } catch {
    // localStorage not available or JSON parse error
    return defaultProofData;
  }
};
