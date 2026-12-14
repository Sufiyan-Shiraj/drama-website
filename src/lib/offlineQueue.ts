import { supabase } from './supabase';
import type {
  BannerSetting,
  Drama,
  DramaOption,
  PropertyDef,
  SavedView,
  ViewConfig,
} from './types';

const QUEUE_STORAGE_KEY = 'drama-ranking-offline-queue-v1';

export type OfflineMutation =
  | { id: string; kind: 'createDrama'; dramaId: string; payload: Drama; queuedAt: number }
  | { id: string; kind: 'updateDrama'; dramaId: string; patch: Partial<Drama>; queuedAt: number }
  | { id: string; kind: 'deleteDrama'; dramaId: string; queuedAt: number }
  | { id: string; kind: 'updateViewConfig'; viewId: string; config: ViewConfig; queuedAt: number }
  | { id: string; kind: 'createView'; view: SavedView; queuedAt: number }
  | { id: string; kind: 'renameView'; viewId: string; name: string; queuedAt: number }
  | { id: string; kind: 'deleteView'; viewId: string; queuedAt: number }
  | { id: string; kind: 'updateBanner'; banner: BannerSetting; queuedAt: number }
  | { id: string; kind: 'addOption'; option: DramaOption; queuedAt: number }
  | { id: string; kind: 'recolorOption'; optionId: string; patch: Partial<DramaOption>; queuedAt: number }
  | { id: string; kind: 'renameOption'; optionId: string; name: string; queuedAt: number }
  | { id: string; kind: 'deleteOption'; optionId: string; queuedAt: number }
  | { id: string; kind: 'reorderOptions'; property: string; orderedIds: string[]; queuedAt: number }
  | { id: string; kind: 'addProperty'; prop: PropertyDef; queuedAt: number }
  | { id: string; kind: 'renameProperty'; propertyId: string; label: string; queuedAt: number }
  | { id: string; kind: 'deleteProperty'; propertyId: string; key: string; queuedAt: number }
  | { id: string; kind: 'reorderProperties'; orderedIds: string[]; queuedAt: number };

export type NewOfflineMutation =
  | { kind: 'createDrama'; dramaId: string; payload: Drama }
  | { kind: 'updateDrama'; dramaId: string; patch: Partial<Drama> }
  | { kind: 'deleteDrama'; dramaId: string }
  | { kind: 'updateViewConfig'; viewId: string; config: ViewConfig }
  | { kind: 'createView'; view: SavedView }
  | { kind: 'renameView'; viewId: string; name: string }
  | { kind: 'deleteView'; viewId: string }
  | { kind: 'updateBanner'; banner: BannerSetting }
  | { kind: 'addOption'; option: DramaOption }
  | { kind: 'recolorOption'; optionId: string; patch: Partial<DramaOption> }
  | { kind: 'renameOption'; optionId: string; name: string }
  | { kind: 'deleteOption'; optionId: string }
  | { kind: 'reorderOptions'; property: string; orderedIds: string[] }
  | { kind: 'addProperty'; prop: PropertyDef }
  | { kind: 'renameProperty'; propertyId: string; label: string }
  | { kind: 'deleteProperty'; propertyId: string; key: string }
  | { kind: 'reorderProperties'; orderedIds: string[] };

export function isOfflineNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  if (!err || typeof err !== 'object') {
    const str = String(err || '');
    return /failed to fetch|networkerror|network request failed|load failed|offline/i.test(str);
  }
  const maybe = err as { code?: unknown; message?: unknown; details?: unknown };
  const pgCode = typeof maybe.code === 'string' ? maybe.code : '';
  // Postgres/PostgREST error codes (like 42501 RLS, 23505 unique, 23514 check) are real server rejections
  if (pgCode && !pgCode.startsWith('FETCH')) {
    return false;
  }
  const text = `${String(maybe.message || '')} ${String(maybe.details || '')}`;
  return (
    err instanceof TypeError ||
    /failed to fetch|networkerror|network request failed|load failed|err_internet|err_network|econn|etimedout|timeout|offline/i.test(
      text
    )
  );
}

export function readOfflineQueue(): OfflineMutation[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineMutation[]) : [];
  } catch {
    return [];
  }
}

export function writeOfflineQueue(queue: OfflineMutation[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (queue.length === 0) {
      localStorage.removeItem(QUEUE_STORAGE_KEY);
    } else {
      localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(queue));
    }
  } catch {
    // Ignore quota errors
  }
}

function makeMutationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function enqueueOfflineMutation(input: NewOfflineMutation): OfflineMutation[] {
  const queue = [...readOfflineQueue()];
  const now = Date.now();
  const base = { id: makeMutationId(), queuedAt: now };

  if (input.kind === 'updateDrama') {
    const createIdx = queue.findIndex(
      (q) => q.kind === 'createDrama' && q.dramaId === input.dramaId
    );
    if (createIdx !== -1) {
      const existingCreate = queue[createIdx] as Extract<OfflineMutation, { kind: 'createDrama' }>;
      queue[createIdx] = {
        ...existingCreate,
        payload: { ...existingCreate.payload, ...input.patch },
        queuedAt: now,
      };
      writeOfflineQueue(queue);
      return queue;
    }

    const lastIdx = queue.length - 1;
    const existingUpdateIdx = queue.findIndex(
      (q, i) =>
        q.kind === 'updateDrama' &&
        q.dramaId === input.dramaId &&
        !queue.slice(i + 1, lastIdx + 1).some((later) => later.kind === 'deleteDrama' && later.dramaId === input.dramaId)
    );
    if (existingUpdateIdx !== -1) {
      const existing = queue[existingUpdateIdx] as Extract<OfflineMutation, { kind: 'updateDrama' }>;
      queue[existingUpdateIdx] = {
        ...existing,
        patch: { ...existing.patch, ...input.patch },
        queuedAt: now,
      };
      writeOfflineQueue(queue);
      return queue;
    }
  } else if (input.kind === 'deleteDrama') {
    const hadCreate = queue.some(
      (q) => q.kind === 'createDrama' && q.dramaId === input.dramaId
    );
    const filtered = queue.filter(
      (q) =>
        !(
          (q.kind === 'createDrama' || q.kind === 'updateDrama') &&
          q.dramaId === input.dramaId
        )
    );
    if (hadCreate) {
      writeOfflineQueue(filtered);
      return filtered;
    }
    filtered.push({ ...base, ...input });
    writeOfflineQueue(filtered);
    return filtered;
  } else if (input.kind === 'updateViewConfig') {
    const createIdx = queue.findIndex(
      (q) => q.kind === 'createView' && q.view.id === input.viewId
    );
    if (createIdx !== -1) {
      const existingCreate = queue[createIdx] as Extract<OfflineMutation, { kind: 'createView' }>;
      queue[createIdx] = {
        ...existingCreate,
        view: { ...existingCreate.view, config: input.config },
        queuedAt: now,
      };
      writeOfflineQueue(queue);
      return queue;
    }
    const filtered = queue.filter(
      (q) => !(q.kind === 'updateViewConfig' && q.viewId === input.viewId)
    );
    filtered.push({ ...base, ...input });
    writeOfflineQueue(filtered);
    return filtered;
  } else if (input.kind === 'deleteView') {
    const hadCreate = queue.some((q) => q.kind === 'createView' && q.view.id === input.viewId);
    const filtered = queue.filter(
      (q) =>
        !(
          (q.kind === 'createView' || q.kind === 'updateViewConfig' || q.kind === 'renameView') &&
          ('viewId' in q ? q.viewId === input.viewId : q.view.id === input.viewId)
        )
    );
    if (hadCreate) {
      writeOfflineQueue(filtered);
      return filtered;
    }
    filtered.push({ ...base, ...input });
    writeOfflineQueue(filtered);
    return filtered;
  } else if (input.kind === 'updateBanner') {
    const filtered: OfflineMutation[] = queue.filter((q) => q.kind !== 'updateBanner');
    filtered.push({ ...base, ...input });
    writeOfflineQueue(filtered);
    return filtered;
  } else if (input.kind === 'reorderOptions') {
    const filtered: OfflineMutation[] = queue.filter(
      (q) => !(q.kind === 'reorderOptions' && q.property === input.property)
    );
    filtered.push({ ...base, ...input });
    writeOfflineQueue(filtered);
    return filtered;
  } else if (input.kind === 'reorderProperties') {
    const filtered: OfflineMutation[] = queue.filter((q) => q.kind !== 'reorderProperties');
    filtered.push({ ...base, ...input });
    writeOfflineQueue(filtered);
    return filtered;
  }

  queue.push({ ...base, ...input } as OfflineMutation);
  writeOfflineQueue(queue);
  return queue;
}

