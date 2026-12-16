import * as React from 'react';
import { useNavigate, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useForm, Controller, useFieldArray } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, Trash2, Upload, X } from 'lucide-react';
import type { Service } from '@fixit/api-client';
import { Button, Card, CardHeader, Checkbox, FormField, Switch, SkeletonCard, useToast } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAppMutation } from '@/lib/mutation';
import { errorMessage, rupeesToPaise } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { QueryState } from '@/components/QueryState';
import { TextField, TextareaField, SelectField, MoneyField, FormRow, ChipsInput, MultiCheck } from '@/components/Fields';
import { serviceSchema, type ServiceValues } from './schemas';

export default function ServiceFormPage() {
  const { id } = useParams();
  if (!id) return <ServiceForm />;
  return <EditLoader id={id} />;
}

function EditLoader({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['admin', 'catalogue', 'service', id], queryFn: () => api.admin.catalogue.service(id) });
  return <QueryState query={q} skeleton={<SkeletonCard className="h-96" />}>{(s) => <ServiceForm service={s} />}</QueryState>;
}

function toValues(s?: Service): ServiceValues {
  return s ? { name: s.name, categoryId: s.categoryId, description: s.description, images: s.images, priceRupees: s.price / 100, visitFeeRupees: s.visitFee / 100, durationMinutes: s.durationMinutes, taxRatePercent: s.taxRatePercent, warrantyDays: s.warrantyDays ?? 0, additionalCharges: s.additionalCharges.map((c) => ({ label: c.label, amountRupees: c.amount / 100, optional: c.optional })), options: s.options.map((o) => ({ id: o.id, name: o.name, priceRupees: o.price / 100, description: o.description ?? '' })), serviceAreaIds: s.serviceAreaIds, tags: s.tags, active: s.active }
    : { name: '', categoryId: '', description: '', images: [], priceRupees: 0, visitFeeRupees: 0, durationMinutes: 60, taxRatePercent: 18, warrantyDays: 0, additionalCharges: [], options: [], serviceAreaIds: [], tags: [], active: true };
}

