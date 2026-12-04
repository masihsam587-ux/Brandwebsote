import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import { adminService, storageService } from '../../api';
import { queryClient } from '../../api/queryClient';
import type { AdminOverview, Category, InstallmentPlan, Product } from '../../api/types';
import { useToast } from '../../context/ToastContext';
import { formatPKR } from '../../utils/commerce';
import { adminProductSchema } from '../../utils/validation';
import { CALoader, CAProcessButton } from '../CALoader';
import { INPUT_BG_MD_CLS, INPUT_BG_SM_CLS, scrollRowIntoNearest } from './adminShared';

interface AdminProductsPlansSectionProps {
  adminToken: string;
  products: Product[];
  setProducts: Dispatch<SetStateAction<Product[]>>;
  categories: Category[];
  setCategories: Dispatch<SetStateAction<Category[]>>;
  plans: InstallmentPlan[];
  setPlans: Dispatch<SetStateAction<InstallmentPlan[]>>;
  onOverviewUpdate: (overview: AdminOverview) => void;
  onBusyChange: (busyLabel: string | null) => void;
}

export function AdminProductsPlansSection({
  adminToken,
  products,
  setProducts,
  categories,
  setCategories,
  plans,
  setPlans,
  onOverviewUpdate,
  onBusyChange,
}: AdminProductsPlansSectionProps) {
  const { showToast } = useToast();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [prodTitle, setProdTitle] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodCost, setProdCost] = useState('');
  const [prodCat, setProdCat] = useState(() => categories[0]?.id || '');
  const [prodDesc, setProdDesc] = useState('');
  const [prodCover, setProdCover] = useState('');
  const [prodExtra, setProdExtra] = useState('');
  const [newCatName, setNewCatName] = useState('');
  const [visibleProductsCount, setVisibleProductsCount] = useState(24);

  const [savingProduct, setSavingProduct] = useState(false);
  const [deletingProductId, setDeletingProductId] = useState<string | null>(null);
  const [confirmDeleteProductId, setConfirmDeleteProductId] = useState<string | null>(null);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [savingCategory, setSavingCategory] = useState(false);
  const [deletingCategoryId, setDeletingCategoryId] = useState<string | null>(null);
  const [confirmDeleteCategoryId, setConfirmDeleteCategoryId] = useState<string | null>(null);
  const [savingPlans, setSavingPlans] = useState(false);

  useEffect(() => {
    setProdCat((prev) =>
      prev && categories.some((c) => c.id === prev) ? prev : categories[0]?.id || ''
    );
  }, [categories]);

  const resetProductForm = () => {
    setEditingId(null);
    setProdTitle('');
    setProdPrice('');
    setProdCost('');
    setProdDesc('');
    setProdCover('');
    setProdExtra('');
  };

  const invalidateCatalogQueries = (keys: string[]) => {
    keys.forEach((key) => queryClient.invalidateQueries({ queryKey: [key] }));
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || savingProduct) return;
    const parsedProd = adminProductSchema.safeParse({
      title: prodTitle,
      price: prodPrice,
      costPrice: prodCost,
      categoryId: prodCat || categories[0]?.id,
      description: prodDesc,
    });
    if (!parsedProd.success) {
      showToast(parsedProd.error.issues[0]?.message || 'Check product details.', 'error');
      return;
    }
    setSavingProduct(true);
    onBusyChange('Saving changes...');
    try {
      const extraImages = prodExtra
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const saved = await adminService.saveProduct(adminToken, {
        id: editingId || undefined,
        title: parsedProd.data.title,
        price: parsedProd.data.price,
        costPrice: parsedProd.data.costPrice,
        categoryId: parsedProd.data.categoryId,
        description: parsedProd.data.description,
        coverImage: prodCover || undefined,
        extraImages,
      });
      setProducts((prev) =>
        editingId ? prev.map((p) => (p.id === saved.id ? saved : p)) : [saved, ...prev]
      );
      resetProductForm();
      onOverviewUpdate(await adminService.getOverview(adminToken));
      invalidateCatalogQueries(['home', 'products']);
      showToast('Product saved.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save product', 'error');
    } finally {
      setSavingProduct(false);
      onBusyChange(null);
    }
  };

  const handleUploadCover = async (file: File | undefined) => {
    if (!file || uploadingCover) return;
    setUploadingCover(true);
    onBusyChange('Uploading image...');
    try {
      const url = await storageService.uploadImage(file, 'products');
      setProdCover(url);
      showToast('Cover image ready.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed', 'error');
    } finally {
      setUploadingCover(false);
      onBusyChange(null);
    }
  };

  const handleCreateCategory = async () => {
    if (!adminToken || !newCatName.trim() || savingCategory) return;
    setSavingCategory(true);
    onBusyChange('Saving changes...');
    try {
      const created = await adminService.saveCategory(adminToken, { name: newCatName });
      setCategories((prev) => [...prev, created]);
      setProdCat(created.id);
      setNewCatName('');
      invalidateCatalogQueries(['home', 'categories', 'category']);
      showToast(`Category "${created.name}" created.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create category', 'error');
    } finally {
      setSavingCategory(false);
      onBusyChange(null);
    }
  };

  const handleDeleteProduct = async (product: Product) => {
    if (!adminToken || deletingProductId) return;
    setDeletingProductId(product.id);
    onBusyChange('Saving changes...');
    try {
      const result = await adminService.deleteProduct(adminToken, product.id);
      const outcome = result && typeof result === 'object' ? result.outcome : 'deleted';

      if (outcome === 'archived') {
        setProducts((prev) =>
          prev.map((x) => (x.id === product.id ? { ...x, inStock: false } : x))
        );
        showToast(
          `"${product.title}" is linked to past orders, so it was archived and hidden from your shop.`,
          'info'
        );
      } else {
        setProducts((prev) => prev.filter((x) => x.id !== product.id));
        if (editingId === product.id) resetProductForm();
        showToast(`Product "${product.title}" deleted from backend.`, 'success');
      }

      setConfirmDeleteProductId(null);
      onOverviewUpdate(await adminService.getOverview(adminToken));
      invalidateCatalogQueries(['home', 'products', 'product', 'category', 'categories']);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete product.', 'error');
    } finally {
      setDeletingProductId(null);
      onBusyChange(null);
    }
  };

  const handleDeleteCategory = async (category: Category, cascadeProducts: boolean) => {
    if (!adminToken || deletingCategoryId) return;
    setDeletingCategoryId(category.id);
    onBusyChange('Saving changes...');
    try {
      const result = await adminService.deleteCategory(adminToken, category.id, {
        cascadeProducts,
      });
      const removedProdIds = new Set(
        result && typeof result === 'object' && Array.isArray(result.deletedProductIds)
          ? result.deletedProductIds
          : []
      );

      const remainingCategories = categories.filter((c) => c.id !== category.id);
      setCategories((prev) => prev.filter((c) => c.id !== category.id));
      if (removedProdIds.size > 0 || cascadeProducts) {
        setProducts((prev) =>
          prev.filter(
            (p) => !removedProdIds.has(p.id) && !(cascadeProducts && p.categoryId === category.id)
          )
        );
        if (editingId && removedProdIds.has(editingId)) resetProductForm();
      }
      setProdCat((prev) => (prev === category.id ? remainingCategories[0]?.id || '' : prev));
      setConfirmDeleteCategoryId(null);

      onOverviewUpdate(await adminService.getOverview(adminToken));
      invalidateCatalogQueries(['home', 'categories', 'category', 'products', 'product']);
      showToast(
        removedProdIds.size > 0
          ? `Category "${category.name}" and ${removedProdIds.size} product(s) deleted.`
          : `Category "${category.name}" deleted.`,
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete category.', 'error');
    } finally {
      setDeletingCategoryId(null);
      onBusyChange(null);
    }
  };

  const handleSavePlans = async () => {
    if (!adminToken || savingPlans) return;
    const sanitizedPlans = plans.map((pl) => ({
      ...pl,
      label:
        pl.label.trim() ||
        `${Math.max(1, Math.min(36, Math.round(Number(pl.months) || 1)))} Months`,
      months: Number.isFinite(pl.months) ? Math.max(1, Math.min(36, Math.round(pl.months))) : 2,
      markupPercent: Number.isFinite(pl.markupPercent)
        ? Math.max(0, Math.min(200, Math.round(pl.markupPercent * 100) / 100))
        : 0,
      advancePercent: Number.isFinite(pl.advancePercent)
        ? Math.max(0, Math.min(90, Math.round(pl.advancePercent * 100) / 100))
        : 0,
    }));
    setSavingPlans(true);
    onBusyChange('Saving changes...');
    try {
      const updated = await adminService.saveInstallmentPlans(adminToken, sanitizedPlans);
      setPlans(updated);
      showToast('Installment plans updated.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update plans', 'error');
    } finally {
      setSavingPlans(false);
      onBusyChange(null);
    }
  };

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Add/Edit Product */}
        <form
          onSubmit={handleSaveProduct}
          className="space-y-3 rounded-2xl border border-[var(--ca-border)] bg-[var(--ca-surface-solid)] p-5"
        >
          <h3 className="text-sm font-semibold">
            {editingId ? 'Edit Product' : 'Add New Product'}
          </h3>
          <input
            type="text"
            required
            value={prodTitle}
            onChange={(e) => setProdTitle(e.target.value)}
            placeholder="Product Title"
            className={INPUT_BG_MD_CLS}
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              type="number"
              required
              value={prodPrice}
              onChange={(e) => setProdPrice(e.target.value)}
              placeholder="Selling Price (PKR)"
              className={`font-mono-nums ${INPUT_BG_MD_CLS}`}
            />
            <input
              type="number"
              required
              value={prodCost}
              onChange={(e) => setProdCost(e.target.value)}
              placeholder="Cost Price (PKR)"
              className={`font-mono-nums ${INPUT_BG_MD_CLS}`}
            />
          </div>
          <select
            value={prodCat}
            onChange={(e) => setProdCat(e.target.value)}
            className={INPUT_BG_MD_CLS}
          >
            {categories.length === 0 ? (
              <option value="">Create a category first</option>
            ) : (
              categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))
            )}
          </select>
          <textarea
            rows={2}
            value={prodDesc}
            onChange={(e) => setProdDesc(e.target.value)}
            placeholder="Product description..."
            className={INPUT_BG_MD_CLS}
          />
          <div className="space-y-1.5">
            <label className="block text-xs text-[var(--ca-text-muted)]">
              Cover Image (upload or URL)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={prodCover}
                onChange={(e) => setProdCover(e.target.value)}
                placeholder="/src/assets/images/..."
                className="min-w-0 flex-1 rounded-xl border border-[var(--ca-border)] bg-[var(--ca-bg)] px-3 py-2 text-xs"
              />
              <label className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--ca-border)] px-3 py-2 text-xs font-medium hover:bg-[var(--ca-surface-subtle)]">
                {uploadingCover ? <CALoader size="sm" /> : null}
                <span>{uploadingCover ? 'Uploading...' : 'Upload'}</span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploadingCover}
                  className="hidden"
                  onChange={(e) => handleUploadCover(e.target.files?.[0])}
                />
              </label>
            </div>
          </div>
          <input
            type="text"
            value={prodExtra}
            onChange={(e) => setProdExtra(e.target.value)}
            placeholder="Extra gallery image URLs (comma-separated)"
            className={INPUT_BG_SM_CLS}
          />
          <div className="flex gap-2 pt-1">
            <CAProcessButton
              type="submit"
              loading={savingProduct}
              className="rounded-xl bg-[var(--ca-text)] px-4 py-2 text-xs font-semibold text-[var(--ca-bg)]"
            >
              <Plus className="h-3.5 w-3.5" />
              {editingId ? 'Save Changes' : 'Create Product'}
            </CAProcessButton>
            {editingId && (
              <button
                type="button"
                onClick={resetProductForm}
                className="rounded-xl border border-[var(--ca-border)] px-3 py-2 text-xs"
              >
                Cancel
              </button>
            )}
          </div>
        </form>

        {/* Existing Categories & Products Manager */}
        <div className="space-y-4">
          <div className="space-y-3 rounded-2xl border border-[var(--ca-border)] bg-[var(--ca-surface-solid)] p-4">
            <div className="flex gap-2">
              <input
                type="text"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="New category name..."
                className="min-w-0 flex-1 rounded-xl border border-[var(--ca-border)] bg-[var(--ca-bg)] px-3 py-2 text-xs"
              />
              <CAProcessButton
                type="button"
                loading={savingCategory}
                onClick={handleCreateCategory}
                className="shrink-0 rounded-xl bg-[var(--ca-text)] px-3.5 py-2 text-xs font-semibold text-[var(--ca-bg)]"
              >
                Add Category
              </CAProcessButton>
            </div>

            {/* Categories List with Delete */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-[var(--ca-text-muted)]">
                Categories ({categories.length})
              </p>
              {categories.length === 0 ? (
                <p className="rounded-xl bg-[var(--ca-surface-subtle)] px-3 py-2 text-xs text-[var(--ca-text-muted)]">
                  No categories yet. Add one above to list products.
                </p>
              ) : (
                <div
                  data-testid="admin-categories-list"
                  className="max-h-72 space-y-1.5 overflow-y-auto pr-1"
                >
                  {categories.map((cat) => {
                    const prodCount = products.filter((pr) => pr.categoryId === cat.id).length;
                    const isConfirming = confirmDeleteCategoryId === cat.id;
                    const isDeleting = deletingCategoryId === cat.id;
                    return (
                      <div
                        key={cat.id}
                        data-testid={`admin-category-row-${cat.id}`}
                        className="rounded-xl border border-[var(--ca-border)] bg-[var(--ca-bg)] px-3 py-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-semibold text-[var(--ca-text)]">{cat.name}</span>
                            <span className="ml-2 text-[11px] text-[var(--ca-text-muted)]">
                              ({prodCount} {prodCount === 1 ? 'product' : 'products'})
                            </span>
                          </div>
                          {!isConfirming && (
                            <button
                              type="button"
                              disabled={Boolean(deletingCategoryId)}
                              onClick={(e) => {
                                setConfirmDeleteCategoryId(cat.id);
                                scrollRowIntoNearest(
                                  e.currentTarget,
                                  '[data-testid^="admin-category-row-"]'
                                );
                              }}
                              data-testid={`delete-category-${cat.id}`}
                              aria-label={`Delete category ${cat.name}`}
                              className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg border border-red-500/20 px-2.5 py-1 text-[11px] font-medium text-red-600 hover:bg-red-500/10 disabled:opacity-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Delete
                            </button>
                          )}
                        </div>

                        {isConfirming && (
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-red-500/8 px-2.5 py-2">
                            <span className="text-[11px] text-red-700 dark:text-red-300">
                              {prodCount > 0
                                ? `Delete "${cat.name}" and its ${prodCount} product(s)?`
                                : `Permanently delete "${cat.name}"?`}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => handleDeleteCategory(cat, prodCount > 0)}
                                data-testid={`confirm-delete-category-${cat.id}`}
                                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                              >
                                {isDeleting ? <CALoader size="sm" /> : null}
                                {prodCount > 0
                                  ? `Delete Category & ${prodCount} Product(s)`
                                  : 'Confirm Delete'}
                              </button>
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => setConfirmDeleteCategoryId(null)}
                                className="inline-flex min-h-[34px] items-center rounded-lg border border-[var(--ca-border)] bg-[var(--ca-surface-solid)] px-2.5 py-1 text-[11px] font-medium text-[var(--ca-text)]"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div
            data-testid="admin-products-list"
            className="max-h-80 space-y-2 overflow-y-auto pr-1"
          >
            {products.length === 0 ? (
              <p className="rounded-2xl border border-[var(--ca-border)] bg-[var(--ca-surface-solid)] p-4 text-center text-xs text-[var(--ca-text-muted)]">
                No products in catalog.
              </p>
            ) : (
              products.slice(0, visibleProductsCount).map((p) => {
                const isConfirmingProd = confirmDeleteProductId === p.id;
                const isDeletingProd = deletingProductId === p.id;
                return (
                  <div
                    key={p.id}
                    data-testid={`admin-product-row-${p.id}`}
                    className="rounded-2xl border border-[var(--ca-border)] bg-[var(--ca-surface-solid)] p-3"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-xs font-semibold text-[var(--ca-text)]">
                            {p.title}
                          </p>
                          {!p.inStock && (
                            <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-800 dark:text-amber-300">
                              Archived
                            </span>
                          )}
                        </div>
                        <p className="font-mono-nums text-[11px] text-[var(--ca-text-muted)]">
                          Sell {formatPKR(p.price)} · Cost {formatPKR(p.costPrice || 0)} ·{' '}
                          {p.categoryName}
                        </p>
                      </div>
                      <div className="flex shrink-0 gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(p.id);
                            setProdTitle(p.title);
                            setProdPrice(String(p.price));
                            setProdCost(String(p.costPrice || 0));
                            setProdCat(p.categoryId);
                            setProdDesc(p.description);
                            setProdCover(p.coverImage);
                            setProdExtra((p.extraImages || []).join(', '));
                          }}
                          className="min-h-[36px] rounded-lg border border-[var(--ca-border)] px-2.5 py-1 text-xs"
                        >
                          Edit
                        </button>
                        {!isConfirmingProd && (
                          <button
                            type="button"
                            disabled={Boolean(deletingProductId)}
                            onClick={(e) => {
                              setConfirmDeleteProductId(p.id);
                              scrollRowIntoNearest(
                                e.currentTarget,
                                '[data-testid^="admin-product-row-"]'
                              );
                            }}
                            data-testid={`delete-product-${p.id}`}
                            aria-label={`Delete ${p.title}`}
                            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-red-500/20 p-1.5 text-red-600 hover:bg-red-500/10 disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {isConfirmingProd && (
                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-red-500/8 px-3 py-2">
                        <span className="text-[11px] text-red-700 dark:text-red-300">
                          Delete &quot;{p.title}&quot; from store and backend?
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isDeletingProd}
                            onClick={() => handleDeleteProduct(p)}
                            data-testid={`confirm-delete-product-${p.id}`}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-red-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                          >
                            {isDeletingProd ? <CALoader size="sm" /> : null}
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            disabled={isDeletingProd}
                            onClick={() => setConfirmDeleteProductId(null)}
                            className="inline-flex min-h-[34px] items-center rounded-lg border border-[var(--ca-border)] bg-[var(--ca-bg)] px-2.5 py-1 text-[11px] font-medium text-[var(--ca-text)]"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
            {products.length > visibleProductsCount && (
              <button
                type="button"
                onClick={() => setVisibleProductsCount((c) => c + 24)}
                className="w-full rounded-xl border border-[var(--ca-border)] py-2 text-xs font-medium text-[var(--ca-text)] hover:bg-[var(--ca-surface-subtle)]"
              >
                Show More Products ({products.length - visibleProductsCount} remaining)
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Global Installment Plan Settings */}
      <div className="rounded-2xl border border-[var(--ca-border)] bg-[var(--ca-surface-solid)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">Global Installment Plan Settings</h3>
            <p className="text-xs text-[var(--ca-text-muted)]">
              Changes apply immediately across the Calculator and all product Buy screens.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                const nextMonths =
                  plans.length > 0 ? Math.max(...plans.map((p) => p.months)) + 1 : 2;
                setPlans((prev) => [
                  ...prev,
                  {
                    id: `plan-${nextMonths}m-${Date.now().toString(36)}`,
                    label: `${nextMonths} Months`,
                    months: nextMonths,
                    advancePercent: 0,
                    markupPercent: 15,
                    active: true,
                  },
                ]);
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--ca-border)] px-3 py-2 text-xs font-medium hover:bg-[var(--ca-surface-subtle)]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Plan
            </button>
            <CAProcessButton
              type="button"
              loading={savingPlans}
              onClick={handleSavePlans}
              className="rounded-xl bg-[var(--ca-text)] px-4 py-2 text-xs font-semibold text-[var(--ca-bg)]"
            >
              <Check className="h-3.5 w-3.5" />
              Save Plans
            </CAProcessButton>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {plans.map((pl, idx) => (
            <div
              key={pl.id}
              className="space-y-2 rounded-xl border border-[var(--ca-border)] bg-[var(--ca-bg)] p-3 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <input
                  type="text"
                  value={pl.label}
                  onChange={(e) => {
                    const next = [...plans];
                    next[idx] = { ...pl, label: e.target.value };
                    setPlans(next);
                  }}
                  aria-label="Plan label"
                  className="min-w-0 flex-1 rounded-lg border border-[var(--ca-border)] bg-[var(--ca-surface-solid)] px-2 py-1 font-semibold"
                />
                <input
                  type="checkbox"
                  checked={pl.active}
                  onChange={(e) => {
                    const next = [...plans];
                    next[idx] = { ...pl, active: e.target.checked };
                    setPlans(next);
                  }}
                  aria-label={`Enable ${pl.label}`}
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[11px] text-[var(--ca-text-muted)]">Months</label>
                  <input
                    type="number"
                    min={1}
                    max={36}
                    value={pl.months}
                    onChange={(e) => {
                      const raw = Number(e.target.value);
                      const next = [...plans];
                      next[idx] = {
                        ...pl,
                        months: Number.isFinite(raw)
                          ? Math.max(1, Math.min(36, Math.round(raw)))
                          : pl.months,
                      };
                      setPlans(next);
                    }}
                    className="font-mono-nums mt-0.5 w-full rounded-lg border border-[var(--ca-border)] bg-[var(--ca-surface-solid)] px-2 py-1"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[var(--ca-text-muted)]">
                    Interest Rate %
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={200}
                    value={pl.markupPercent}
                    onChange={(e) => {
                      const raw = Number(e.target.value);
                      const next = [...plans];
                      next[idx] = {
                        ...pl,
                        markupPercent: Number.isFinite(raw)
                          ? Math.max(0, Math.min(200, raw))
                          : pl.markupPercent,
                      };
                      setPlans(next);
                    }}
                    className="font-mono-nums mt-0.5 w-full rounded-lg border border-[var(--ca-border)] bg-[var(--ca-surface-solid)] px-2 py-1"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[var(--ca-text-muted)]">Advance %</label>
                  <input
                    type="number"
                    min={0}
                    max={90}
                    value={pl.advancePercent}
                    onChange={(e) => {
                      const raw = Number(e.target.value);
                      const next = [...plans];
                      next[idx] = {
                        ...pl,
                        advancePercent: Number.isFinite(raw)
                          ? Math.max(0, Math.min(90, raw))
                          : pl.advancePercent,
                      };
                      setPlans(next);
                    }}
                    className="font-mono-nums mt-0.5 w-full rounded-lg border border-[var(--ca-border)] bg-[var(--ca-surface-solid)] px-2 py-1"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
