import { create } from 'zustand';
import type { PersistenceBackend } from '@cortix/db';
import { runMigrationsAndSeed, resetWorkspaceData } from '@cortix/db';
import { objectRepo } from '@cortix/db';
import { typeRepo } from '@cortix/db';
import { PALETTE_COLOR_KEYS } from '@/lib/colors';
import { generateId } from '@cortix/core';
import type {
  ObjectId,
  ObjectSummary,
  ObjectTypeId,
  ObjectTypeSchema,
  PropertyId,
  PropertySchema,
  SelectOption,
} from '@cortix/core';

interface SchemaState {
  initialized: boolean;
  initializing: boolean;
  initError: string | null;
  backendName: PersistenceBackend;
  typesById: Record<ObjectTypeId, ObjectTypeSchema>;
  orderedTypeIds: ObjectTypeId[];
  countsByTypeId: Record<ObjectTypeId, number>;
  summariesById: Record<ObjectId, ObjectSummary>;

  bootstrap: () => Promise<void>;
  reloadAll: () => Promise<void>;
  resetAllData: () => Promise<void>;
  refreshCounts: () => Promise<void>;
  refreshSummaries: () => Promise<void>;
  upsertSummary: (summary: ObjectSummary) => void;
  removeSummary: (id: ObjectId) => void;

  createType: (
    input: Omit<ObjectTypeSchema, 'id' | 'createdAt' | 'updatedAt'>,
  ) => Promise<ObjectTypeSchema>;
  updateType: (schema: ObjectTypeSchema) => Promise<ObjectTypeSchema>;
  deleteType: (typeId: ObjectTypeId) => Promise<void>;

  addProperty: (typeId: ObjectTypeId, prop: PropertySchema) => Promise<ObjectTypeSchema>;
  updateProperty: (
    typeId: ObjectTypeId,
    updatedProp: PropertySchema,
  ) => Promise<ObjectTypeSchema>;
  deleteProperty: (typeId: ObjectTypeId, propertyId: PropertyId) => Promise<ObjectTypeSchema>;
  reorderProperties: (typeId: ObjectTypeId, orderedIds: PropertyId[]) => Promise<void>;
  addSelectOption: (
    typeId: ObjectTypeId,
    propertyId: PropertyId,
    label: string,
  ) => Promise<SelectOption>;
}

