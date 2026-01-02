import { useState, useCallback } from "react";
import type { ProofData, BuiltItem, ShippedItem } from "@/data/proofData";
import { getProofData, defaultProofData } from "@/data/proofData";

const saveToStorage = (data: ProofData): void => {
  try {
    localStorage.setItem('buddy-proof-data', JSON.stringify(data));
  } catch {
    // localStorage not available
  }
};

const generateId = (): string => {
  return Date.now().toString(36) + Math.random().toString(36).substr(2);
};

export const useProofData = () => {
  const [data, setData] = useState<ProofData>(() => getProofData());

  const updateData = useCallback((updater: (prev: ProofData) => ProofData) => {
    setData((prev) => {
      const next = updater(prev);
      saveToStorage(next);
      return next;
    });
  }, []);

  // Built items
  const addBuiltItem = useCallback((item: Omit<BuiltItem, "id">) => {
    updateData((prev) => ({
      ...prev,
      built: [...prev.built, { ...item, id: generateId() }],
    }));
  }, [updateData]);

  const updateBuiltItem = useCallback((id: string, updates: Partial<BuiltItem>) => {
    updateData((prev) => ({
      ...prev,
      built: prev.built.map((item) =>
        item.id === id ? { ...item, ...updates } : item
      ),
    }));
  }, [updateData]);

  const deleteBuiltItem = useCallback((id: string) => {
    updateData((prev) => ({
      ...prev,
      built: prev.built.filter((item) => item.id !== id),
    }));
  }, [updateData]);

  // Learned items
  const addLearnedItem = useCallback((text: string) => {
    updateData((prev) => ({
      ...prev,
      learned: [...prev.learned, text],
    }));
  }, [updateData]);

  const updateLearnedItem = useCallback((index: number, text: string) => {
    updateData((prev) => ({
      ...prev,
      learned: prev.learned.map((item, i) => (i === index ? text : item)),
    }));
  }, [updateData]);

  const deleteLearnedItem = useCallback((index: number) => {
    updateData((prev) => ({
      ...prev,
      learned: prev.learned.filter((_, i) => i !== index),
    }));
  }, [updateData]);

  // Shipped items
  const addShippedItem = useCallback((item: Omit<ShippedItem, "id">) => {
    updateData((prev) => ({
      ...prev,
      shipped: [...prev.shipped, { ...item, id: generateId() }],
    }));
  }, [updateData]);

  const updateShippedItem = useCallback((id: string, updates: Partial<ShippedItem>) => {
    updateData((prev) => ({
      ...prev,
      shipped: prev.shipped.map((item) =>
        item.id === id ? { ...item, ...updates } : item
      ),
    }));
  }, [updateData]);

  const deleteShippedItem = useCallback((id: string) => {
    updateData((prev) => ({
      ...prev,
      shipped: prev.shipped.filter((item) => item.id !== id),
    }));
  }, [updateData]);

  // Endured items
  const addEnduredItem = useCallback((text: string) => {
    updateData((prev) => ({
      ...prev,
      endured: [...prev.endured, text],
    }));
  }, [updateData]);

  const updateEnduredItem = useCallback((index: number, text: string) => {
    updateData((prev) => ({
      ...prev,
      endured: prev.endured.map((item, i) => (i === index ? text : item)),
    }));
  }, [updateData]);

  const deleteEnduredItem = useCallback((index: number) => {
    updateData((prev) => ({
      ...prev,
      endured: prev.endured.filter((_, i) => i !== index),
    }));
  }, [updateData]);

  // Reset to defaults
  const resetData = useCallback(() => {
    setData(defaultProofData);
    saveToStorage(defaultProofData);
  }, []);

  return {
    data,
    // Built
    addBuiltItem,
    updateBuiltItem,
    deleteBuiltItem,
    // Learned
    addLearnedItem,
    updateLearnedItem,
    deleteLearnedItem,
    // Shipped
    addShippedItem,
    updateShippedItem,
    deleteShippedItem,
    // Endured
    addEnduredItem,
    updateEnduredItem,
    deleteEnduredItem,
    // Utils
    resetData,
  };
};
