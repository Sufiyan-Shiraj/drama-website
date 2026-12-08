import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { pickAutoColor } from '../lib/colors';
import type { FullBackupPayload, NotionImportPreview } from '../lib/exportImport';
import {
  buildDramaUpdatePatch,
  computeFractionalRank,
  getDramaPropertyValue,
  slugifyTitle,
} from '../lib/formatters';
import { uploadBannerImage, uploadDramaCover } from '../lib/media';
import { supabase } from '../lib/supabase';
import type {
  BannerSetting,
  Drama,
  DramaOption,
  NotionColor,
  PropertyDef,
  PropertyType,
  SavedView,
  ViewConfig,
} from '../lib/types';
import { platform } from '../platform';

interface DramaStoreValue {
  dramas: Drama[];
  options: DramaOption[];
  properties: PropertyDef[];
  views: SavedView[];
  banner: BannerSetting | null;
  loading: boolean;
  offlineFallback: boolean;
  error: string | null;
  optionsMap: Map<string, DramaOption>;
  optionsByProperty: Map<string, DramaOption[]>;
  propertyMap: Map<string, PropertyDef>;
  rankNumberMap: Map<string, number>;
  refresh: () => Promise<void>;
  createDrama: (initialTitle?: string) => Promise<Drama>;
  updateDrama: (dramaId: string, patch: Partial<Drama>) => Promise<void>;
  deleteDrama: (dramaId: string) => Promise<void>;
  reorderDramaRank: (orderedRankedDramas: Drama[], oldIndex: number, newIndex: number) => Promise<void>;
  updateViewConfig: (viewId: string, patch: Partial<ViewConfig>, persist?: boolean) => Promise<void>;
  createView: (name: string, layout: 'gallery' | 'table') => Promise<SavedView>;
  renameView: (viewId: string, name: string) => Promise<void>;
  duplicateView: (viewId: string) => Promise<SavedView>;
  deleteView: (viewId: string) => Promise<void>;
  updateBanner: (banner: BannerSetting) => Promise<void>;
  addOption: (input: {
    property: string;
    name: string;
    color?: NotionColor;
    group_name?: 'to-do' | 'in-progress' | 'complete' | null;
  }) => Promise<DramaOption>;
  renameOption: (
    optionId: string,
    property: string,
    oldName: string,
    newName: string
  ) => Promise<void>;
  recolorOption: (
    optionId: string,
    color: NotionColor,
    group_name?: 'to-do' | 'in-progress' | 'complete' | null
  ) => Promise<void>;
  reorderOptions: (property: string, orderedIds: string[]) => Promise<void>;
  deleteOption: (optionId: string, property: string, optionName: string) => Promise<void>;
  addProperty: (input: { label: string; type: PropertyType }) => Promise<PropertyDef>;
  renameProperty: (propertyId: string, label: string) => Promise<void>;
  deleteProperty: (propertyId: string, key: string) => Promise<void>;
  reorderProperties: (orderedIds: string[]) => Promise<void>;
  applyNotionImport: (preview: NotionImportPreview) => Promise<void>;
  restoreBackup: (
    payload: FullBackupPayload,
    imageFiles: Map<string, Blob>
  ) => Promise<void>;
}

const DramaStoreContext = createContext<DramaStoreValue | null>(null);