export const useSchemaStore = create<SchemaState>((set, get) => ({
  initialized: false,
  initializing: false,
  initError: null,
  backendName: 'Memory',
  typesById: {},
  orderedTypeIds: [],
  countsByTypeId: {},
  summariesById: {},

  async bootstrap() {
    if (get().initialized || get().initializing) return;
    set({ initializing: true, initError: null });
    try {
      const { backend } = await runMigrationsAndSeed();
      const [types, counts, summaries] = await Promise.all([
        typeRepo.listTypes(),
        typeRepo.getObjectCountsByType(),
        objectRepo.getAllSummaries(),
      ]);

      const typesById: Record<ObjectTypeId, ObjectTypeSchema> = {};
      const orderedTypeIds: ObjectTypeId[] = [];
      for (const t of types) {
        typesById[t.id] = t;
        orderedTypeIds.push(t.id);
      }

      const summariesById: Record<ObjectId, ObjectSummary> = {};
      for (const s of summaries) {
        summariesById[s.id] = s;
      }

      set({
        initialized: true,
        initializing: false,
        backendName: backend,
        typesById,
        orderedTypeIds,
        countsByTypeId: counts,
        summariesById,
      });
    } catch (err) {
      set({
        initializing: false,
        initError: err instanceof Error ? err.message : String(err),
      });
    }
  },

  async reloadAll() {
    const [types, counts, summaries] = await Promise.all([
      typeRepo.listTypes(),
      typeRepo.getObjectCountsByType(),
      objectRepo.getAllSummaries(),
    ]);

    const typesById: Record<ObjectTypeId, ObjectTypeSchema> = {};
    const orderedTypeIds: ObjectTypeId[] = [];
    for (const t of types) {
      typesById[t.id] = t;
      orderedTypeIds.push(t.id);
    }

    const summariesById: Record<ObjectId, ObjectSummary> = {};
    for (const s of summaries) {
      summariesById[s.id] = s;
    }

    set({
      typesById,
      orderedTypeIds,
      countsByTypeId: counts,
      summariesById,
    });
  },

  async resetAllData() {
    set({ initializing: true, initError: null });
    const { backend } = await resetWorkspaceData();
    const [types, counts, summaries] = await Promise.all([
      typeRepo.listTypes(),
      typeRepo.getObjectCountsByType(),
      objectRepo.getAllSummaries(),
    ]);

    const typesById: Record<ObjectTypeId, ObjectTypeSchema> = {};
    const orderedTypeIds: ObjectTypeId[] = [];
    for (const t of types) {
      typesById[t.id] = t;
      orderedTypeIds.push(t.id);
    }

    const summariesById: Record<ObjectId, ObjectSummary> = {};
    for (const s of summaries) {
      summariesById[s.id] = s;
    }

    set({
      initialized: true,
      initializing: false,
      backendName: backend,
      typesById,
      orderedTypeIds,
      countsByTypeId: counts,
      summariesById,
    });
  },

  async refreshCounts() {
    const counts = await typeRepo.getObjectCountsByType();
    set({ countsByTypeId: counts });
  },

  async refreshSummaries() {
    const summaries = await objectRepo.getAllSummaries();
    const summariesById: Record<ObjectId, ObjectSummary> = {};
    for (const s of summaries) {
      summariesById[s.id] = s;
    }
    set({ summariesById });
  },

  upsertSummary(summary) {
    set((state) => ({
      summariesById: {
        ...state.summariesById,
        [summary.id]: summary,
      },
    }));
  },

  removeSummary(id) {
    set((state) => {
      const next = { ...state.summariesById };
      delete next[id];
      return { summariesById: next };
    });
  },

  async createType(input) {
    const created = await typeRepo.createType(input);
    set((state) => ({
      typesById: { ...state.typesById, [created.id]: created },
      orderedTypeIds: [...state.orderedTypeIds, created.id],
      countsByTypeId: { ...state.countsByTypeId, [created.id]: 0 },
    }));
    return created;
  },

  async updateType(schema) {
    const updated = await typeRepo.updateType(schema);
    set((state) => ({
      typesById: { ...state.typesById, [updated.id]: updated },
    }));
    return updated;
  },

  async deleteType(typeId) {
    await typeRepo.deleteType(typeId);
    set((state) => {
      const nextTypes = { ...state.typesById };
      delete nextTypes[typeId];
      const nextCounts = { ...state.countsByTypeId };
      delete nextCounts[typeId];
      const nextSummaries: Record<ObjectId, ObjectSummary> = {};
      for (const [id, summary] of Object.entries(state.summariesById)) {
        if (summary.typeId !== typeId) {
          nextSummaries[id] = summary;
        }
      }
      return {
        typesById: nextTypes,
        orderedTypeIds: state.orderedTypeIds.filter((id) => id !== typeId),
        countsByTypeId: nextCounts,
        summariesById: nextSummaries,
      };
    });
  },

  async addProperty(typeId, prop) {
    const schema = get().typesById[typeId];
    if (!schema) throw new Error(`Type not found: ${typeId}`);
    const nextSchema: ObjectTypeSchema = {
      ...schema,
      properties: [...schema.properties, prop],
    };
    return get().updateType(nextSchema);
  },

  async updateProperty(typeId, updatedProp) {
    const schema = get().typesById[typeId];
    if (!schema) throw new Error(`Type not found: ${typeId}`);
    const existingProp = schema.properties.find((p) => p.id === updatedProp.id);
    if (!existingProp) {
      return get().addProperty(typeId, updatedProp);
    }

    const relationTargetChanged =
      existingProp.type === 'relation' &&
      updatedProp.type === 'relation' &&
      (existingProp.config as { targetTypeId: string }).targetTypeId !==
        (updatedProp.config as { targetTypeId: string }).targetTypeId;

    const relationMultiToSingle =
      existingProp.type === 'relation' &&
      updatedProp.type === 'relation' &&
      (existingProp.config as { allowMultiple: boolean }).allowMultiple &&
      !(updatedProp.config as { allowMultiple: boolean }).allowMultiple;

    if (existingProp.type !== updatedProp.type || relationTargetChanged || relationMultiToSingle) {
      const updated = await typeRepo.convertPropertyType(schema, existingProp, updatedProp);
      set((state) => ({
        typesById: { ...state.typesById, [updated.id]: updated },
      }));
      return updated;
    }

    const nextSchema: ObjectTypeSchema = {
      ...schema,
      properties: schema.properties.map((p) => (p.id === updatedProp.id ? updatedProp : p)),
    };
    return get().updateType(nextSchema);
  },

  async deleteProperty(typeId, propertyId) {
    const schema = get().typesById[typeId];
    if (!schema) throw new Error(`Type not found: ${typeId}`);
    const updated = await typeRepo.removePropertyFromType(schema, propertyId);
    set((state) => ({
      typesById: { ...state.typesById, [updated.id]: updated },
    }));
    return updated;
  },

  async reorderProperties(typeId, orderedIds) {
    const schema = get().typesById[typeId];
    if (!schema) return;
    const byId = new Map(schema.properties.map((p) => [p.id, p]));
    const reordered = orderedIds
      .map((id) => byId.get(id))
      .filter((p): p is PropertySchema => Boolean(p));
    for (const p of schema.properties) {
      if (!orderedIds.includes(p.id)) reordered.push(p);
    }
    await get().updateType({ ...schema, properties: reordered });
  },

  async addSelectOption(typeId, propertyId, label) {
    const schema = get().typesById[typeId];
    if (!schema) throw new Error(`Type not found: ${typeId}`);
    const prop = schema.properties.find((p) => p.id === propertyId);
    if (!prop || (prop.type !== 'select' && prop.type !== 'multi_select')) {
      throw new Error(`Property ${propertyId} is not select/multi_select`);
    }

    const existingOpts = (prop.config as { options: SelectOption[] }).options ?? [];
    const trimmed = label.trim();
    const existingMatch = existingOpts.find(
      (o) => o.label.toLowerCase() === trimmed.toLowerCase(),
    );
    if (existingMatch) return existingMatch;

    const color = PALETTE_COLOR_KEYS[existingOpts.length % PALETTE_COLOR_KEYS.length];
    const newOption: SelectOption = {
      id: generateId('opt'),
      label: trimmed,
      color,
    };

    const updatedProp: PropertySchema = {
      ...prop,
      config: { options: [...existingOpts, newOption] },
    };

    await get().updateType({
      ...schema,
      properties: schema.properties.map((p) => (p.id === propertyId ? updatedProp : p)),
    });
    return newOption;
  },
}));
