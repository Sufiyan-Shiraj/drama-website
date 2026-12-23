import { ArrowDown, ArrowUp, Plus, Trash2, X } from 'lucide-react';
import type {
  DramaOption,
  FilterGroup,
  FilterOperator,
  FilterRule,
  PropertyDef,
  SortRule,
} from '../lib/types';
import { getOperatorsForPropertyType, isFilterGroup } from '../lib/viewEngine';

export function SortPopover({
  sorts,
  properties,
  onChange,
  onClose,
}: {
  sorts: SortRule[];
  properties: PropertyDef[];
  onChange: (next: SortRule[]) => void;
  onClose: () => void;
}) {
  const sortableProps: Array<{ key: string; label: string }> = [
    { key: 'rank_position', label: 'Rank Position' },
    ...properties.map((p) => ({ key: p.key, label: p.label })),
  ];

  function addSort() {
    const used = new Set(sorts.map((s) => s.property));
    const nextProp = sortableProps.find((p) => !used.has(p.key)) || sortableProps[0];
    onChange([...sorts, { property: nextProp.key, direction: 'asc' }]);
  }

  function updateRule(idx: number, patch: Partial<SortRule>) {
    onChange(sorts.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  }

  function removeRule(idx: number) {
    onChange(sorts.filter((_, i) => i !== idx));
  }

  function moveRule(idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= sorts.length) return;
    const next = [...sorts];
    [next[idx], next[target]] = [next[target], next[idx]];
    onChange(next);
  }

  return (
    <div
      style={{
        backgroundColor: 'var(--surface-elevated)',
        borderColor: 'var(--divider-strong)',
        color: 'var(--text-primary)',
      }}
      className="animate-popover fixed inset-x-3 bottom-[calc(var(--safe-bottom)+0.75rem)] z-50 max-h-[75dvh] overflow-y-auto rounded-2xl border p-4 shadow-2xl md:absolute md:inset-x-auto md:bottom-auto md:right-0 md:top-full md:mt-2 md:max-h-none md:w-80 md:p-3.5"
    >
      <div className="mb-2.5 flex items-center justify-between">
        <span
          style={{ color: 'var(--accent)' }}
          className="font-mono-num text-[11px] font-semibold uppercase tracking-wider"
        >
          Multi-level Sort
        </span>
        <button type="button" onClick={onClose} style={{ color: 'var(--text-muted)' }}>
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="space-y-2">
        {sorts.length === 0 ? (
          <p style={{ color: 'var(--text-muted)' }} className="text-xs">
            No sort rules applied.
          </p>
        ) : (
          sorts.map((rule, idx) => (
            <div key={idx} className="flex items-center gap-1.5">
              <select
                value={rule.property}
                onChange={(e) => updateRule(idx, { property: e.target.value })}
                style={{
                  borderColor: 'var(--divider-strong)',
                  backgroundColor: 'var(--surface-solid)',
                  color: 'var(--text-primary)',
                }}
                className="min-w-0 flex-1 rounded-lg border px-2 py-1.5 text-xs"
              >
                {sortableProps.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
              </select>

              <select
                value={rule.direction}
                onChange={(e) =>
                  updateRule(idx, { direction: e.target.value as 'asc' | 'desc' })
                }
                style={{
                  borderColor: 'var(--divider-strong)',
                  backgroundColor: 'var(--surface-solid)',
                  color: 'var(--text-primary)',
                }}
                className="rounded-lg border px-2 py-1.5 text-xs"
              >
                <option value="asc">Asc</option>
                <option value="desc">Desc</option>
              </select>

              <button
                type="button"
                disabled={idx === 0}
                onClick={() => moveRule(idx, -1)}
                style={{ color: 'var(--text-muted)' }}
                className="p-1 disabled:opacity-25"
              >
                <ArrowUp className="h-3 w-3" />
              </button>
              <button
                type="button"
                disabled={idx === sorts.length - 1}
                onClick={() => moveRule(idx, 1)}
                style={{ color: 'var(--text-muted)' }}
                className="p-1 disabled:opacity-25"
              >
                <ArrowDown className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => removeRule(idx)}
                style={{ color: 'var(--danger-fg)' }}
                className="p-1 hover:opacity-75"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))
        )}
      </div>

      <div className="mt-3 flex items-center justify-between">
        <button
          type="button"
          onClick={addSort}
          style={{ color: 'var(--accent)' }}
          className="inline-flex items-center gap-1 text-xs font-medium hover:underline"
        >
          <Plus className="h-3.5 w-3.5" />
          Add sort
        </button>
        {sorts.length > 0 ? (
          <button
            type="button"
            onClick={() => onChange([])}
            style={{ color: 'var(--text-muted)' }}
            className="text-xs hover:underline"
          >
            Reset
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function GroupPopover({
  groupBy,
  properties,
  onChange,
  onClose,
}: {
  groupBy: string | null | undefined;
  properties: PropertyDef[];
  onChange: (next: string | null) => void;
  onClose: () => void;
}) {
  const groupableProps = properties.filter(
    (p) =>
      p.type === 'select' ||
      p.type === 'multi-select' ||
      p.type === 'status' ||
      p.type === 'checkbox'
  );

  return (
    <div
      style={{
        backgroundColor: 'var(--surface-elevated)',
        borderColor: 'var(--divider-strong)',
        color: 'var(--text-primary)',
      }}
      className="animate-popover fixed inset-x-3 bottom-[calc(var(--safe-bottom)+0.75rem)] z-50 max-h-[75dvh] overflow-y-auto rounded-2xl border p-4 shadow-2xl md:absolute md:inset-x-auto md:bottom-auto md:right-0 md:top-full md:mt-2 md:max-h-none md:w-60 md:p-3"
    >
      <div className="mb-2 flex items-center justify-between">
        <span
          style={{ color: 'var(--accent)' }}
          className="font-mono-num text-[11px] font-semibold uppercase tracking-wider"
        >
          Group by
        </span>
        <button type="button" onClick={onClose} style={{ color: 'var(--text-muted)' }}>
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="max-h-64 space-y-1 overflow-y-auto">
        <button
          type="button"
          onClick={() => {
            onChange(null);
            onClose();
          }}
          style={
            !groupBy
              ? { backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }
              : { color: 'var(--text-secondary)' }
          }
          className="w-full rounded-lg px-2.5 py-1.5 text-left text-xs font-medium"
        >
          None (Ungrouped)
        </button>
        {groupableProps.map((prop) => {
          const active = groupBy === prop.key;
          return (
            <button
              key={prop.key}
              type="button"
              onClick={() => {
                onChange(prop.key);
                onClose();
              }}
              style={
                active
                  ? { backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }
                  : { color: 'var(--text-secondary)' }
              }
              className="row-hover-tint w-full rounded-lg px-2.5 py-1.5 text-left text-xs font-medium"
            >
              {prop.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function makeDefaultRule(properties: PropertyDef[]): FilterRule {
  const defaultProp = properties.find((p) => p.key === 'type') || properties[0];
  const ops = getOperatorsForPropertyType(defaultProp.type);
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    property: defaultProp.key,
    operator: ops[0].id,
    value: defaultProp.type === 'multi-select' ? [] : '',
  };
}

function FilterRuleRow({
  rule,
  properties,
  optionsByProperty,
  onChange,
  onRemove,
}: {
  rule: FilterRule;
  properties: PropertyDef[];
  optionsByProperty: Map<string, DramaOption[]>;
  onChange: (next: FilterRule) => void;
  onRemove: () => void;
}) {
  const prop = properties.find((p) => p.key === rule.property) || properties[0];
  const ops = getOperatorsForPropertyType(prop.type);
  const noValueOps: FilterOperator[] = [
    'is_empty',
    'is_not_empty',
    'is_checked',
    'is_not_checked',
  ];
  const needsValue = !noValueOps.includes(rule.operator);
  const propOptions = optionsByProperty.get(prop.key) || [];

  function handlePropertyChange(newKey: string) {
    const nextProp = properties.find((p) => p.key === newKey) || properties[0];
    const nextOps = getOperatorsForPropertyType(nextProp.type);
    onChange({
      ...rule,
      property: newKey,
      operator: nextOps[0].id,
      value: nextProp.type === 'multi-select' ? [] : '',
      valueTo: undefined,
    });
  }

  function toggleMultiOption(name: string) {
    const arr = Array.isArray(rule.value) ? rule.value.map(String) : [];
    const next = arr.includes(name) ? arr.filter((x) => x !== name) : [...arr, name];
    onChange({ ...rule, value: next });
  }

  return (
    <div
      style={{ borderColor: 'var(--divider)' }}
      className="flex flex-wrap items-center gap-1.5 rounded-xl border p-2"
    >
      <select
        value={rule.property}
        onChange={(e) => handlePropertyChange(e.target.value)}
        style={{
          borderColor: 'var(--divider-strong)',
          backgroundColor: 'var(--surface-solid)',
          color: 'var(--text-primary)',
        }}
        className="rounded-lg border px-2 py-1 text-xs"
      >
        {properties.map((p) => (
          <option key={p.key} value={p.key}>
            {p.label}
          </option>
        ))}
      </select>

      <select
        value={rule.operator}
        onChange={(e) =>
          onChange({
            ...rule,
            operator: e.target.value as FilterOperator,
            value:
              e.target.value === 'is_any_of' || prop.type === 'multi-select'
                ? Array.isArray(rule.value)
                  ? rule.value
                  : []
                : rule.value,
          })
        }
        style={{
          borderColor: 'var(--divider-strong)',
          backgroundColor: 'var(--surface-solid)',
          color: 'var(--text-primary)',
        }}
        className="rounded-lg border px-2 py-1 text-xs"
      >
        {ops.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>

      {needsValue ? (
        prop.type === 'multi-select' || rule.operator === 'is_any_of' ? (
          <div className="flex min-w-[140px] flex-1 flex-wrap gap-1">
            {propOptions.slice(0, 12).map((opt) => {
              const selected =
                Array.isArray(rule.value) && rule.value.includes(opt.name);
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => toggleMultiOption(opt.name)}
                  style={
                    selected
                      ? { backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }
                      : { borderColor: 'var(--divider)', color: 'var(--text-secondary)' }
                  }
                  className="rounded-md border px-1.5 py-0.5 text-[11px]"
                >
                  {opt.name}
                </button>
              );
            })}
            {propOptions.length > 12 ? (
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) toggleMultiOption(e.target.value);
                }}
                style={{
                  borderColor: 'var(--divider-strong)',
                  backgroundColor: 'var(--surface-solid)',
                  color: 'var(--text-primary)',
                }}
                className="rounded border px-1.5 py-0.5 text-[11px]"
              >
                <option value="">+ pick from {propOptions.length}...</option>
                {propOptions.map((o) => (
                  <option key={o.id} value={o.name}>
                    {o.name}
                  </option>
                ))}
              </select>
            ) : null}
          </div>
        ) : prop.type === 'select' || prop.type === 'status' ? (
          <select
            value={typeof rule.value === 'string' ? rule.value : ''}
            onChange={(e) => onChange({ ...rule, value: e.target.value })}
            style={{
              borderColor: 'var(--divider-strong)',
              backgroundColor: 'var(--surface-solid)',
              color: 'var(--text-primary)',
            }}
            className="min-w-[120px] flex-1 rounded-lg border px-2 py-1 text-xs"
          >
            <option value="">Select value...</option>
            {propOptions.map((o) => (
              <option key={o.id} value={o.name}>
                {o.name}
              </option>
            ))}
          </select>
        ) : prop.type === 'number' || prop.type === 'date' ? (
          <div className="flex flex-1 items-center gap-1">
            <input
              type={prop.type}
              step={prop.key === 'rating' ? '0.1' : undefined}
              value={String(rule.value ?? '')}
              onChange={(e) => onChange({ ...rule, value: e.target.value })}
              style={{
                borderColor: 'var(--divider-strong)',
                color: 'var(--text-primary)',
              }}
              className="w-24 rounded-lg border bg-transparent px-2 py-1 text-xs"
            />
            {rule.operator === 'between' ? (
              <>
                <span style={{ color: 'var(--text-muted)' }} className="text-[11px]">
                  and
                </span>
                <input
                  type={prop.type}
                  step={prop.key === 'rating' ? '0.1' : undefined}
                  value={String(rule.valueTo ?? '')}
                  onChange={(e) => onChange({ ...rule, valueTo: e.target.value })}
                  style={{
                    borderColor: 'var(--divider-strong)',
                    color: 'var(--text-primary)',
                  }}
                  className="w-24 rounded-lg border bg-transparent px-2 py-1 text-xs"
                />
              </>
            ) : null}
          </div>
        ) : (
          <input
            type="text"
            value={String(rule.value ?? '')}
            onChange={(e) => onChange({ ...rule, value: e.target.value })}
            placeholder="Value..."
            style={{
              borderColor: 'var(--divider-strong)',
              color: 'var(--text-primary)',
            }}
            className="min-w-[120px] flex-1 rounded-lg border bg-transparent px-2 py-1 text-xs focus:outline-none"
          />
        )
      ) : null}

      <button
        type="button"
        onClick={onRemove}
        style={{ color: 'var(--danger-fg)' }}
        className="ml-auto p-1 hover:opacity-75"
        title="Remove rule"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

function FilterGroupEditor({
  group,
  properties,
  optionsByProperty,
  depth = 0,
  onChange,
  onRemove,
}: {
  group: FilterGroup;
  properties: PropertyDef[];
  optionsByProperty: Map<string, DramaOption[]>;
  depth?: number;
  onChange: (next: FilterGroup) => void;
  onRemove?: () => void;
}) {
  function updateChild(idx: number, nextChild: FilterRule | FilterGroup) {
    onChange({
      ...group,
      rules: group.rules.map((r, i) => (i === idx ? nextChild : r)),
    });
  }

  function removeChild(idx: number) {
    onChange({
      ...group,
      rules: group.rules.filter((_, i) => i !== idx),
    });
  }

  return (
    <div
      style={
        depth > 0
          ? { borderColor: 'var(--divider-strong)', backgroundColor: 'var(--surface-hover)' }
          : undefined
      }
      className={depth > 0 ? 'space-y-2 rounded-xl border p-2.5' : 'space-y-2'}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1 text-xs">
          <span style={{ color: 'var(--text-muted)' }}>Match</span>
          <select
            value={group.operator}
            onChange={(e) =>
              onChange({ ...group, operator: e.target.value as 'AND' | 'OR' })
            }
            style={{
              borderColor: 'var(--divider-strong)',
              backgroundColor: 'var(--surface-solid)',
              color: 'var(--accent)',
            }}
            className="rounded-lg border px-2 py-0.5 text-xs font-semibold"
          >
            <option value="AND">ALL (AND)</option>
            <option value="OR">ANY (OR)</option>
          </select>
        </div>
        {onRemove ? (
          <button
            type="button"
            onClick={onRemove}
            style={{ color: 'var(--danger-fg)' }}
            className="text-xs hover:underline"
          >
            Remove group
          </button>
        ) : null}
      </div>

      <div className="space-y-2">
        {group.rules.map((child, idx) =>
          isFilterGroup(child) ? (
            <FilterGroupEditor
              key={idx}
              group={child}
              properties={properties}
              optionsByProperty={optionsByProperty}
              depth={depth + 1}
              onChange={(next) => updateChild(idx, next)}
              onRemove={() => removeChild(idx)}
            />
          ) : (
            <FilterRuleRow
              key={child.id || idx}
              rule={child}
              properties={properties}
              optionsByProperty={optionsByProperty}
              onChange={(next) => updateChild(idx, next)}
              onRemove={() => removeChild(idx)}
            />
          )
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <button
          type="button"
          onClick={() =>
            onChange({
              ...group,
              rules: [...group.rules, makeDefaultRule(properties)],
            })
          }
          style={{ color: 'var(--accent)' }}
          className="inline-flex items-center gap-1 text-xs font-medium hover:underline"
        >
          <Plus className="h-3.5 w-3.5" />
          Add rule
        </button>

        {depth < 2 ? (
          <button
            type="button"
            onClick={() =>
              onChange({
                ...group,
                rules: [
                  ...group.rules,
                  {
                    operator: group.operator === 'AND' ? 'OR' : 'AND',
                    rules: [makeDefaultRule(properties)],
                  },
                ],
              })
            }
            style={{ color: 'var(--text-secondary)' }}
            className="inline-flex items-center gap-1 text-xs font-medium hover:underline"
          >
            <Plus className="h-3.5 w-3.5" />
            Add {group.operator === 'AND' ? 'OR' : 'AND'} group
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function FilterPopover({
  filters,
  properties,
  optionsByProperty,
  onChange,
  onClose,
}: {
  filters: FilterGroup;
  properties: PropertyDef[];
  optionsByProperty: Map<string, DramaOption[]>;
  onChange: (next: FilterGroup) => void;
  onClose: () => void;
}) {
  return (
    <div
      style={{
        backgroundColor: 'var(--surface-elevated)',
        borderColor: 'var(--divider-strong)',
        color: 'var(--text-primary)',
      }}
      className="animate-popover fixed inset-x-3 bottom-[calc(var(--safe-bottom)+0.75rem)] z-50 rounded-2xl border p-4 shadow-2xl md:absolute md:inset-x-auto md:bottom-auto md:right-0 md:top-full md:mt-2 md:w-[30rem] md:max-w-[calc(100vw-2rem)]"
    >
      <div className="mb-3 flex items-center justify-between">
        <span
          style={{ color: 'var(--accent)' }}
          className="font-mono-num text-[11px] font-semibold uppercase tracking-wider"
        >
          Filters (AND / OR)
        </span>
        <div className="flex items-center gap-3">
          {filters.rules.length > 0 ? (
            <button
              type="button"
              onClick={() => onChange({ operator: 'AND', rules: [] })}
              style={{ color: 'var(--text-muted)' }}
              className="text-xs hover:underline"
            >
              Clear all
            </button>
          ) : null}
          <button type="button" onClick={onClose} style={{ color: 'var(--text-muted)' }}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="max-h-[60vh] overflow-y-auto pr-1">
        <FilterGroupEditor
          group={filters}
          properties={properties}
          optionsByProperty={optionsByProperty}
          onChange={onChange}
        />
      </div>
    </div>
  );
}
