export type NotionColor =
  | 'default'
  | 'gray'
  | 'brown'
  | 'orange'
  | 'yellow'
  | 'green'
  | 'blue'
  | 'purple'
  | 'pink'
  | 'red';

export type PropertyType =
  | 'text'
  | 'number'
  | 'select'
  | 'multi-select'
  | 'date'
  | 'checkbox'
  | 'url'
  | 'status';

export interface TipTapNode {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: Array<{ type: string; attrs?: Record<string, unknown> }>;
  content?: TipTapNode[];
}

export type TipTapDoc = {
  type: 'doc';
  content: TipTapNode[];
};

export interface Drama {
  id: string;
  title: string;
  type: string | null;
  rating: number | null;
  genres: string[];
  tags: string[];
  cast: string[];
  director: string;
  writer: string;
  release_date: string | null;
  total_episodes: string;
  where_to_watch: string[];
  click_to_watch: string;
  release_status: string | null;
  watch_status: string | null;
  available_in_drama_key: boolean;
  watch_order: number | null;
  note: TipTapDoc | string | null;
  cover_path: string | null;
  cover_thumb_path: string | null;
  rank_position: number | null;
  custom_fields: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface DramaOption {
  id: string;
  property: string;
  name: string;
  color: NotionColor;
  group_name: 'to-do' | 'in-progress' | 'complete' | null;
  sort_order: number;
}

export interface PropertyDef {
  id: string;
  key: string;
  label: string;
  type: PropertyType;
  is_system: boolean;
  sort_order: number;
}

export interface SortRule {
  property: string;
  direction: 'asc' | 'desc';
}

export type FilterOperator =
  | 'contains'
  | 'does_not_contain'
  | 'is'
  | 'is_not'
  | 'is_any_of'
  | 'contains_any'
  | 'contains_all'
  | 'eq'
  | 'gt'
  | 'lt'
  | 'between'
  | 'before'
  | 'after'
  | 'is_checked'
  | 'is_not_checked'
  | 'is_empty'
  | 'is_not_empty';

export interface FilterRule {
  id: string;
  property: string;
  operator: FilterOperator;
  value?: unknown;
  valueTo?: unknown;
}

export interface FilterGroup {
  operator: 'AND' | 'OR';
  rules: Array<FilterRule | FilterGroup>;
}

export interface ViewConfig {
  groupBy?: string | null;
  collapsedGroups?: string[];
  sorts?: SortRule[];
  filters?: FilterGroup;
  cardSize?: 'small' | 'medium' | 'large';
  imageFit?: 'cover' | 'contain';
  showRankBadge?: boolean;
  compactTags?: boolean;
  wrapCells?: boolean;
  visibleProperties?: string[];
  columnWidths?: Record<string, number>;
}

export interface SavedView {
  id: string;
  name: string;
  layout: 'gallery' | 'table';
  config: ViewConfig;
  sort_order: number;
  is_default: boolean;
}

export interface BannerSetting {
  url: string;
  positionY: number;
}