function ServiceForm({ service }: { service?: Service }) {
  const nav = useNavigate();
  const toast = useToast();
  const form = useForm<ServiceValues>({ resolver: zodResolver(serviceSchema), defaultValues: toValues(service), mode: 'onBlur' });
  const e = form.formState.errors;
  const charges = useFieldArray({ control: form.control, name: 'additionalCharges' });
  const options = useFieldArray({ control: form.control, name: 'options' });
  const cats = useQuery({ queryKey: ['admin', 'catalogue', 'categories'], queryFn: () => api.admin.catalogue.categories(), staleTime: 300_000 });
  const areas = useQuery({ queryKey: ['admin', 'catalogue', 'areas'], queryFn: () => api.admin.catalogue.areas(), staleTime: 300_000 });
  const [uploading, setUploading] = React.useState(false);

  const payload = (v: ServiceValues) => ({
    name: v.name, categoryId: v.categoryId, description: v.description, images: v.images, price: rupeesToPaise(v.priceRupees), visitFee: rupeesToPaise(v.visitFeeRupees), durationMinutes: v.durationMinutes, taxRatePercent: v.taxRatePercent, warrantyDays: v.warrantyDays || null,
    additionalCharges: v.additionalCharges.map((c) => ({ label: c.label, amount: rupeesToPaise(c.amountRupees), optional: c.optional })),
    options: v.options.map((o, i) => ({ id: o.id ?? `new-${i}`, name: o.name, price: rupeesToPaise(o.priceRupees), description: o.description || undefined })),
    serviceAreaIds: v.serviceAreaIds, tags: v.tags, active: v.active,
  });
  const save = useAppMutation({
    fn: (v: ServiceValues) => service ? api.admin.catalogue.updateService(service.id, payload(v)) : api.admin.catalogue.createService(payload(v)),
    success: (s) => `${s.name} ${service ? 'updated' : 'created'}`, invalidate: [['admin', 'catalogue']], onSuccess: () => nav('/services'),
  });
  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    try {
      const urls = await Promise.all(Array.from(files).slice(0, 6).map((f) => api.admin.catalogue.uploadImage(f)));
      form.setValue('images', [...form.getValues('images'), ...urls.map((u) => u.url)].slice(0, 6), { shouldValidate: true });
    } catch (err) { toast.error('Upload failed', errorMessage(err)); } finally { setUploading(false); }
  };

  return (
    <>
      <PageHeader title={service ? `Edit ${service.name}` : 'New service'} description="Prices are in rupees; the API stores paise." crumbs={[{ label: 'Services', to: '/services' }, { label: service ? 'Edit' : 'New' }]} />
      <form noValidate onSubmit={form.handleSubmit((v) => save.mutate(v))} className="grid gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <Card><CardHeader title="Basics" />
            <div className="flex flex-col gap-4">
              <FormRow>
                <TextField label="Service name" required error={e.name?.message} {...form.register('name')} />
                <SelectField label="Category" required placeholder="Pick a category" options={cats.data?.map((c) => ({ value: c.id, label: c.name })) ?? []} error={e.categoryId?.message} {...form.register('categoryId')} />
              </FormRow>
              <TextareaField label="Description" required rows={4} hint="Shown to customers on the service page" error={e.description?.message} {...form.register('description')} />
              <Controller control={form.control} name="tags" render={({ field }) => <FormField label="Tags" htmlFor="tags" hint="Used for search; press Enter after each"><ChipsInput id="tags" value={field.value} onChange={field.onChange} placeholder="popular, summer, ac" /></FormField>} />
            </div>
          </Card>
          <Card><CardHeader title="Images" description="Up to 6. First image is the cover." />
            <Controller control={form.control} name="images" render={({ field }) => (
              <div>
                <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
                  {field.value.map((src, i) => (
                    <div key={src} className="relative aspect-square overflow-hidden rounded-[var(--radius-md)] border border-border bg-surface-sunken">
                      <img src={src} alt={`Service image ${i + 1}`} className="h-full w-full object-cover" />
                      <button type="button" aria-label={`Remove image ${i + 1}`} onClick={() => field.onChange(field.value.filter((_, j) => j !== i))} className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-surface/90 text-text shadow-sm hover:bg-surface"><X className="h-4 w-4" /></button>
                      {i === 0 && <span className="absolute bottom-1 left-1 rounded bg-surface/90 px-1.5 text-xs font-medium">Cover</span>}
                    </div>
                  ))}
                  {field.value.length < 6 && (
                    <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-[var(--radius-md)] border border-dashed border-border-strong text-xs text-muted hover:bg-surface-sunken focus-within:shadow-[var(--shadow-focus)]">
                      <Upload className="h-5 w-5" aria-hidden />{uploading ? 'Uploading…' : 'Upload'}
                      <input type="file" accept="image/*" multiple className="sr-only" disabled={uploading} onChange={(ev) => void onFiles(ev.target.files)} />
                    </label>
                  )}
                </div>
                {e.images?.message && <p role="alert" className="mt-2 text-sm text-danger-text">{e.images.message}</p>}
              </div>
            )} />
          </Card>
          <Card><CardHeader title="Additional charges" description="Listed on the quote; optional ones can be declined by the customer." action={<Button type="button" size="sm" variant="outline" leftIcon={<Plus className="h-4 w-4" />} onClick={() => charges.append({ label: '', amountRupees: 0, optional: false })}>Add charge</Button>} />
            {charges.fields.length === 0 ? <p className="text-sm text-muted">No additional charges.</p> : (
              <ul className="flex flex-col gap-3">
                {charges.fields.map((f, i) => (
                  <li key={f.id} className="grid gap-3 rounded-[var(--radius-md)] border border-border p-3 sm:grid-cols-[1fr_160px_auto_auto] sm:items-end">
                    <TextField label="Label" required error={e.additionalCharges?.[i]?.label?.message} {...form.register(`additionalCharges.${i}.label`)} />
                    <MoneyField label="Amount" required error={e.additionalCharges?.[i]?.amountRupees?.message} {...form.register(`additionalCharges.${i}.amountRupees`)} />
                    <Controller control={form.control} name={`additionalCharges.${i}.optional`} render={({ field }) => <Checkbox label="Optional" checked={field.value} onCheckedChange={(c) => field.onChange(c === true)} className="h-11 items-center" />} />
                    <Button type="button" variant="ghost" size="icon" aria-label="Remove charge" onClick={() => charges.remove(i)}><Trash2 className="h-4 w-4" /></Button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card><CardHeader title="Options" description="Add-ons a customer can pick (e.g. gas top-up, extra unit)." action={<Button type="button" size="sm" variant="outline" leftIcon={<Plus className="h-4 w-4" />} onClick={() => options.append({ name: '', priceRupees: 0, description: '' })}>Add option</Button>} />
            {options.fields.length === 0 ? <p className="text-sm text-muted">No options.</p> : (
              <ul className="flex flex-col gap-3">
                {options.fields.map((f, i) => (
                  <li key={f.id} className="grid gap-3 rounded-[var(--radius-md)] border border-border p-3 sm:grid-cols-[1fr_160px_1fr_auto] sm:items-end">
                    <TextField label="Name" required error={e.options?.[i]?.name?.message} {...form.register(`options.${i}.name`)} />
                    <MoneyField label="Price" required error={e.options?.[i]?.priceRupees?.message} {...form.register(`options.${i}.priceRupees`)} />
                    <TextField label="Description" {...form.register(`options.${i}.description`)} />
                    <Button type="button" variant="ghost" size="icon" aria-label="Remove option" onClick={() => options.remove(i)}><Trash2 className="h-4 w-4" /></Button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <div className="flex flex-col gap-4">
          <Card><CardHeader title="Pricing" />
            <div className="flex flex-col gap-4">
              <MoneyField label="Base price" required error={e.priceRupees?.message} {...form.register('priceRupees')} />
              <MoneyField label="Visit fee" required hint="Charged even if the job is not done" error={e.visitFeeRupees?.message} {...form.register('visitFeeRupees')} />
              <TextField label="Tax rate (%)" required type="number" step="0.1" error={e.taxRatePercent?.message} {...form.register('taxRatePercent')} />
              <TextField label="Duration (minutes)" required type="number" step={15} error={e.durationMinutes?.message} {...form.register('durationMinutes')} />
              <TextField label="Warranty (days)" type="number" hint="0 for no warranty" error={e.warrantyDays?.message} {...form.register('warrantyDays')} />
            </div>
          </Card>
          <Card><CardHeader title="Availability" />
            <Controller control={form.control} name="serviceAreaIds" render={({ field }) => <FormField label="Service areas" htmlFor="areas" required error={e.serviceAreaIds?.message}><MultiCheck columns={1} options={areas.data?.map((a) => ({ value: a.id, label: `${a.name}, ${a.city}` })) ?? []} value={field.value} onChange={field.onChange} /></FormField>} />
            <Controller control={form.control} name="active" render={({ field }) => <Switch className="mt-4" label="Active (bookable by customers)" checked={field.value} onCheckedChange={field.onChange} />} />
          </Card>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => nav('/services')}>Cancel</Button>
            <Button type="submit" loading={save.isPending}>{service ? 'Save changes' : 'Create service'}</Button>
          </div>
        </div>
      </form>
    </>
  );
}
