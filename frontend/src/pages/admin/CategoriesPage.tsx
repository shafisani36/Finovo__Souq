import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronRight, ChevronsDownUp, ChevronsUpDown, EyeOff, FolderTree, Layers, Pencil, Plus, Radio, Search, Tag, Trash2 } from 'lucide-react';
import { getErrorMessage } from '../../api/errors';
import { CategoryForm } from '../../components/admin/CategoryForm';
import { PageHeader } from '../../components/dashboard/PageHeader';
import { CategoryIcon } from '../../components/listings/CategoryIcon';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { MiniStat } from '../../components/ui/MiniStat';
import { Modal } from '../../components/ui/Modal';
import { Panel } from '../../components/ui/Panel';
import { EmptyState, ErrorState, SkeletonBlock } from '../../components/ui/States';
import { useToast } from '../../components/ui/toast-context';
import { useAsync } from '../../hooks/useAsync';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { adminService } from '../../services/admin.service';
import type { AdminCategory, CategoryPayload } from '../../types';
import { formatNumber } from '../../utils/format';
import { t, tn } from '../../i18n';

const MAX_DEPTH = 4;

/** Own and inherited details together; a detail the category overrides counts once */
const detailCount = (c: AdminCategory) => {
  const count = new Set([...c.inheritedFields, ...c.fields].map((f) => f.fieldKey)).size;
  return tn(count, '{count} detail', '{count} details');
};

type Editing = { category: AdminCategory | null; parentId: string | null } | null;

