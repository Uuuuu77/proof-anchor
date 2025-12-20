import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ProofSection } from "./ProofSection";
import { BuiltCard, ShippedCard, CheckItem, EnduredItem } from "./ProofCard";
import type { ProofData } from "@/data/proofData";

interface ProofTabsProps {
  data: ProofData;
}

export const ProofTabs = ({ data }: ProofTabsProps) => {
  return (
    <Tabs defaultValue="built" className="w-full">
      <TabsList className="w-full justify-start bg-transparent border-b border-divider rounded-none h-auto p-0 gap-0">
        <TabsTrigger
          value="built"
          className="rounded-none border-b-2 border-transparent data-[state=active]:border-accent data-[state=active]:bg-transparent data-[state=active]:shadow-none px-6 py-3 text-text-muted data-[state=active]:text-title"
        >
          Built
        </TabsTrigger>
        <TabsTrigger
          value="learned"
          className="rounded-none border-b-2 border-transparent data-[state=active]:border-accent data-[state=active]:bg-transparent data-[state=active]:shadow-none px-6 py-3 text-text-muted data-[state=active]:text-title"
        >
          Learned
        </TabsTrigger>
        <TabsTrigger
          value="shipped"
          className="rounded-none border-b-2 border-transparent data-[state=active]:border-accent data-[state=active]:bg-transparent data-[state=active]:shadow-none px-6 py-3 text-text-muted data-[state=active]:text-title"
        >
          Shipped
        </TabsTrigger>
        <TabsTrigger
          value="endured"
          className="rounded-none border-b-2 border-transparent data-[state=active]:border-accent data-[state=active]:bg-transparent data-[state=active]:shadow-none px-6 py-3 text-text-muted data-[state=active]:text-title"
        >
          Endured
        </TabsTrigger>
      </TabsList>

      <div className="pt-10">
        <TabsContent value="built" className="mt-0">
          <ProofSection title="Built" subtitle="Things I have created from zero.">
            <div className="space-y-4">
              {data.built.map((item) => (
                <BuiltCard key={item.id} item={item} />
              ))}
            </div>
          </ProofSection>
        </TabsContent>

        <TabsContent value="learned" className="mt-0">
          <ProofSection title="Learned" subtitle="Hard things I now understand.">
            <div className="divide-y divide-divider">
              {data.learned.map((item, index) => (
                <CheckItem key={index} text={item} />
              ))}
            </div>
          </ProofSection>
        </TabsContent>

        <TabsContent value="shipped" className="mt-0">
          <ProofSection title="Shipped" subtitle="Things that touched reality.">
            <div className="space-y-3">
              {data.shipped.map((item) => (
                <ShippedCard key={item.id} item={item} />
              ))}
            </div>
          </ProofSection>
        </TabsContent>

        <TabsContent value="endured" className="mt-0">
          <ProofSection title="Endured" subtitle="Evidence of resilience.">
            <div className="bg-secondary/50 rounded-lg p-6 border border-border">
              <p className="text-text-muted text-xs uppercase tracking-wider mb-4">
                Private by default
              </p>
              <div className="divide-y divide-divider">
                {data.endured.map((item, index) => (
                  <EnduredItem key={index} text={item} />
                ))}
              </div>
            </div>
          </ProofSection>
        </TabsContent>
      </div>
    </Tabs>
  );
};
