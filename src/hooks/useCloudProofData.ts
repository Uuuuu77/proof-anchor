import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BuiltItem, ProofData, ShippedItem } from "@/data/proofData";
import { defaultProofData, getProofData } from "@/data/proofData";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

type SectionType = "built" | "learned" | "shipped" | "endured";
type SyncStatus = "loading" | "synced" | "syncing" | "error";

const STORAGE_KEY = "buddy-proof-data";

interface ProofItemRow {
  id: string;
  section: SectionType;
  content: Record<string, unknown>;
  position: number;
}

const stripHtml = (input: string) => input.replace(/<[^>]*>/g, "").trim();

const saveToStorage = (data: ProofData, storageKey: string = STORAGE_KEY) => {
  try {
    localStorage.setItem(storageKey, JSON.stringify(data));
  } catch {
    // ignore
  }
};

const hasStoredProofData = (storageKey: string) => {
  try {
    return localStorage.getItem(storageKey) !== null;
  } catch {
    return false;
  }
};

const getUserStorageKey = (userId: string) => `${STORAGE_KEY}:${userId}`;

const generateId = (): string => Date.now().toString(36) + Math.random().toString(36).slice(2);

const toProofData = (rows: ProofItemRow[]): ProofData => {
  const built = rows
    .filter((r) => r.section === "built")
    .sort((a, b) => a.position - b.position)
    .map((r) => ({
      id: String(r.content.id ?? r.id),
      title: String(r.content.title ?? ""),
      description: String(r.content.description ?? ""),
      link: r.content.link ? String(r.content.link) : undefined,
      date: String(r.content.date ?? ""),
    }));

  const learned = rows
    .filter((r) => r.section === "learned")
    .sort((a, b) => a.position - b.position)
    .map((r) => String(r.content.text ?? ""));

  const shipped = rows
    .filter((r) => r.section === "shipped")
    .sort((a, b) => a.position - b.position)
    .map((r) => ({
      id: String(r.content.id ?? r.id),
      title: String(r.content.title ?? ""),
      date: String(r.content.date ?? ""),
    }));

  const endured = rows
    .filter((r) => r.section === "endured")
    .sort((a, b) => a.position - b.position)
    .map((r) => String(r.content.text ?? ""));

  return {
    built,
    learned,
    shipped,
    endured,
    lastUpdated: new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" }),
  };
};

const toRows = (data: ProofData, userId: string) => {
  const rows: Array<{ user_id: string; section: SectionType; content: Record<string, string>; position: number }> = [];

  data.built.forEach((item, position) => {
    rows.push({
      user_id: userId,
      section: "built",
      position,
      content: {
        id: stripHtml(item.id),
        title: stripHtml(item.title),
        description: stripHtml(item.description),
        link: stripHtml(item.link ?? ""),
        date: stripHtml(item.date),
      },
    });
  });
  data.learned.forEach((item, position) => {
    rows.push({
      user_id: userId,
      section: "learned",
      position,
      content: { id: generateId(), text: stripHtml(item) },
    });
  });
  data.shipped.forEach((item, position) => {
    rows.push({
      user_id: userId,
      section: "shipped",
      position,
      content: { id: stripHtml(item.id), title: stripHtml(item.title), date: stripHtml(item.date) },
    });
  });
  data.endured.forEach((item, position) => {
    rows.push({
      user_id: userId,
      section: "endured",
      position,
      content: { id: generateId(), text: stripHtml(item) },
    });
  });

  return rows;
};