/** Category tree manager: add, edit, move, reorder, hide and delete categories */
export function CategoriesPage() {
  useDocumentTitle(t('Categories'));
  const toast = useToast();
  const tree = useAsync(() => adminService.categories(), []);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<Editing>(null);
  const [deleting, setDeleting] = useState<AdminCategory | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const categories = useMemo(() => tree.data ?? [], [tree.data]);
  const siblingsOf = (c: AdminCategory) => categories.filter((s) => s.parentId === c.parentId);
  const q = query.trim().toLowerCase();
  // While searching: the matches and the categories above them. Otherwise: rows whose parents are all open
  const matchIds = useMemo(() => {
    if (!q) return null;
    const ids = new Set<string>();
    for (const c of categories) if (c.name.toLowerCase().includes(q) || c.slug.includes(q) || c.nameAr?.includes(query.trim())) c.path.forEach((id) => ids.add(id));
    return ids;
  }, [categories, q, query]);
  const visible = matchIds ? categories.filter((c) => matchIds.has(c.id)) : categories.filter((c) => !c.path.slice(0, -1).some((id) => collapsed.has(id)));
  const parents = categories.filter((c) => !c.isLeaf);
  const stats = {
    top: categories.filter((c) => c.depth === 0).length,
    final: categories.filter((c) => c.isLeaf).length,
    live: categories.filter((c) => c.depth === 0).reduce((sum, c) => sum + c.liveListings, 0),
    hidden: categories.filter((c) => !c.isActive).length,
  };

  const toggle = (id: string) =>
    setCollapsed((set) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const run = async (id: string, action: () => Promise<void>, success: string) => {
    setBusyId(id);
    try {
      await action();
      toast.show({ title: success });
      tree.reload();
    } catch (error) {
      toast.show({ title: t('Could not save'), message: getErrorMessage(error), tone: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  const move = (c: AdminCategory, by: number) => {
    const ids = siblingsOf(c).map((s) => s.id);
    const index = ids.indexOf(c.id);
    [ids[index], ids[index + by]] = [ids[index + by], ids[index]];
    void run(c.id, () => adminService.reorderCategories(c.parentId, ids), 'Order saved');
  };

  const save = async (payload: CategoryPayload) => {
    if (!editing) return;
    if (editing.category) await adminService.updateCategory(editing.category.id, payload);
    else await adminService.createCategory(payload);
    toast.show({ title: editing.category ? t('Category saved') : t('Category created'), message: payload.name });
    setEditing(null);
    tree.reload();
  };

  const canAddChild = (c: AdminCategory) => c.depth < MAX_DEPTH - 1 && c.directListings === 0;

  return (
    <>
      <PageHeader
        title={t('Categories')}
        subtitle={t('Build the category tree up to {mAX_DEPTH} levels deep. Ads can only be posted in a final category (one without subcategories).', {
          mAX_DEPTH: MAX_DEPTH,
        })}
        actions={
          <Button variant="primary" icon={<Plus size={16} />} onClick={() => setEditing({ category: null, parentId: null })}>
            {t('Add category')}
          </Button>
        }
      />

      <div className="page-stack">
        <div className="mini-stats">
          <MiniStat icon={<FolderTree size={20} />} label={t('Main categories')} value={formatNumber(stats.top)} />
          <MiniStat icon={<Tag size={20} />} tone="info" label={t('Final categories')} value={formatNumber(stats.final)} hint={t('Where ads can be posted')} />
          <MiniStat icon={<Radio size={20} />} tone="success" label={t('Live ads')} value={formatNumber(stats.live)} />
          <MiniStat icon={<EyeOff size={20} />} tone="warning" label={t('Hidden categories')} value={formatNumber(stats.hidden)} />
        </div>

        <Panel
          title={t('Category tree')}
          subtitle={t('Use the arrows to change the order inside a group.')}
          flush
          actions={
            <>
              <label className="panel-search">
                <Search size={16} aria-hidden="true" />
                <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Find a category')} aria-label={t('Find a category')} />
              </label>
              <button type="button" className="icon-btn icon-btn--sm" onClick={() => setCollapsed(new Set())} disabled={Boolean(q)} aria-label={t('Expand all')} title={t('Expand all')}>
                <ChevronsUpDown size={16} />
              </button>
              <button
                type="button"
                className="icon-btn icon-btn--sm"
                onClick={() => setCollapsed(new Set(parents.map((c) => c.id)))}
                disabled={Boolean(q)}
                aria-label={t('Collapse all')}
                title={t('Collapse all')}
              >
                <ChevronsDownUp size={16} />
              </button>
            </>
          }
        >
          {tree.error ? (
            <ErrorState error={tree.error} onRetry={tree.reload} />
          ) : tree.isLoading || !tree.data ? (
            <SkeletonBlock height={420} />
          ) : categories.length === 0 ? (
            <EmptyState icon={<FolderTree size={26} />} title={t('No categories yet')} text={t('Add the first top-level category to start.')} />
          ) : visible.length === 0 ? (
            <EmptyState icon={<Layers size={26} />} title={t('No matches')} text={t('Try another name.')} />
          ) : (
            <ul className="category-tree" role="tree" aria-label={t('Categories')}>
              {visible.map((c) => {
                const siblings = siblingsOf(c);
                const position = siblings.findIndex((s) => s.id === c.id);
                const isCollapsed = !matchIds && collapsed.has(c.id);
                return (
                  <li
                    key={c.id}
                    role="treeitem"
                    aria-level={c.depth + 1}
                    aria-expanded={c.isLeaf ? undefined : !isCollapsed}
                    className={`category-row category-row--depth-${c.depth}${c.isVisible ? '' : ' is-hidden'}${matchIds && c.name.toLowerCase().includes(q) ? ' is-match' : ''}`}
                    style={{ paddingInlineStart: `calc(${c.depth} * 28px + 24px)`, ['--guide' as string]: `calc(${c.depth} * 28px + 8px)` }}
                  >
                    {c.isLeaf ? (
                      <span className="category-row__toggle" aria-hidden="true" />
                    ) : (
                      <button
                        type="button"
                        className={`category-row__toggle${isCollapsed ? '' : ' is-open'}`}
                        onClick={() => toggle(c.id)}
                        disabled={Boolean(matchIds)}
                        aria-label={
                          isCollapsed
                            ? t('Show subcategories of {name}', {
                                name: c.name,
                              })
                            : t('Hide subcategories of {name}', {
                                name: c.name,
                              })
                        }
                      >
                        <ChevronRight size={16} />
                      </button>
                    )}
                    <span className="category-row__icon">
                      <CategoryIcon icon={c.effectiveIcon} size={17} />
                    </span>
                    <span className="category-row__main">
                      <strong>
                        {c.name}
                        {c.nameAr && (
                          <span className="category-row__ar" lang="ar" dir="rtl">
                            {c.nameAr}
                          </span>
                        )}
                      </strong>
                      <span className="category-row__meta">
                        /{c.slug} · {c.isLeaf ? detailCount(c) : tn(c.childCount, '{count} subcategory', '{count} subcategories')}
                      </span>
                    </span>
                    <span className="category-row__badges">
                      {!c.isActive && (
                        <Badge tone="warning" icon={<EyeOff size={12} />}>
                          {t('Hidden')}
                        </Badge>
                      )}
                      {c.isLeaf && <Badge tone="neutral">{t('Final')}</Badge>}
                      <span className={`category-row__count tabular${c.liveListings ? '' : ' is-zero'}`}>
                        <Radio size={12} aria-hidden="true" />
                        {formatNumber(c.liveListings)} {t('live')}
                      </span>
                    </span>
                    <span className="category-row__actions">
                      <button
                        type="button"
                        className="icon-btn icon-btn--sm"
                        onClick={() => move(c, -1)}
                        disabled={position === 0 || busyId !== null}
                        aria-label={t('Move {name} up', {
                          name: c.name,
                        })}
                      >
                        <ArrowUp size={15} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn icon-btn--sm"
                        onClick={() => move(c, 1)}
                        disabled={position === siblings.length - 1 || busyId !== null}
                        aria-label={t('Move {name} down', {
                          name: c.name,
                        })}
                      >
                        <ArrowDown size={15} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn icon-btn--sm"
                        onClick={() => setEditing({ category: null, parentId: c.id })}
                        disabled={!canAddChild(c)}
                        aria-label={t('Add a subcategory to {name}', {
                          name: c.name,
                        })}
                        title={canAddChild(c) ? t('Add subcategory') : c.directListings ? t('This category holds ads, so it cannot get subcategories') : t('Maximum depth reached')}
                      >
                        <Plus size={15} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn icon-btn--sm"
                        onClick={() => setEditing({ category: c, parentId: c.parentId })}
                        aria-label={t('Edit {name}', {
                          name: c.name,
                        })}
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn icon-btn--sm"
                        onClick={() => setDeleting(c)}
                        disabled={!c.isLeaf || c.directListings > 0}
                        aria-label={t('Delete {name}', {
                          name: c.name,
                        })}
                        title={!c.isLeaf ? t('Delete its subcategories first') : c.directListings ? t('Has ads: hide it instead') : t('Delete')}
                      >
                        <Trash2 size={15} />
                      </button>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>

      <Modal
        open={Boolean(editing)}
        title={
          editing?.category
            ? t('Edit {name}', {
                name: editing.category.name,
              })
            : editing?.parentId
              ? t('New subcategory in {name}', {
                  name: categories.find((c) => c.id === editing.parentId)?.name ?? '',
                })
              : t('New category')
        }
        onClose={() => setEditing(null)}
        maxWidth={760}
      >
        {editing && (
          <CategoryForm
            key={editing.category?.id ?? `new-${editing.parentId}`}
            categories={categories}
            category={editing.category}
            defaultParentId={editing.parentId}
            onSubmit={save}
            onCancel={() => setEditing(null)}
          />
        )}
      </Modal>

      <Modal
        open={Boolean(deleting)}
        title={t('Delete {name}?', {
          name: deleting?.name,
        })}
        description={t('This cannot be undone. Categories with ads cannot be deleted; hide them instead.')}
        onClose={() => setDeleting(null)}
        footer={
          <>
            <Button onClick={() => setDeleting(null)}>{t('Cancel')}</Button>
            <Button
              variant="danger"
              isLoading={busyId === deleting?.id}
              onClick={() => {
                if (!deleting) return;
                const target = deleting;
                setDeleting(null);
                void run(target.id, () => adminService.deleteCategory(target.id), 'Category deleted');
              }}
            >
              {t('Delete category')}
            </Button>
          </>
        }
      >
        <p className="text-muted">{t('Only categories without subcategories and without any ads can be deleted.')}</p>
      </Modal>
    </>
  );
}
