import * as React from 'react';
import { useNavigate, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Upload, X } from 'lucide-react';
import type { Product } from '@fixit/api-client';
import { Button, Card, CardHeader, Switch, SkeletonCard, useToast } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAppMutation } from '@/lib/mutation';
import { errorMessage, rupeesToPaise } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { QueryState } from '@/components/QueryState';
import { TextField, TextareaField, SelectField, MoneyField, FormRow } from '@/components/Fields';

const schema = z.object({
  name: z.string().min(2, 'Enter a product name'),
  categoryId: z.string().min(1, 'Pick a category'),
  description: z.string().min(10, 'Describe the product in at least 10 characters'),
  images: z.array(z.string()).min(1, 'Add at least one image').max(8),
  priceRupees: z.coerce.number({ invalid_type_error: 'Enter a price' }).positive('Price must be greater than zero'),
  mrpRupees: z.coerce.number().min(0).optional(),
  stock: z.coerce.number({ invalid_type_error: 'Enter stock' }).int().min(0),
  lowStockThreshold: z.coerce.number({ invalid_type_error: 'Enter a threshold' }).int().min(0),
  unit: z.string().optional(),
  active: z.boolean(),
}).refine((v) => !v.mrpRupees || v.mrpRupees >= v.priceRupees, { path: ['mrpRupees'], message: 'MRP must be at least the selling price' });
type Values = z.infer<typeof schema>;
const KEY = ['admin', 'shop', 'products'] as const;

export default function ProductFormPage() {
  const { id } = useParams();
  if (!id) return <ProductForm />;
  return <Loader id={id} />;
}
function Loader({ id }: { id: string }) {
  const q = useQuery({ queryKey: [...KEY, 'detail', id], queryFn: () => api.admin.shop.product(id) });
  return <QueryState query={q} skeleton={<SkeletonCard className="h-96" />}>{(p) => <ProductForm product={p} />}</QueryState>;
}

function ProductForm({ product }: { product?: Product }) {
  const nav = useNavigate();
  const toast = useToast();
  const [uploading, setUploading] = React.useState(false);
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: product ? { name: product.name, categoryId: product.categoryId, description: product.description, images: product.images, priceRupees: product.price / 100, mrpRupees: (product.mrp ?? 0) / 100, stock: product.stock, lowStockThreshold: product.lowStockThreshold, unit: product.unit ?? '', active: product.active } : { name: '', categoryId: '', description: '', images: [], priceRupees: 0, mrpRupees: 0, stock: 0, lowStockThreshold: 5, unit: '', active: true }, mode: 'onBlur' });
  const e = form.formState.errors;
  const cats = useQuery({ queryKey: ['admin', 'shop', 'categories'], queryFn: () => api.admin.shop.categories(), staleTime: 300_000 });
  const save = useAppMutation({
    fn: (v: Values) => { const d = { name: v.name, categoryId: v.categoryId, description: v.description, images: v.images, price: rupeesToPaise(v.priceRupees), mrp: v.mrpRupees ? rupeesToPaise(v.mrpRupees) : null, stock: v.stock, lowStockThreshold: v.lowStockThreshold, unit: v.unit || undefined, active: v.active }; return product ? api.admin.shop.updateProduct(product.id, d) : api.admin.shop.createProduct(d); },
    success: (p) => `${p.name} ${product ? 'updated' : 'created'}`, invalidate: [KEY, ['admin', 'shop', 'categories']], onSuccess: () => nav('/products'),
  });
  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return; setUploading(true);
    try { const urls = await Promise.all(Array.from(files).slice(0, 8).map((f) => api.admin.catalogue.uploadImage(f))); form.setValue('images', [...form.getValues('images'), ...urls.map((u) => u.url)].slice(0, 8), { shouldValidate: true }); }
    catch (err) { toast.error('Upload failed', errorMessage(err)); } finally { setUploading(false); }
  };
  return (
    <>
      <PageHeader title={product ? `Edit ${product.name}` : 'New product'} crumbs={[{ label: 'Products', to: '/products' }, { label: product ? 'Edit' : 'New' }]} />
      <form noValidate onSubmit={form.handleSubmit((v) => save.mutate(v))} className="grid gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <Card><CardHeader title="Details" />
            <div className="flex flex-col gap-4">
              <FormRow><TextField label="Product name" required error={e.name?.message} {...form.register('name')} /><SelectField label="Category" required placeholder="Pick a category" options={cats.data?.map((c) => ({ value: c.id, label: c.name })) ?? []} error={e.categoryId?.message} {...form.register('categoryId')} /></FormRow>
              <TextareaField label="Description" required rows={4} error={e.description?.message} {...form.register('description')} />
              <TextField label="Unit (optional)" placeholder="piece, litre, pack of 2" {...form.register('unit')} />
            </div>
          </Card>
          <Card><CardHeader title="Images" description="Up to 8. First image is the cover." />
            <Controller control={form.control} name="images" render={({ field }) => (
              <div>
                <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
                  {field.value.map((src, i) => <div key={src} className="relative aspect-square overflow-hidden rounded-[var(--radius-md)] border border-border bg-surface-sunken"><img src={src} alt={`Product image ${i + 1}`} className="h-full w-full object-cover" /><button type="button" aria-label={`Remove image ${i + 1}`} onClick={() => field.onChange(field.value.filter((_, j) => j !== i))} className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-surface/90 shadow-sm hover:bg-surface"><X className="h-4 w-4" /></button></div>)}
                  {field.value.length < 8 && <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-[var(--radius-md)] border border-dashed border-border-strong text-xs text-muted hover:bg-surface-sunken focus-within:shadow-[var(--shadow-focus)]"><Upload className="h-5 w-5" aria-hidden />{uploading ? 'Uploading…' : 'Upload'}<input type="file" accept="image/*" multiple className="sr-only" disabled={uploading} onChange={(ev) => void onFiles(ev.target.files)} /></label>}
                </div>
                {e.images?.message && <p role="alert" className="mt-2 text-sm text-danger-text">{e.images.message}</p>}
              </div>
            )} />
          </Card>
        </div>
        <div className="flex flex-col gap-4">
          <Card><CardHeader title="Pricing & stock" />
            <div className="flex flex-col gap-4">
              <MoneyField label="Selling price" required error={e.priceRupees?.message} {...form.register('priceRupees')} />
              <MoneyField label="MRP (optional)" hint="Shown struck through when higher" error={e.mrpRupees?.message} {...form.register('mrpRupees')} />
              <TextField label={product ? 'Stock (use Stock on the list to adjust with a reason)' : 'Opening stock'} required type="number" min={0} disabled={!!product} error={e.stock?.message} {...form.register('stock')} />
              <TextField label="Low-stock threshold" required type="number" min={0} error={e.lowStockThreshold?.message} {...form.register('lowStockThreshold')} />
              <Controller control={form.control} name="active" render={({ field }) => <Switch label="Active (visible in shop)" checked={field.value} onCheckedChange={field.onChange} />} />
            </div>
          </Card>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><Button type="button" variant="outline" onClick={() => nav('/products')}>Cancel</Button><Button type="submit" loading={save.isPending}>{product ? 'Save changes' : 'Create product'}</Button></div>
        </div>
      </form>
    </>
  );
}
