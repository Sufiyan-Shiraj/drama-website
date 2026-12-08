import { getDramaPropertyValue } from './formatters';
import type {
  Drama,
  DramaOption,
  FilterGroup,
  FilterOperator,
  FilterRule,
  PropertyDef,
  PropertyType,
  SortRule,
} from './types';

function isEmptyValue(val: unknown): boolean {
  if (val === null || val === undefined || val === '') return true;
  if (Array.isArray(val) && val.length === 0) return true;
  return false;
}

export function isFilterGroup(node: FilterRule | FilterGroup): node is FilterGroup {
  return 'rules' in node && Array.isArray((node as FilterGroup).rules);
}

export function getOperatorsForPropertyType(
  type: PropertyType
): Array<{ id: FilterOperator; label: string }> {
  switch (type) {
    case 'number':
      return [
        { id: 'eq', label: '=' },
        { id: 'gt', label: '>' },
        { id: 'lt', label: '<' },
        { id: 'between', label: 'between' },
        { id: 'is_empty', label: 'is empty' },
        { id: 'is_not_empty', label: 'is not empty' },
      ];
    case 'select':
    case 'status':
      return [
        { id: 'is', label: 'is' },
        { id: 'is_not', label: 'is not' },
        { id: 'is_any_of', label: 'is any of' },
        { id: 'is_empty', label: 'is empty' },
        { id: 'is_not_empty', label: 'is not empty' },
      ];
    case 'multi-select':
      return [
        { id: 'contains_any', label: 'contains any' },
        { id: 'contains_all', label: 'contains all' },
        { id: 'does_not_contain', label: 'does not contain' },
        { id: 'is_empty', label: 'is empty' },
        { id: 'is_not_empty', label: 'is not empty' },
      ];
    case 'date':
      return [
        { id: 'before', label: 'before' },
        { id: 'after', label: 'after' },
        { id: 'between', label: 'between' },
        { id: 'is_empty', label: 'is empty' },
        { id: 'is_not_empty', label: 'is not empty' },
      ];
    case 'checkbox':
      return [
        { id: 'is_checked', label: 'is checked' },
        { id: 'is_not_checked', label: 'is not checked' },
      ];
    default:
      return [
        { id: 'contains', label: 'contains' },
        { id: 'does_not_contain', label: 'does not contain' },
        { id: 'is', label: 'is' },
        { id: 'is_not', label: 'is not' },
        { id: 'is_empty', label: 'is empty' },
        { id: 'is_not_empty', label: 'is not empty' },
      ];
  }
}