export function DramaStoreProvider({ children }: { children: ReactNode }) {
  const [dramas, setDramas] = useState<Drama[]>([]);
  const [options, setOptions] = useState<DramaOption[]>([]);
  const [properties, setProperties] = useState<PropertyDef[]>([]);
  const [views, setViews] = useState<SavedView[]>([]);
  const [banner, setBanner] = useState<BannerSetting | null>(null);
  const [loading, setLoading] = useState(true);
  const [offlineFallback, setOfflineFallback] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const persistCacheSnapshot = useCallback(
    async (next: {
      dramas: Drama[];
      options: DramaOption[];
      properties: PropertyDef[];
      views: SavedView[];
      banner: BannerSetting | null;
    }) => {
      await platform.saveCachedDataset({
        ...next,
        cachedAt: new Date().toISOString(),
      });
    },
    []
  );

  const refresh = useCallback(async () => {
    const cached = await platform.loadCachedDataset();
    if (cached) {
      setDramas(cached.dramas);
      setOptions(cached.options);
      setProperties(cached.properties);
      setViews(cached.views);
      setBanner(cached.banner);
      setLoading(false);
    }

    try {
      const [bannerRes, viewsRes, dramasRes, optionsRes, propsRes] = await Promise.all([
        supabase.from('settings').select('value').eq('key', 'banner').maybeSingle(),
        supabase.from('views').select('*').order('sort_order', { ascending: true }),
        supabase
          .from('dramas')
          .select('*')
          .order('rank_position', { ascending: true, nullsFirst: false }),
        supabase.from('options').select('*').order('sort_order', { ascending: true }),
        supabase.from('properties').select('*').order('sort_order', { ascending: true }),
      ]);

      if (bannerRes.error) throw bannerRes.error;
      if (viewsRes.error) throw viewsRes.error;
      if (dramasRes.error) throw dramasRes.error;
      if (optionsRes.error) throw optionsRes.error;
      if (propsRes.error) throw propsRes.error;

      const nextBanner = (bannerRes.data?.value as BannerSetting) || null;
      const nextViews = (viewsRes.data || []) as SavedView[];
      const nextDramas = (dramasRes.data || []) as Drama[];
      const nextOptions = (optionsRes.data || []) as DramaOption[];
      const nextProps = (propsRes.data || []) as PropertyDef[];

      setBanner(nextBanner);
      setViews(nextViews);
      setDramas(nextDramas);
      setOptions(nextOptions);
      setProperties(nextProps);
      setOfflineFallback(false);
      setError(null);

      await persistCacheSnapshot({
        dramas: nextDramas,
        options: nextOptions,
        properties: nextProps,
        views: nextViews,
        banner: nextBanner,
      });
    } catch (err) {
      if (cached) {
        setOfflineFallback(true);
      } else {
        setError(err instanceof Error ? err.message : 'Failed to load data');
      }
    } finally {
      setLoading(false);
    }
  }, [persistCacheSnapshot]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const optionsMap = useMemo(() => {
    const map = new Map<string, DramaOption>();
    for (const opt of options) {
      map.set(`${opt.property}:${opt.name}`, opt);
    }
    return map;
  }, [options]);

  const optionsByProperty = useMemo(() => {
    const map = new Map<string, DramaOption[]>();
    for (const opt of options) {
      const list = map.get(opt.property);
      if (list) list.push(opt);
      else map.set(opt.property, [opt]);
    }
    return map;
  }, [options]);

  const propertyMap = useMemo(() => {
    const map = new Map<string, PropertyDef>();
    for (const p of properties) {
      map.set(p.key, p);
    }
    return map;
  }, [properties]);

  const rankNumberMap = useMemo(() => {
    const ranked = dramas
      .filter((d) => d.rank_position !== null && d.rank_position !== undefined)
      .sort((a, b) => (a.rank_position ?? 0) - (b.rank_position ?? 0));
    const map = new Map<string, number>();
    ranked.forEach((d, idx) => map.set(d.id, idx + 1));
    return map;
  }, [dramas]);

  const createDrama = useCallback(
    async (initialTitle = 'Untitled Drama'): Promise<Drama> => {
      let id = slugifyTitle(initialTitle);
      if (dramas.some((d) => d.id === id)) {
        id = `${id}-${Date.now().toString(36).slice(-4)}`;
      }

      const payload = {
        id,
        title: initialTitle,
        type: null,
        rating: null,
        genres: [],
        tags: [],
        cast: [],
        director: '',
        writer: '',
        release_date: null,
        total_episodes: '',
        where_to_watch: [],
        click_to_watch: '',
        release_status: null,
        watch_status: 'Not Started',
        available_in_drama_key: false,
        watch_order: null,
        note: null,
        cover_path: null,
        cover_thumb_path: null,
        rank_position: null,
        custom_fields: {},
      };

      const { data, error: insErr } = await supabase
        .from('dramas')
        .insert(payload)
        .select('*')
        .single();
      if (insErr) throw insErr;

      const created = data as Drama;
      setDramas((prev) => [...prev, created]);
      return created;
    },
    [dramas]
  );

  const updateDrama = useCallback(
    async (dramaId: string, patch: Partial<Drama>) => {
      const existing = dramas.find((d) => d.id === dramaId);
      if (!existing) return;

      const finalPatch: Partial<Drama> = { ...patch };
      // Auto-assign fractional rank_position at bottom of ranked list when moving to Finished or setting rating
      const becomingFinished = finalPatch.watch_status === 'Finished';
      const gettingRating = finalPatch.rating !== undefined && finalPatch.rating !== null;
      if (
        (becomingFinished || gettingRating) &&
        existing.rank_position === null &&
        finalPatch.rank_position === undefined
      ) {
        const maxRank = dramas.reduce(
          (max, d) => (d.rank_position !== null && d.rank_position > max ? d.rank_position : max),
          0
        );
        finalPatch.rank_position = maxRank + 1000;
      }
      if (finalPatch.watch_status === 'Not Started' && existing.rating === null && finalPatch.rank_position === undefined) {
        finalPatch.rank_position = null;
      }

      setDramas((prev) =>
        prev.map((d) => (d.id === dramaId ? { ...d, ...finalPatch } : d))
      );

      const { error: upErr } = await supabase
        .from('dramas')
        .update(finalPatch)
        .eq('id', dramaId);
      if (upErr) {
        await refresh();
        throw upErr;
      }
    },
    [dramas, refresh]
  );

  const deleteDrama = useCallback(
    async (dramaId: string) => {
      setDramas((prev) => prev.filter((d) => d.id !== dramaId));
      const { error: delErr } = await supabase.from('dramas').delete().eq('id', dramaId);
      if (delErr) {
        await refresh();
        throw delErr;
      }
    },
    [refresh]
  );

  const reorderDramaRank = useCallback(
    async (orderedRankedDramas: Drama[], oldIndex: number, newIndex: number) => {
      if (oldIndex === newIndex || oldIndex < 0 || newIndex < 0) return;
      const moved = orderedRankedDramas[oldIndex];
      if (!moved) return;

      const { newRank, needsRebalance } = computeFractionalRank(
        orderedRankedDramas,
        oldIndex,
        newIndex
      );

      if (needsRebalance) {
        const nextOrder = [...orderedRankedDramas];
        const [removed] = nextOrder.splice(oldIndex, 1);
        nextOrder.splice(newIndex, 0, removed);
        const updates = nextOrder.map((d, idx) => ({ id: d.id, rank_position: (idx + 1) * 1000 }));
        const updateMap = new Map(updates.map((u) => [u.id, u.rank_position]));

        setDramas((prev) =>
          prev.map((d) =>
            updateMap.has(d.id) ? { ...d, rank_position: updateMap.get(d.id)! } : d
          )
        );
        await Promise.all(
          updates.map((u) =>
            supabase.from('dramas').update({ rank_position: u.rank_position }).eq('id', u.id)
          )
        );
        return;
      }

      setDramas((prev) =>
        prev.map((d) => (d.id === moved.id ? { ...d, rank_position: newRank } : d))
      );

      const { error: upErr } = await supabase
        .from('dramas')
        .update({ rank_position: newRank })
        .eq('id', moved.id);
      if (upErr) {
        await refresh();
        throw upErr;
      }
    },
    [refresh]
  );

  const updateViewConfig = useCallback(
    async (viewId: string, patch: Partial<ViewConfig>, persist = true) => {
      let updatedConfig: ViewConfig | null = null;
      setViews((prev) =>
        prev.map((v) => {
          if (v.id !== viewId) return v;
          updatedConfig = { ...v.config, ...patch };
          return { ...v, config: updatedConfig };
        })
      );

      if (persist && updatedConfig) {
        const { error: upErr } = await supabase
          .from('views')
          .update({ config: updatedConfig })
          .eq('id', viewId);
        if (upErr) throw upErr;
      }
    },
    []
  );

  const createView = useCallback(
    async (name: string, layout: 'gallery' | 'table'): Promise<SavedView> => {
      const maxOrder = views.reduce((m, v) => Math.max(m, v.sort_order), -1);
      const defaultConfig: ViewConfig =
        layout === 'table'
          ? {
              groupBy: null,
              sorts: [{ property: 'watchOrder', direction: 'asc' }],
              filters: { operator: 'AND', rules: [] },
              wrapCells: true,
              visibleProperties: [
                'title',
                'genres',
                'tags',
                'rating',
                'releaseDate',
                'totalEpisodes',
                'whereToWatch',
                'director',
                'writer',
                'clickToWatch',
              ],
            }
          : {
              groupBy: 'watchStatus',
              sorts: [{ property: 'rank_position', direction: 'asc' }],
              filters: { operator: 'AND', rules: [] },
              cardSize: 'medium',
              imageFit: 'cover',
              showRankBadge: true,
              compactTags: true,
              visibleProperties: [
                'rating',
                'type',
                'cast',
                'genres',
                'totalEpisodes',
                'tags',
                'availableInDramaKey',
                'note',
              ],
            };

      const { data, error: insErr } = await supabase
        .from('views')
        .insert({
          name: name.trim() || 'New View',
          layout,
          config: defaultConfig,
          sort_order: maxOrder + 1,
          is_default: false,
        })
        .select('*')
        .single();
      if (insErr) throw insErr;

      const created = data as SavedView;
      setViews((prev) => [...prev, created]);
      return created;
    },
    [views]
  );

  const renameView = useCallback(async (viewId: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setViews((prev) => prev.map((v) => (v.id === viewId ? { ...v, name: trimmed } : v)));
    const { error: upErr } = await supabase
      .from('views')
      .update({ name: trimmed })
      .eq('id', viewId);
    if (upErr) throw upErr;
  }, []);

  const duplicateView = useCallback(
    async (viewId: string): Promise<SavedView> => {
      const source = views.find((v) => v.id === viewId);
      if (!source) throw new Error('View not found');
      const maxOrder = views.reduce((m, v) => Math.max(m, v.sort_order), -1);
      const { data, error: insErr } = await supabase
        .from('views')
        .insert({
          name: `${source.name} Copy`,
          layout: source.layout,
          config: source.config,
          sort_order: maxOrder + 1,
          is_default: false,
        })
        .select('*')
        .single();
      if (insErr) throw insErr;
      const created = data as SavedView;
      setViews((prev) => [...prev, created]);
      return created;
    },
    [views]
  );

  const deleteView = useCallback(
    async (viewId: string) => {
      if (views.length <= 1) {
        throw new Error('Cannot delete the last remaining view.');
      }
      setViews((prev) => prev.filter((v) => v.id !== viewId));
      const { error: delErr } = await supabase.from('views').delete().eq('id', viewId);
      if (delErr) {
        await refresh();
        throw delErr;
      }
    },
    [views.length, refresh]
  );

  const updateBanner = useCallback(async (nextBanner: BannerSetting) => {
    setBanner(nextBanner);
    const { error: upErr } = await supabase
      .from('settings')
      .upsert({ key: 'banner', value: nextBanner }, { onConflict: 'key' });
    if (upErr) throw upErr;
  }, []);

  const addOption = useCallback(
    async (input: {
      property: string;
      name: string;
      color?: NotionColor;
      group_name?: 'to-do' | 'in-progress' | 'complete' | null;
    }): Promise<DramaOption> => {
      const trimmed = input.name.trim();
      const existing = options.find(
        (o) => o.property === input.property && o.name.toLowerCase() === trimmed.toLowerCase()
      );
      if (existing) return existing;

      const propOpts = options.filter((o) => o.property === input.property);
      const maxOrder = propOpts.reduce((m, o) => Math.max(m, o.sort_order), -1);
      const color = input.color || pickAutoColor(propOpts.length);

      const { data, error: insErr } = await supabase
        .from('options')
        .insert({
          property: input.property,
          name: trimmed,
          color,
          group_name: input.group_name ?? null,
          sort_order: maxOrder + 1,
        })
        .select('*')
        .single();
      if (insErr) throw insErr;

      const created = data as DramaOption;
      setOptions((prev) => [...prev, created]);
      return created;
    },
    [options]
  );

  const renameOption = useCallback(
    async (optionId: string, property: string, oldName: string, newName: string) => {
      const trimmed = newName.trim();
      if (!trimmed || trimmed === oldName) return;

      const { error: optErr } = await supabase
        .from('options')
        .update({ name: trimmed })
        .eq('id', optionId);
      if (optErr) throw optErr;

      setOptions((prev) =>
        prev.map((o) => (o.id === optionId ? { ...o, name: trimmed } : o))
      );

      // Update every drama referencing oldName
      const affected = dramas.filter((d) => {
        const val = getDramaPropertyValue(d, property);
        if (Array.isArray(val)) return val.includes(oldName);
        return val === oldName;
      });

      const updates = affected.map((d) => {
        const val = getDramaPropertyValue(d, property);
        const nextVal = Array.isArray(val)
          ? Array.from(new Set(val.map((v) => (v === oldName ? trimmed : v))))
          : trimmed;
        const patch = buildDramaUpdatePatch(d, property, nextVal);
        return { id: d.id, patch };
      });

      const patchMap = new Map(updates.map((u) => [u.id, u.patch]));
      setDramas((prev) =>
        prev.map((d) => (patchMap.has(d.id) ? { ...d, ...patchMap.get(d.id)! } : d))
      );

      await Promise.all(
        updates.map((u) => supabase.from('dramas').update(u.patch).eq('id', u.id))
      );
    },
    [dramas]
  );

  const recolorOption = useCallback(
    async (
      optionId: string,
      color: NotionColor,
      group_name?: 'to-do' | 'in-progress' | 'complete' | null
    ) => {
      const patch: Partial<DramaOption> = { color };
      if (group_name !== undefined) patch.group_name = group_name;

      setOptions((prev) => prev.map((o) => (o.id === optionId ? { ...o, ...patch } : o)));
      const { error: upErr } = await supabase.from('options').update(patch).eq('id', optionId);
      if (upErr) {
        await refresh();
        throw upErr;
      }
    },
    [refresh]
  );

  const reorderOptions = useCallback(async (property: string, orderedIds: string[]) => {
    const orderMap = new Map(orderedIds.map((id, idx) => [id, idx]));
    setOptions((prev) =>
      prev
        .map((o) =>
          o.property === property && orderMap.has(o.id)
            ? { ...o, sort_order: orderMap.get(o.id)! }
            : o
        )
        .sort((a, b) => a.sort_order - b.sort_order)
    );
    await Promise.all(
      orderedIds.map((id, idx) =>
        supabase.from('options').update({ sort_order: idx }).eq('id', id)
      )
    );
  }, []);

  const deleteOption = useCallback(
    async (optionId: string, property: string, optionName: string) => {
      const { error: delErr } = await supabase.from('options').delete().eq('id', optionId);
      if (delErr) throw delErr;
      setOptions((prev) => prev.filter((o) => o.id !== optionId));

      const affected = dramas.filter((d) => {
        const val = getDramaPropertyValue(d, property);
        if (Array.isArray(val)) return val.includes(optionName);
        return val === optionName;
      });

      const updates = affected.map((d) => {
        const val = getDramaPropertyValue(d, property);
        const nextVal = Array.isArray(val) ? val.filter((v) => v !== optionName) : null;
        return { id: d.id, patch: buildDramaUpdatePatch(d, property, nextVal) };
      });

      const patchMap = new Map(updates.map((u) => [u.id, u.patch]));
      setDramas((prev) =>
        prev.map((d) => (patchMap.has(d.id) ? { ...d, ...patchMap.get(d.id)! } : d))
      );
      await Promise.all(
        updates.map((u) => supabase.from('dramas').update(u.patch).eq('id', u.id))
      );
    },
    [dramas]
  );

  const addProperty = useCallback(
    async (input: { label: string; type: PropertyType }): Promise<PropertyDef> => {
      const trimmed = input.label.trim();
      const baseKey = trimmed
        .toLowerCase()
        .replace(/[^a-z0-9]+(.)/g, (_, ch: string) => ch.toUpperCase())
        .replace(/[^a-zA-Z0-9]/g, '');
      let key = baseKey || `prop${Date.now()}`;
      if (properties.some((p) => p.key === key)) {
        key = `${key}_${Date.now().toString(36).slice(-3)}`;
      }
      const maxOrder = properties.reduce((m, p) => Math.max(m, p.sort_order), -1);

      const { data, error: insErr } = await supabase
        .from('properties')
        .insert({
          key,
          label: trimmed,
          type: input.type,
          is_system: false,
          sort_order: maxOrder + 1,
        })
        .select('*')
        .single();
      if (insErr) throw insErr;

      const created = data as PropertyDef;
      setProperties((prev) => [...prev, created]);

      // Seed default status groups when adding a status property
      if (input.type === 'status') {
        await Promise.all([
          addOption({ property: key, name: 'To-do', color: 'gray', group_name: 'to-do' }),
          addOption({ property: key, name: 'In progress', color: 'blue', group_name: 'in-progress' }),
          addOption({ property: key, name: 'Done', color: 'green', group_name: 'complete' }),
        ]);
      }

      return created;
    },
    [properties, addOption]
  );

  const renameProperty = useCallback(async (propertyId: string, label: string) => {
    const trimmed = label.trim();
    if (!trimmed) return;
    setProperties((prev) =>
      prev.map((p) => (p.id === propertyId ? { ...p, label: trimmed } : p))
    );
    const { error: upErr } = await supabase
      .from('properties')
      .update({ label: trimmed })
      .eq('id', propertyId);
    if (upErr) throw upErr;
  }, []);

  const deleteProperty = useCallback(async (propertyId: string, key: string) => {
    const { error: delErr } = await supabase.from('properties').delete().eq('id', propertyId);
    if (delErr) throw delErr;
    setProperties((prev) => prev.filter((p) => p.id !== propertyId));
    setOptions((prev) => prev.filter((o) => o.property !== key));
    await supabase.from('options').delete().eq('property', key);
  }, []);

  const reorderProperties = useCallback(async (orderedIds: string[]) => {
    const orderMap = new Map(orderedIds.map((id, idx) => [id, idx]));
    setProperties((prev) =>
      prev
        .map((p) => (orderMap.has(p.id) ? { ...p, sort_order: orderMap.get(p.id)! } : p))
        .sort((a, b) => a.sort_order - b.sort_order)
    );
    await Promise.all(
      orderedIds.map((id, idx) =>
        supabase.from('properties').update({ sort_order: idx }).eq('id', id)
      )
    );
  }, []);

  const applyNotionImport = useCallback(
    async (preview: NotionImportPreview) => {
      // 1. Add missing options first
      for (const opt of preview.newOptions) {
        await addOption({ property: opt.property, name: opt.name });
      }

      // 2. Insert new dramas (additive, assign rank at bottom if Finished/rated)
      if (preview.toAdd.length > 0) {
        let maxRank = dramas.reduce(
          (m, d) => (d.rank_position !== null && d.rank_position > m ? d.rank_position : m),
          0
        );
        const rowsToInsert = preview.toAdd.map((d) => {
          const shouldRank = d.watch_status === 'Finished' || d.rating !== null;
          const rank_position = shouldRank ? (maxRank += 1000) : null;
          return { ...d, rank_position };
        });
        const { error: insErr } = await supabase.from('dramas').insert(rowsToInsert);
        if (insErr) throw insErr;
      }

      // 3. Apply updates to matched existing dramas
      for (const u of preview.toUpdate) {
        const { error: upErr } = await supabase
          .from('dramas')
          .update(u.patch)
          .eq('id', u.existingId);
        if (upErr) throw upErr;
      }

      await refresh();
    },
    [addOption, dramas, refresh]
  );

  const restoreBackup = useCallback(
    async (payload: FullBackupPayload, imageFiles: Map<string, Blob>) => {
      if (payload.options?.length) {
        const { error: optErr } = await supabase
          .from('options')
          .upsert(payload.options, { onConflict: 'property,name' });
        if (optErr) throw optErr;
      }

      if (payload.properties?.length) {
        const { error: propErr } = await supabase
          .from('properties')
          .upsert(payload.properties, { onConflict: 'key' });
        if (propErr) throw propErr;
      }

      if (payload.views?.length) {
        const { error: viewErr } = await supabase
          .from('views')
          .upsert(payload.views, { onConflict: 'id' });
        if (viewErr) throw viewErr;
      }

      // Re-upload bundled images if present in ZIP
      const uploadedCoverMap = new Map<string, { coverUrl: string; thumbUrl: string }>();
      let restoredBanner = payload.settings?.banner || null;

      for (const [filename, blob] of imageFiles.entries()) {
        const ext = filename.split('.').pop()?.toLowerCase() || 'jpg';
        const stem = filename.replace(/\.[^.]+$/, '');
        const fileObj = new File([blob], filename, { type: blob.type || `image/${ext}` });
        if (stem === 'banner') {
          const url = await uploadBannerImage(fileObj);
          restoredBanner = { url, positionY: restoredBanner?.positionY ?? 50 };
        } else {
          const uploaded = await uploadDramaCover(stem, fileObj);
          uploadedCoverMap.set(stem, uploaded);
        }
      }

      if (restoredBanner) {
        await updateBanner(restoredBanner);
      }

      if (payload.dramas?.length) {
        const dramasToUpsert = payload.dramas.map((d) => {
          const img = uploadedCoverMap.get(d.id);
          return img
            ? { ...d, cover_path: img.coverUrl, cover_thumb_path: img.thumbUrl }
            : d;
        });
        const { error: dramaErr } = await supabase
          .from('dramas')
          .upsert(dramasToUpsert, { onConflict: 'id' });
        if (dramaErr) throw dramaErr;
      }

      await refresh();
    },
    [refresh, updateBanner]
  );

  return (
    <DramaStoreContext.Provider
      value={{
        dramas,
        options,
        properties,
        views,
        banner,
        loading,
        offlineFallback,
        error,
        optionsMap,
        optionsByProperty,
        propertyMap,
        rankNumberMap,
        refresh,
        createDrama,
        updateDrama,
        deleteDrama,
        reorderDramaRank,
        updateViewConfig,
        createView,
        renameView,
        duplicateView,
        deleteView,
        updateBanner,
        addOption,
        renameOption,
        recolorOption,
        reorderOptions,
        deleteOption,
        addProperty,
        renameProperty,
        deleteProperty,
        reorderProperties,
        applyNotionImport,
        restoreBackup,
      }}
    >
      {children}
    </DramaStoreContext.Provider>
  );
}

export function useDramaStore(): DramaStoreValue {
  const ctx = useContext(DramaStoreContext);
  if (!ctx) throw new Error('useDramaStore must be used inside DramaStoreProvider');
  return ctx;
}