async function replayMutation(op: OfflineMutation): Promise<void> {
  switch (op.kind) {
    case 'createDrama': {
      const { error } = await supabase
        .from('dramas')
        .upsert(op.payload, { onConflict: 'id' });
      if (error) throw error;
      return;
    }
    case 'updateDrama': {
      const { error } = await supabase
        .from('dramas')
        .update(op.patch)
        .eq('id', op.dramaId);
      if (error) throw error;
      return;
    }
    case 'deleteDrama': {
      const { error } = await supabase.from('dramas').delete().eq('id', op.dramaId);
      if (error) throw error;
      return;
    }
    case 'updateViewConfig': {
      const { error } = await supabase
        .from('views')
        .update({ config: op.config })
        .eq('id', op.viewId);
      if (error) throw error;
      return;
    }
    case 'createView': {
      const { error } = await supabase
        .from('views')
        .upsert(op.view, { onConflict: 'id' });
      if (error) throw error;
      return;
    }
    case 'renameView': {
      const { error } = await supabase
        .from('views')
        .update({ name: op.name })
        .eq('id', op.viewId);
      if (error) throw error;
      return;
    }
    case 'deleteView': {
      const { error } = await supabase.from('views').delete().eq('id', op.viewId);
      if (error) throw error;
      return;
    }
    case 'updateBanner': {
      const { error } = await supabase
        .from('settings')
        .upsert({ key: 'banner', value: op.banner }, { onConflict: 'key' });
      if (error) throw error;
      return;
    }
    case 'addOption': {
      const { error } = await supabase
        .from('options')
        .upsert(op.option, { onConflict: 'property,name' });
      if (error) throw error;
      return;
    }
    case 'recolorOption': {
      const { error } = await supabase
        .from('options')
        .update(op.patch)
        .eq('id', op.optionId);
      if (error) throw error;
      return;
    }
    case 'renameOption': {
      const { error } = await supabase
        .from('options')
        .update({ name: op.name })
        .eq('id', op.optionId);
      if (error) throw error;
      return;
    }
    case 'deleteOption': {
      const { error } = await supabase.from('options').delete().eq('id', op.optionId);
      if (error) throw error;
      return;
    }
    case 'reorderOptions': {
      for (let idx = 0; idx < op.orderedIds.length; idx += 1) {
        const { error } = await supabase
          .from('options')
          .update({ sort_order: idx })
          .eq('id', op.orderedIds[idx]);
        if (error) throw error;
      }
      return;
    }
    case 'addProperty': {
      const { error } = await supabase
        .from('properties')
        .upsert(op.prop, { onConflict: 'key' });
      if (error) throw error;
      return;
    }
    case 'renameProperty': {
      const { error } = await supabase
        .from('properties')
        .update({ label: op.label })
        .eq('id', op.propertyId);
      if (error) throw error;
      return;
    }
    case 'deleteProperty': {
      const { error } = await supabase
        .from('properties')
        .delete()
        .eq('id', op.propertyId);
      if (error) throw error;
      const { error: optErr } = await supabase
        .from('options')
        .delete()
        .eq('property', op.key);
      if (optErr) throw optErr;
      return;
    }
    case 'reorderProperties': {
      for (let idx = 0; idx < op.orderedIds.length; idx += 1) {
        const { error } = await supabase
          .from('properties')
          .update({ sort_order: idx })
          .eq('id', op.orderedIds[idx]);
        if (error) throw error;
      }
      return;
    }
  }
}

export async function flushOfflineQueue(): Promise<{
  flushed: number;
  remaining: OfflineMutation[];
}> {
  const queue = readOfflineQueue();
  if (queue.length === 0) {
    return { flushed: 0, remaining: [] };
  }

  let flushed = 0;
  for (let i = 0; i < queue.length; i += 1) {
    try {
      await replayMutation(queue[i]);
      flushed += 1;
      writeOfflineQueue(queue.slice(i + 1));
    } catch (err) {
      const remaining = queue.slice(i);
      writeOfflineQueue(remaining);
      if (isOfflineNetworkError(err)) {
        return { flushed, remaining };
      }
      throw err;
    }
  }

  writeOfflineQueue([]);
  return { flushed, remaining: [] };
}