export function evaluateFilterRule(
  drama: Drama,
  rule: FilterRule,
  propertyMap: Map<string, PropertyDef>
): boolean {
  const val = getDramaPropertyValue(drama, rule.property);
  const propType = propertyMap.get(rule.property)?.type || 'text';
  const op = rule.operator;

  if (op === 'is_empty') return isEmptyValue(val);
  if (op === 'is_not_empty') return !isEmptyValue(val);
  if (op === 'is_checked') return Boolean(val) === true;
  if (op === 'is_not_checked') return Boolean(val) === false;

  if (propType === 'number') {
    const num = val === null || val === undefined || val === '' ? null : Number(val);
    const target =
      rule.value === undefined || rule.value === '' || rule.value === null
        ? null
        : Number(rule.value);
    const targetTo =
      rule.valueTo === undefined || rule.valueTo === '' || rule.valueTo === null
        ? null
        : Number(rule.valueTo);
    if (target === null || Number.isNaN(target)) return true; // Incomplete filter doesn't hide rows
    if (num === null || Number.isNaN(num)) return false;

    if (op === 'eq') return num === target;
    if (op === 'gt') return num > target;
    if (op === 'lt') return num < target;
    if (op === 'between') {
      if (targetTo === null || Number.isNaN(targetTo)) return num >= target;
      const min = Math.min(target, targetTo);
      const max = Math.max(target, targetTo);
      return num >= min && num <= max;
    }
  }

  if (propType === 'date') {
    const str = typeof val === 'string' ? val : '';
    const d1 = typeof rule.value === 'string' ? rule.value : '';
    const d2 = typeof rule.valueTo === 'string' ? rule.valueTo : '';
    if (!d1) return true;
    if (!str) return false;
    if (op === 'before') return str < d1;
    if (op === 'after') return str > d1;
    if (op === 'between') {
      if (!d2) return str >= d1;
      const min = d1 <= d2 ? d1 : d2;
      const max = d1 <= d2 ? d2 : d1;
      return str >= min && str <= max;
    }
  }

  if (propType === 'multi-select' || Array.isArray(val)) {
    const arr = Array.isArray(val) ? val.map((v) => String(v).toLowerCase()) : [];
    const targets = Array.isArray(rule.value)
      ? rule.value.map((v) => String(v).toLowerCase())
      : rule.value
        ? [String(rule.value).toLowerCase()]
        : [];
    if (targets.length === 0) return true;
    if (op === 'contains_any') return targets.some((t) => arr.includes(t));
    if (op === 'contains_all') return targets.every((t) => arr.includes(t));
    if (op === 'does_not_contain') return targets.every((t) => !arr.includes(t));
  }

  if (propType === 'select' || propType === 'status') {
    const str = val ? String(val).toLowerCase() : '';
    if (op === 'is_any_of') {
      const targets = Array.isArray(rule.value)
        ? rule.value.map((v) => String(v).toLowerCase())
        : [];
      if (targets.length === 0) return true;
      return targets.includes(str);
    }
    const target = rule.value ? String(rule.value).toLowerCase() : '';
    if (!target) return true;
    if (op === 'is') return str === target;
    if (op === 'is_not') return str !== target;
  }

  const strVal = val ? String(val).toLowerCase() : '';
  const targetStr = rule.value ? String(rule.value).toLowerCase() : '';
  if (!targetStr) return true;

  if (op === 'contains') return strVal.includes(targetStr);
  if (op === 'does_not_contain') return !strVal.includes(targetStr);
  if (op === 'is') return strVal === targetStr;
  if (op === 'is_not') return strVal !== targetStr;

  return true;
}

export function evaluateFilterGroup(
  drama: Drama,
  group: FilterGroup,
  propertyMap: Map<string, PropertyDef>
): boolean {
  if (!group.rules || group.rules.length === 0) return true;
  if (group.operator === 'OR') {
    return group.rules.some((item) =>
      isFilterGroup(item)
        ? evaluateFilterGroup(drama, item, propertyMap)
        : evaluateFilterRule(drama, item, propertyMap)
    );
  }
  return group.rules.every((item) =>
    isFilterGroup(item)
      ? evaluateFilterGroup(drama, item, propertyMap)
      : evaluateFilterRule(drama, item, propertyMap)
  );
}

export function filterDramas(
  dramas: Drama[],
  filterGroup: FilterGroup | undefined,
  propertyMap: Map<string, PropertyDef>
): Drama[] {
  if (!filterGroup || !filterGroup.rules || filterGroup.rules.length === 0) {
    return dramas;
  }
  return dramas.filter((d) => evaluateFilterGroup(d, filterGroup, propertyMap));
}

export function countActiveFilterRules(group?: FilterGroup): number {
  if (!group?.rules) return 0;
  return group.rules.reduce(
    (sum, item) => sum + (isFilterGroup(item) ? countActiveFilterRules(item) : 1),
    0
  );
}

function compareValues(a: unknown, b: unknown, direction: 'asc' | 'desc'): number {
  const aEmpty = a === null || a === undefined || a === '' || (Array.isArray(a) && a.length === 0);
  const bEmpty = b === null || b === undefined || b === '' || (Array.isArray(b) && b.length === 0);
  if (aEmpty && bEmpty) return 0;
  if (aEmpty) return 1;
  if (bEmpty) return -1;

  let cmp = 0;
  if (typeof a === 'number' && typeof b === 'number') {
    cmp = a - b;
  } else if (typeof a === 'boolean' && typeof b === 'boolean') {
    cmp = Number(a) - Number(b);
  } else {
    const strA = Array.isArray(a) ? a.join(', ') : String(a);
    const strB = Array.isArray(b) ? b.join(', ') : String(b);
    cmp = strA.localeCompare(strB, undefined, { numeric: true, sensitivity: 'base' });
  }

  return direction === 'asc' ? cmp : -cmp;
}

