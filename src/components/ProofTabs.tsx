import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ProofSection } from "./ProofSection";
import { BuiltCard, ShippedCard, CheckItem, EnduredItem } from "./ProofCard";
import { AddItemButton } from "./AddItemButton";
import type { ProofData, BuiltItem, ShippedItem } from "@/data/proofData";

interface ProofTabsProps {
  data: ProofData;
  isEditMode?: boolean;
  onAddBuilt?: (item: Omit<BuiltItem, "id">) => void;
  onUpdateBuilt?: (id: string, updates: Partial<BuiltItem>) => void;
  onDeleteBuilt?: (id: string) => void;
  onAddLearned?: (text: string) => void;
  onUpdateLearned?: (index: number, text: string) => void;
  onDeleteLearned?: (index: number) => void;
  onAddShipped?: (item: Omit<ShippedItem, "id">) => void;
  onUpdateShipped?: (id: string, updates: Partial<ShippedItem>) => void;
  onDeleteShipped?: (id: string) => void;
  onAddEndured?: (text: string) => void;
  onUpdateEndured?: (index: number, text: string) => void;
  onDeleteEndured?: (index: number) => void;
  onOpenAddDialog?: (section: "built" | "learned" | "shipped" | "endured") => void;
}

export const ProofTabs = ({
  data,
  isEditMode = false,
  onUpdateBuilt,
  onDeleteBuilt,
  onUpdateLearned,
  onDeleteLearned,
  onUpdateShipped,
  onDeleteShipped,
  onUpdateEndured,
  onDeleteEndured,
  onOpenAddDialog,
}: ProofTabsProps) => {
  return (
    <Tabs defaultValue="built" className="w-full">
      <TabsList className="w-full justify-start bg-transparent border-b border-divider rounded-none h-auto p-0 gap-0 overflow-x-auto">
        <TabsTrigger
          value="built"
          className="rounded-none border-b-2 border-transparent data-[state=active]:border-accent data-[state=active]:bg-transparent data-[state=active]:shadow-none px-3 sm:px-6 py-2.5 sm:py-3 text-sm sm:text-base text-text-muted data-[state=active]:text-title whitespace-nowrap"
        >
          Built
        </TabsTrigger>
        <TabsTrigger
          value="learned"
          className="rounded-none border-b-2 border-transparent data-[state=active]:border-accent data-[state=active]:bg-transparent data-[state=active]:shadow-none px-3 sm:px-6 py-2.5 sm:py-3 text-sm sm:text-base text-text-muted data-[state=active]:text-title whitespace-nowrap"
        >
          Learned
        </TabsTrigger>
        <TabsTrigger
          value="shipped"
          className="rounded-none border-b-2 border-transparent data-[state=active]:border-accent data-[state=active]:bg-transparent data-[state=active]:shadow-none px-3 sm:px-6 py-2.5 sm:py-3 text-sm sm:text-base text-text-muted data-[state=active]:text-title whitespace-nowrap"
        >
          Shipped
        </TabsTrigger>
        <TabsTrigger
          value="endured"
          className="rounded-none border-b-2 border-transparent data-[state=active]:border-accent data-[state=active]:bg-transparent data-[state=active]:shadow-none px-3 sm:px-6 py-2.5 sm:py-3 text-sm sm:text-base text-text-muted data-[state=active]:text-title whitespace-nowrap"
        >
          Endured
        </TabsTrigger>
      </TabsList>

      <div className="pt-6 sm:pt-10">
        <TabsContent value="built" className="mt-0">
          <ProofSection title="Built" subtitle="Things I have created from zero.">
            <div className="space-y-4">
              {data.built.map((item) => (
                <BuiltCard
                  key={item.id}
                  item={item}
                  isEditMode={isEditMode}
                  onUpdate={(updates) => onUpdateBuilt?.(item.id, updates)}
                  onDelete={() => onDeleteBuilt?.(item.id)}
                />
              ))}
              {isEditMode && (
                <AddItemButton onClick={() => onOpenAddDialog?.("built")} label="Add Built Item" />
              )}
            </div>
          </ProofSection>
        </TabsContent>

        <TabsContent value="learned" className="mt-0">
          <ProofSection title="Learned" subtitle="Hard things I now understand.">
            <div className="divide-y divide-divider">
              {data.learned.map((item, index) => (
                <CheckItem
                  key={index}
                  text={item}
                  isEditMode={isEditMode}
                  onUpdate={(text) => onUpdateLearned?.(index, text)}
                  onDelete={() => onDeleteLearned?.(index)}
                />
              ))}
            </div>
            {isEditMode && (
              <div className="mt-4">
                <AddItemButton onClick={() => onOpenAddDialog?.("learned")} label="Add Learned Item" />
              </div>
            )}
          </ProofSection>
        </TabsContent>

        <TabsContent value="shipped" className="mt-0">
          <ProofSection title="Shipped" subtitle="Things that touched reality.">
            <div className="space-y-3">
              {data.shipped.map((item) => (
                <ShippedCard
                  key={item.id}
                  item={item}
                  isEditMode={isEditMode}
                  onUpdate={(updates) => onUpdateShipped?.(item.id, updates)}
                  onDelete={() => onDeleteShipped?.(item.id)}
                />
              ))}
              {isEditMode && (
                <AddItemButton onClick={() => onOpenAddDialog?.("shipped")} label="Add Shipped Item" />
              )}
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
                  <EnduredItem
                    key={index}
                    text={item}
                    isEditMode={isEditMode}
                    onUpdate={(text) => onUpdateEndured?.(index, text)}
                    onDelete={() => onDeleteEndured?.(index)}
                  />
                ))}
              </div>
              {isEditMode && (
                <div className="mt-4">
                  <AddItemButton onClick={() => onOpenAddDialog?.("endured")} label="Add Endured Item" />
                </div>
              )}
            </div>
          </ProofSection>
        </TabsContent>
      </div>
    </Tabs>
  );
};
