import { useQuery } from '@tanstack/react-query';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button, FormField } from '@fixit/ui';
import { api } from '@/lib/api';
import { TextField, FormRow, ChipsInput, MultiCheck } from '@/components/Fields';
import { technicianSchema, type TechnicianValues } from './schemas';

export function TechnicianForm({ defaultValues, onSubmit, submitting, submitLabel = 'Save', hidePhone, onCancel }: { defaultValues?: Partial<TechnicianValues>; onSubmit: (v: TechnicianValues) => void; submitting: boolean; submitLabel?: string; hidePhone?: boolean; onCancel?: () => void }) {
  const form = useForm<TechnicianValues>({ resolver: zodResolver(technicianSchema), defaultValues: { name: '', phone: '', email: '', experienceYears: 0, skills: [], categoryIds: [], serviceAreaIds: [], ...defaultValues }, mode: 'onBlur' });
  const cats = useQuery({ queryKey: ['admin', 'catalogue', 'categories'], queryFn: () => api.admin.catalogue.categories(), staleTime: 300_000 });
  const areas = useQuery({ queryKey: ['admin', 'catalogue', 'areas'], queryFn: () => api.admin.catalogue.areas(), staleTime: 300_000 });
  const e = form.formState.errors;
  return (
    <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-5">
      <FormRow>
        <TextField label="Full name" required error={e.name?.message} {...form.register('name')} />
        {!hidePhone && <TextField label="Phone" required type="tel" placeholder="+91 98765 43210" hint="Used for OTP sign-in in the technician app" error={e.phone?.message} {...form.register('phone')} />}
        <TextField label="Email (optional)" type="email" error={e.email?.message} {...form.register('email')} />
        <TextField label="Years of experience" required type="number" min={0} error={e.experienceYears?.message} {...form.register('experienceYears')} />
      </FormRow>
      <Controller control={form.control} name="skills" render={({ field }) => (
        <FormField label="Skills" htmlFor="skills" required hint="Press Enter or comma after each skill" error={e.skills?.message}>
          <ChipsInput id="skills" value={field.value} onChange={field.onChange} placeholder="AC repair, wiring, plumbing" invalid={!!e.skills} />
        </FormField>
      )} />
      <Controller control={form.control} name="categoryIds" render={({ field }) => (
        <FormField label="Service categories" htmlFor="categoryIds" required error={e.categoryIds?.message}>
          <MultiCheck options={cats.data?.map((c) => ({ value: c.id, label: c.name })) ?? []} value={field.value} onChange={field.onChange} columns={3} />
        </FormField>
      )} />
      <Controller control={form.control} name="serviceAreaIds" render={({ field }) => (
        <FormField label="Service areas" htmlFor="serviceAreaIds" required error={e.serviceAreaIds?.message}>
          <MultiCheck options={areas.data?.map((a) => ({ value: a.id, label: `${a.name}, ${a.city}` })) ?? []} value={field.value} onChange={field.onChange} columns={3} />
        </FormField>
      )} />
      <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
        {onCancel && <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>}
        <Button type="submit" loading={submitting}>{submitLabel}</Button>
      </div>
    </form>
  );
}