export const useCloudProofData = () => {
  const { user } = useAuth();
  const [data, setData] = useState<ProofData>(() => getProofData(STORAGE_KEY));
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("loading");
  const [syncError, setSyncError] = useState<string | null>(null);
  const saveTimeoutRef = useRef<number | null>(null);
  const canMigrateSharedDataRef = useRef(false);
  const didInitializeMigrationFlagRef = useRef(false);
  const storageKey = user ? getUserStorageKey(user.id) : STORAGE_KEY;

  const syncNow = useCallback(
    async (nextData: ProofData) => {
      if (!user) {
        setSyncStatus("synced");
        return;
      }

      setSyncStatus("syncing");
      setSyncError(null);
      const rows = toRows(nextData, user.id);

      const { data: existingRows, error: existingRowsError } = await supabase
        .from("proof_items")
        .select("id, user_id, section, content, position")
        .eq("user_id", user.id);
      if (existingRowsError) {
        setSyncStatus("error");
        setSyncError(existingRowsError.message);
        return;
      }

      const { error: delError } = await supabase.from("proof_items").delete().eq("user_id", user.id);
      if (delError) {
        setSyncStatus("error");
        setSyncError(delError.message);
        return;
      }

      if (rows.length > 0) {
        const { error: insertError } = await supabase.from("proof_items").insert(rows);
        if (insertError) {
          if (existingRows && existingRows.length > 0) {
            const { error: restoreError } = await supabase.from("proof_items").insert(existingRows);
            if (restoreError) {
              setSyncError(`${insertError.message}. Restore failed: ${restoreError.message}`);
            } else {
              setSyncError(`${insertError.message}. Previous cloud data was restored.`);
            }
          } else {
            setSyncError(insertError.message);
          }
          setSyncStatus("error");
          return;
        }
      }
      setSyncStatus("synced");
    },
    [user],
  );

  const scheduleSync = useCallback(
    (nextData: ProofData) => {
      if (saveTimeoutRef.current) {
        window.clearTimeout(saveTimeoutRef.current);
      }
      setSyncStatus(user ? "syncing" : "synced");
      saveTimeoutRef.current = window.setTimeout(() => {
        void syncNow(nextData);
      }, 800);
    },
    [syncNow, user],
  );

  useEffect(() => {
    const load = async () => {
      if (!user) {
        canMigrateSharedDataRef.current = hasStoredProofData(STORAGE_KEY);
        setData(getProofData(STORAGE_KEY));
        setSyncStatus("synced");
        return;
      }

      setSyncStatus("loading");
      if (!didInitializeMigrationFlagRef.current) {
        canMigrateSharedDataRef.current = hasStoredProofData(STORAGE_KEY);
        didInitializeMigrationFlagRef.current = true;
      }

      const hasUserScopedLocalData = hasStoredProofData(storageKey);
      const canUseSharedFallback =
        !hasUserScopedLocalData && canMigrateSharedDataRef.current && hasStoredProofData(STORAGE_KEY);
      const local = hasUserScopedLocalData ? getProofData(storageKey) : canUseSharedFallback ? getProofData(STORAGE_KEY) : defaultProofData;

      const { data: rows, error } = await supabase
        .from("proof_items")
        .select("id, section, content, position")
        .eq("user_id", user.id)
        .order("section", { ascending: true })
        .order("position", { ascending: true });

      if (error || !rows) {
        setData(local);
        setSyncStatus("error");
        setSyncError(error?.message ?? "Failed to load from cloud");
        return;
      }

      if (rows.length === 0) {
        setData(local);
        if (hasUserScopedLocalData || canUseSharedFallback) {
          saveToStorage(local, storageKey);
        }
        canMigrateSharedDataRef.current = false;
        await syncNow(local);
        return;
      }

      const fromCloud = toProofData(rows as unknown as ProofItemRow[]);
      setData(fromCloud);
      saveToStorage(fromCloud, storageKey);
      canMigrateSharedDataRef.current = false;
      setSyncStatus("synced");
    };

    void load();
  }, [storageKey, syncNow, user]);

  const updateData = useCallback(
    (updater: (prev: ProofData) => ProofData) => {
      setData((prev) => {
        const next = updater(prev);
        const payload = {
          ...next,
          lastUpdated: new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" }),
        };
        saveToStorage(payload, storageKey);
        scheduleSync(payload);
        return payload;
      });
    },
    [scheduleSync, storageKey],
  );

  const retrySync = useCallback(() => {
    void syncNow(data);
  }, [data, syncNow]);

  const actions = useMemo(() => ({
    addBuiltItem: (item: Omit<BuiltItem, "id">) => {
      updateData((prev) => ({ ...prev, built: [...prev.built, { ...item, id: generateId() }] }));
    },
    updateBuiltItem: (id: string, updates: Partial<BuiltItem>) => {
      updateData((prev) => ({ ...prev, built: prev.built.map((item) => (item.id === id ? { ...item, ...updates } : item)) }));
    },
    deleteBuiltItem: (id: string) => {
      updateData((prev) => ({ ...prev, built: prev.built.filter((item) => item.id !== id) }));
    },
    addLearnedItem: (text: string) => {
      updateData((prev) => ({ ...prev, learned: [...prev.learned, text] }));
    },
    updateLearnedItem: (index: number, text: string) => {
      updateData((prev) => ({ ...prev, learned: prev.learned.map((item, i) => (i === index ? text : item)) }));
    },
    deleteLearnedItem: (index: number) => {
      updateData((prev) => ({ ...prev, learned: prev.learned.filter((_, i) => i !== index) }));
    },
    addShippedItem: (item: Omit<ShippedItem, "id">) => {
      updateData((prev) => ({ ...prev, shipped: [...prev.shipped, { ...item, id: generateId() }] }));
    },
    updateShippedItem: (id: string, updates: Partial<ShippedItem>) => {
      updateData((prev) => ({ ...prev, shipped: prev.shipped.map((item) => (item.id === id ? { ...item, ...updates } : item)) }));
    },
    deleteShippedItem: (id: string) => {
      updateData((prev) => ({ ...prev, shipped: prev.shipped.filter((item) => item.id !== id) }));
    },
    addEnduredItem: (text: string) => {
      updateData((prev) => ({ ...prev, endured: [...prev.endured, text] }));
    },
    updateEnduredItem: (index: number, text: string) => {
      updateData((prev) => ({ ...prev, endured: prev.endured.map((item, i) => (i === index ? text : item)) }));
    },
    deleteEnduredItem: (index: number) => {
      updateData((prev) => ({ ...prev, endured: prev.endured.filter((_, i) => i !== index) }));
    },
    resetData: () => {
      setData(defaultProofData);
      saveToStorage(defaultProofData, storageKey);
      scheduleSync(defaultProofData);
    },
  }), [scheduleSync, storageKey, updateData]);

  return {
    data,
    ...actions,
    syncStatus,
    syncError,
    retrySync,
  };
};
