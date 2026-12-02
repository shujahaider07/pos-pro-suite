import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { parseApiError } from '@/lib/api-error';
import AdminSidebar from '@/components/pos/AdminSidebar';
import ConfirmDeleteDialog from '@/components/pos/ConfirmDeleteDialog';

interface ManageCategory {
  id: string;
  name: string;
  icon: string;
  subcategories: { id: number; name: string }[];
}

interface DealItem {
  productId: number;
  name: string;
  quantity: number;
}

interface ApiProduct {
  id: number;
  name: string;
  price: number;
  categoryId: string;
  subcategory: string | null;
  image: string;
  available: boolean;
  dealItemsJson?: string | null;
}

const AdminProducts = () => {
  const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000';
  const queryClient = useQueryClient();

  const { data: categories } = useQuery<ManageCategory[]>({
    queryKey: ['categories-manage'],
    queryFn: async () => {
      const res = await fetch(`${API_BASE_URL}/api/categories/manage`);
      if (!res.ok) throw new Error('Failed to load categories');
      return res.json();
    },
  });

  const { data: products } = useQuery<ApiProduct[]>({
    queryKey: ['products'],
    queryFn: async () => {
      const res = await fetch(`${API_BASE_URL}/api/products`);
      if (!res.ok) throw new Error('Failed to load products');
      return res.json();
    },
  });

  const [editingProduct, setEditingProduct] = useState<ApiProduct | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: number; name: string } | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [form, setForm] = useState({
    name: '',
    price: '',
    categoryId: '',
    subcategory: '',
    image: '',
    available: true,
  });
  const [dealItems, setDealItems] = useState<DealItem[]>([]);

  const resetForm = () => {
    setEditingProduct(null);
    setForm({
      name: '',
      price: '',
      categoryId: '',
      subcategory: '',
      image: '',
      available: true,
    });
    setDealItems([]);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const body = {
        name: form.name.trim(),
        price: Number(form.price),
        categoryId: form.categoryId,
        subcategory: form.subcategory || null,
        image: form.image.trim() || '🍽️',
        available: form.available,
        dealItemsJson: form.categoryId === 'deals' && dealItems.length > 0 ? JSON.stringify(dealItems) : null,
      };

      if (editingProduct) {
        const res = await fetch(`${API_BASE_URL}/api/products/${editingProduct.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        if (!res.ok) {
          throw new Error(await parseApiError(res, 'Failed to update product'));
        }
      } else {
        const res = await fetch(`${API_BASE_URL}/api/products`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        if (!res.ok) {
          throw new Error(await parseApiError(res, 'Failed to create product'));
        }
      }
    },
    onSuccess: () => {
      toast.success(editingProduct ? 'Product updated successfully' : 'Product created successfully');
      queryClient.invalidateQueries({ queryKey: ['products'] });
      resetForm();
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to save product');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`${API_BASE_URL}/api/products/${id}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        throw new Error(await parseApiError(res, 'Failed to delete product'));
      }
    },
    onSuccess: () => {
      toast.success('Product deleted successfully');
      queryClient.invalidateQueries({ queryKey: ['products'] });
      setDeleteTarget(null);
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to delete product');
      setDeleteTarget(null);
    },
  });

  const handleEdit = (p: ApiProduct) => {
    setEditingProduct(p);
    setForm({
      name: p.name,
      price: String(p.price),
      categoryId: p.categoryId,
      subcategory: p.subcategory ?? '',
      image: p.image,
      available: p.available,
    });
    if (p.dealItemsJson) {
      try {
        setDealItems(JSON.parse(p.dealItemsJson));
      } catch {
        setDealItems([]);
      }
    } else {
      setDealItems([]);
    }
  };

  const currentCategory = categories?.find(c => c.id === form.categoryId);

  const totalProducts = products?.length ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalProducts / pageSize));
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = startIndex + pageSize;
  const pagedProducts = (products ?? []).slice(startIndex, endIndex);

  return (
    <AdminSidebar>
      <div className="p-8 space-y-8">
        <div>
          <h1 className="text-2xl font-bold mb-1">Products</h1>
          <p className="text-sm text-muted-foreground">Manage menu products, categories and availability</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="bg-card rounded-2xl border p-6 space-y-4">
            <h2 className="font-semibold text-lg">{editingProduct ? 'Edit Product' : 'Add Product'}</h2>
            <div className="space-y-3">
              <input
                className="w-full h-10 rounded-md border px-3 text-sm bg-background"
                placeholder="Product name"
                value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
              />
              <input
                className="w-full h-10 rounded-md border px-3 text-sm bg-background"
                placeholder="Price"
                type="number"
                value={form.price}
                onChange={e => setForm(f => ({ ...f, price: e.target.value }))}
              />
              <select
                className="w-full h-10 rounded-md border px-3 text-sm bg-background"
                value={form.categoryId}
                onChange={e => setForm(f => ({ ...f, categoryId: e.target.value, subcategory: '' }))}
              >
                <option value="">Select category</option>
                {categories?.map(cat => (
                  <option key={cat.id} value={cat.id}>
                    {cat.icon} {cat.name}
                  </option>
                ))}
              </select>
              <select
                className="w-full h-10 rounded-md border px-3 text-sm bg-background"
                value={form.subcategory}
                onChange={e => setForm(f => ({ ...f, subcategory: e.target.value }))}
                disabled={!currentCategory}
              >
                <option value="">No subcategory</option>
                {currentCategory?.subcategories.map(sub => (
                  <option key={sub.id} value={sub.name}>
                    {sub.name}
                  </option>
                ))}
              </select>
              <input
                className="w-full h-10 rounded-md border px-3 text-sm bg-background"
                placeholder="Image (emoji or URL)"
                value={form.image}
                onChange={e => setForm(f => ({ ...f, image: e.target.value }))}
              />
              <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={form.available}
                  onChange={e => setForm(f => ({ ...f, available: e.target.checked }))}
                  className="rounded border"
                />
                Available in menu
              </label>

              {form.categoryId === 'deals' && (
                <div className="border rounded-lg p-3 space-y-2 bg-muted/30">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold">Deal Items ({dealItems.length} selected)</span>
                    <select
                      className="h-8 rounded border px-2 text-xs bg-background max-w-[160px]"
                      value=""
                      onChange={e => {
                        const prodId = Number(e.target.value);
                        const prod = products?.find(pr => pr.id === prodId);
                        if (!prod) return;
                        setDealItems(prev => {
                          const existing = prev.find(d => d.productId === prod.id);
                          if (existing) {
                            return prev.map(d => d.productId === prod.id ? { ...d, quantity: d.quantity + 1 } : d);
                          }
                          return [...prev, { productId: prod.id, name: prod.name, quantity: 1 }];
                        });
                      }}
                    >
                      <option value="">+ Add item to deal</option>
                      {products?.filter(pr => pr.categoryId !== 'deals').map(pr => (
                        <option key={pr.id} value={pr.id}>
                          {pr.name} (₨{pr.price})
                        </option>
                      ))}
                    </select>
                  </div>
                  {dealItems.length > 0 && (
                    <div className="space-y-1 max-h-36 overflow-y-auto">
                      {dealItems.map(item => (
                        <div key={item.productId} className="flex items-center justify-between text-xs bg-background px-2 py-1 rounded border">
                          <span className="truncate flex-1">{item.name}</span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setDealItems(prev =>
                                  prev
                                    .map(d => d.productId === item.productId ? { ...d, quantity: d.quantity - 1 } : d)
                                    .filter(d => d.quantity > 0)
                                )
                              }
                              className="w-5 h-5 rounded border flex items-center justify-center hover:bg-muted"
                            >
                              -
                            </button>
                            <span className="font-semibold w-4 text-center">{item.quantity}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setDealItems(prev =>
                                  prev.map(d => d.productId === item.productId ? { ...d, quantity: d.quantity + 1 } : d)
                                )
                              }
                              className="w-5 h-5 rounded border flex items-center justify-center hover:bg-muted"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="flex gap-2 mt-4">
              <button
                onClick={() => saveMutation.mutate()}
                disabled={!form.name.trim() || !form.price || !form.categoryId || saveMutation.isPending}
                className="flex-1 h-10 rounded-md bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-50"
              >
                {saveMutation.isPending ? 'Saving...' : editingProduct ? 'Update' : 'Create'}
              </button>
              {editingProduct && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="h-10 px-4 rounded-md border text-sm"
                >
                  Cancel
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-2 bg-card rounded-2xl border p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-semibold text-lg">All Products</h2>
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1 text-xs text-muted-foreground">
                  <span>Show</span>
                  <select
                    className="h-8 rounded-md border px-2 bg-background text-xs"
                    value={pageSize}
                    onChange={e => {
                      setPageSize(Number(e.target.value));
                      setPage(1);
                    }}
                  >
                    <option value={5}>5</option>
                    <option value={10}>10</option>
                    <option value={20}>20</option>
                    <option value={50}>50</option>
                  </select>
                  <span>per page</span>
                </div>
                <span className="text-xs text-muted-foreground">{totalProducts} items</span>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-xs text-muted-foreground">
                    <th className="py-2 text-left">Product</th>
                    <th className="py-2 text-left">Category</th>
                    <th className="py-2 text-left">Subcategory</th>
                    <th className="py-2 text-right">Price</th>
                    <th className="py-2 text-center">Available</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedProducts.map(p => (
                    <tr key={p.id} className="border-b last:border-0">
                      <td className="py-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xl">{p.image || '🍽️'}</span>
                          <span className="font-medium">{p.name}</span>
                        </div>
                      </td>
                      <td className="py-2 text-muted-foreground">{p.categoryId}</td>
                      <td className="py-2 text-muted-foreground">{p.subcategory ?? '-'}</td>
                      <td className="py-2 text-right font-semibold">₨{p.price.toLocaleString()}</td>
                      <td className="py-2 text-center">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${
                            p.available ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {p.available ? 'Yes' : 'No'}
                        </span>
                      </td>
                      <td className="py-2 text-right space-x-2">
                        <button
                          onClick={() => handleEdit(p)}
                          className="text-xs px-2 py-1 rounded-md border hover:bg-muted"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => setDeleteTarget({ id: p.id, name: p.name })}
                          className="text-xs px-2 py-1 rounded-md border border-destructive text-destructive hover:bg-destructive/10"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!totalProducts && (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-sm text-muted-foreground">
                        No products yet. Use the form to add one.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between mt-4 text-xs text-muted-foreground">
              <div>
                {totalProducts > 0 && (
                  <span>
                    Showing {startIndex + 1}-{Math.min(endIndex, totalProducts)} of {totalProducts}
                  </span>
                )}
                {!totalProducts && <span>No data</span>}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  className="h-8 px-3 rounded-md border text-xs disabled:opacity-50"
                >
                  Previous
                </button>
                <span>
                  Page {currentPage} of {totalPages}
                </span>
                <button
                  type="button"
                  onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages || totalProducts === 0}
                  className="h-8 px-3 rounded-md border text-xs disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <ConfirmDeleteDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={`Delete Product "${deleteTarget?.name}"?`}
        description="Are you sure you want to delete this product? This action cannot be undone."
        isDeleting={deleteMutation.isPending}
        onConfirm={() => {
          if (deleteTarget) {
            deleteMutation.mutate(deleteTarget.id);
          }
        }}
      />
    </AdminSidebar>
  );
};

export default AdminProducts;
