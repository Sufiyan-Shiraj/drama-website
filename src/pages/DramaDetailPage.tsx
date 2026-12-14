import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { AddPropertyModal } from '../components/AddPropertyModal';
import { DramaDetailContent } from '../components/DramaDetailContent';
import { ManageOptionsModal } from '../components/ManageOptionsModal';
import { useAuth } from '../hooks/useAuth';
import { useDramaStore } from '../hooks/useDramaStore';
import { useTheme } from '../hooks/useTheme';

export function DramaDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { isOwner } = useAuth();
  const {
    dramas,
    properties,
    optionsMap,
    optionsByProperty,
    rankNumberMap,
    loading,
    updateDrama,
    deleteDrama,
    addOption,
    renameOption,
    recolorOption,
    reorderOptions,
    deleteOption,
    addProperty,
    renameProperty,
    deleteProperty,
    reorderProperties,
  } = useDramaStore();

  useTheme();
  const [manageOptionsProp, setManageOptionsProp] = useState<string | null>(null);
  const [addPropOpen, setAddPropOpen] = useState(false);

  const drama = dramas.find((d) => d.id === id) || null;

  return (
    <div className="theme-canvas min-h-screen">
      <div
        style={{
          backgroundColor: 'var(--surface-solid)',
          borderColor: 'var(--divider)',
          paddingTop: 'calc(var(--safe-top) + 0.75rem)',
        }}
        className="sticky top-0 z-20 border-b px-4 pb-3 sm:px-8"
      >
        <div className="mx-auto flex max-w-4xl items-center justify-between">
          <Link
            to="/"
            style={{ color: 'var(--text-primary)' }}
            className="inline-flex min-h-[34px] items-center gap-2 text-xs font-semibold uppercase tracking-wider hover:opacity-80"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Drama Ranking</span>
          </Link>
        </div>
      </div>

      <main
        style={{ paddingBottom: 'calc(var(--safe-bottom) + 2rem)' }}
        className="mx-auto max-w-4xl px-4 pt-6 sm:px-8"
      >
        {loading ? (
          <div style={{ backgroundColor: 'var(--surface-hover)' }} className="h-96 animate-pulse rounded-xl" />
        ) : !drama ? (
          <div className="py-20 text-center">
            <h1 className="font-display text-2xl font-bold">Drama not found</h1>
            <Link
              to="/"
              style={{ color: 'var(--accent)' }}
              className="mt-3 inline-block text-sm underline"
            >
              Return home
            </Link>
          </div>
        ) : (
          <div
            style={{
              backgroundColor: 'var(--surface-elevated)',
              borderColor: 'var(--divider)',
            }}
            className="overflow-hidden rounded-xl border shadow-xl"
          >
            <DramaDetailContent
              drama={drama}
              rankNumber={rankNumberMap.get(drama.id)}
              properties={properties}
              optionsMap={optionsMap}
              optionsByProperty={optionsByProperty}
              isOwner={isOwner}
              onUpdateDrama={updateDrama}
              onDeleteDrama={deleteDrama}
              onCreateOption={(property, name) => addOption({ property, name })}
              onOpenManageOptions={(key) => setManageOptionsProp(key)}
              onOpenAddProperty={() => setAddPropOpen(true)}
              onDeleted={() => navigate('/')}
            />
          </div>
        )}
      </main>

      {isOwner && manageOptionsProp ? (
        <ManageOptionsModal
          initialPropertyKey={manageOptionsProp}
          properties={properties}
          optionsByProperty={optionsByProperty}
          dramas={dramas}
          onAddOption={addOption}
          onRenameOption={renameOption}
          onRecolorOption={recolorOption}
          onReorderOptions={reorderOptions}
          onDeleteOption={deleteOption}
          onClose={() => setManageOptionsProp(null)}
        />
      ) : null}

      {isOwner && addPropOpen ? (
        <AddPropertyModal
          properties={properties}
          onAddProperty={addProperty}
          onRenameProperty={renameProperty}
          onDeleteProperty={deleteProperty}
          onReorderProperties={reorderProperties}
          onClose={() => setAddPropOpen(false)}
        />
      ) : null}
    </div>
  );
}