export function sortDramas(dramas: Drama[], sorts: SortRule[] = []): Drama[] {
  if (!sorts.length) return dramas;
  return [...dramas].sort((a, b) => {
    for (const sort of sorts) {
      const valA = getDramaPropertyValue(a, sort.property);
      const valB = getDramaPropertyValue(b, sort.property);
      const cmp = compareValues(valA, valB, sort.direction);
      if (cmp !== 0) return cmp;
    }
    return a.title.localeCompare(b.title);
  });
}

export interface DramaGroup {
  key: string;
  label: string;
  option?: DramaOption;
  items: Drama[];
}

export function groupDramas(
  dramas: Drama[],
  groupBy: string | null | undefined,
  optionsByProperty: Map<string, DramaOption[]>,
  propertyDef?: PropertyDef
): DramaGroup[] {
  if (!groupBy) {
    return [{ key: '__all__', label: 'All Dramas', items: dramas }];
  }

  const buckets = new Map<string, Drama[]>();
  const addToBucket = (key: string, d: Drama) => {
    const arr = buckets.get(key);
    if (arr) arr.push(d);
    else buckets.set(key, [d]);
  };

  for (const drama of dramas) {
    const val = getDramaPropertyValue(drama, groupBy);
    if (propertyDef?.type === 'checkbox' || typeof val === 'boolean') {
      addToBucket(val ? 'Checked' : 'Unchecked', drama);
    } else if (Array.isArray(val)) {
      if (val.length === 0) addToBucket('__none__', drama);
      else val.forEach((v) => addToBucket(String(v), drama));
    } else if (val === null || val === undefined || val === '') {
      addToBucket('__none__', drama);
    } else {
      addToBucket(String(val), drama);
    }
  }

  const definedOptions = optionsByProperty.get(groupBy) || [];
  const optionMap = new Map(definedOptions.map((o) => [o.name, o]));
  const result: DramaGroup[] = [];

  const orderedKeys =
    groupBy === 'watchStatus'
      ? ['Finished', 'In Progress', 'Not Started', 'Dropped']
      : definedOptions.map((o) => o.name);

  const seen = new Set<string>();
  for (const key of orderedKeys) {
    const items = buckets.get(key);
    if (items && items.length > 0) {
      seen.add(key);
      result.push({
        key,
        label: key,
        option: optionMap.get(key),
        items,
      });
    }
  }

  for (const [key, items] of buckets.entries()) {
    if (!seen.has(key) && key !== '__none__') {
      result.push({
        key,
        label: key,
        option: optionMap.get(key),
        items,
      });
    }
  }

  const noneItems = buckets.get('__none__');
  if (noneItems && noneItems.length > 0) {
    result.push({
      key: '__none__',
      label: `No ${propertyDef?.label || groupBy}`,
      items: noneItems,
    });
  }

  return result;
}

export function searchDramas(dramas: Drama[], query: string): Drama[] {
  const q = query.trim().toLowerCase();
  if (!q) return dramas;
  return dramas.filter((d) => {
    const customVals = Object.entries(d.custom_fields || {})
      .filter(([k]) => !k.startsWith('__'))
      .map(([, v]) => (Array.isArray(v) ? v.join(' ') : String(v ?? '')));
    const fields = [
      d.title,
      d.type || '',
      d.director,
      d.writer,
      d.total_episodes,
      d.release_status || '',
      d.watch_status || '',
      ...d.genres,
      ...d.tags,
      ...d.cast,
      ...d.where_to_watch,
      String(getDramaPropertyValue(d, 'note') || ''),
      ...customVals,
    ];
    return fields.some((f) => f.toLowerCase().includes(q));
  });
}
