import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { LocateFixed } from 'lucide-react';
import type { Address } from '@fixit/api-client';
import { Button, Checkbox, FormField, InlineAlert, Input, NativeSelect, Textarea, fieldA11y } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { PINCODE, errorMessage } from '@/lib/utils';
import { addressSchema, type AddressForm } from '@/features/account/schemas';

export interface AddressFormProps { initial?: Address | null; onSubmit: (data: Omit<Address, 'id'>) => Promise<void>; onCancel?: () => void; submitLabel?: string }

export function AddressFormFields({ initial, onSubmit, onCancel, submitLabel = 'Save address' }: AddressFormProps) {
  const { user } = useAuth();
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [geoState, setGeoState] = React.useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const [serviceable, setServiceable] = React.useState<{ ok: boolean; name?: string } | null>(null);
  const form = useForm<AddressForm>({
    resolver: zodResolver(addressSchema), mode: 'onBlur',
    defaultValues: initial ? { ...initial, line2: initial.line2 ?? '', instructions: initial.instructions ?? '', lat: initial.lat ?? null, lng: initial.lng ?? null }
      : { label: 'Home', contactName: user?.name ?? '', contactPhone: user?.phone.replace(/^\+91/, '') ?? '', line1: '', line2: '', area: '', city: 'Bengaluru', state: 'Karnataka', pincode: '', instructions: '', lat: null, lng: null, isDefault: false },
  });
  const e = form.formState.errors;
  const pincode = form.watch('pincode');
  const lat = form.watch('lat'); const lng = form.watch('lng');

  React.useEffect(() => {
    if (!PINCODE.test(pincode ?? '')) { setServiceable(null); return; }
    let alive = true;
    api.catalogue.checkArea(pincode).then((r) => { if (alive) setServiceable({ ok: r.serviceable, name: r.area?.name }); if (alive && r.serviceable && r.area && !form.getValues('area')) form.setValue('area', r.area.name); }).catch(() => { if (alive) setServiceable(null); });
    return () => { alive = false; };
  }, [pincode, form]);

  const useMyLocation = () => {
    if (!navigator.geolocation) { setGeoState('error'); return; }
    setGeoState('busy');
    navigator.geolocation.getCurrentPosition(
      (p) => { form.setValue('lat', Number(p.coords.latitude.toFixed(6))); form.setValue('lng', Number(p.coords.longitude.toFixed(6))); setGeoState('done'); },
      () => setGeoState('error'), { timeout: 10_000 },
    );
  };

  const submit = form.handleSubmit(async (d) => {
    setServerError(null);
    try { await onSubmit({ ...d, line2: d.line2 || undefined, instructions: d.instructions || undefined, lat: d.lat ?? null, lng: d.lng ?? null }); }
    catch (err) { setServerError(errorMessage(err)); }
  });

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
      <FormField label="Save as" htmlFor="label" error={e.label?.message}>
        <NativeSelect {...form.register('label')} {...fieldA11y('label', e.label?.message)}><option>Home</option><option>Work</option><option>Other</option></NativeSelect>
      </FormField>
      <div className="hidden sm:block" />
      <FormField label="Contact name" htmlFor="contactName" required error={e.contactName?.message}><Input {...form.register('contactName')} {...fieldA11y('contactName', e.contactName?.message)} autoComplete="name" /></FormField>
      <FormField label="Contact phone" htmlFor="contactPhone" required error={e.contactPhone?.message}><Input {...form.register('contactPhone')} {...fieldA11y('contactPhone', e.contactPhone?.message)} type="tel" inputMode="numeric" maxLength={10} autoComplete="tel-national" /></FormField>
      <FormField label="Flat, house no., building" htmlFor="line1" required error={e.line1?.message} className="sm:col-span-2"><Input {...form.register('line1')} {...fieldA11y('line1', e.line1?.message)} autoComplete="address-line1" /></FormField>
      <FormField label="Street, landmark" htmlFor="line2" error={e.line2?.message} className="sm:col-span-2"><Input {...form.register('line2')} {...fieldA11y('line2', e.line2?.message)} autoComplete="address-line2" /></FormField>
      <FormField label="Pincode" htmlFor="pincode" required error={e.pincode?.message} hint={serviceable ? (serviceable.ok ? `We serve this area${serviceable.name ? ` (${serviceable.name})` : ''}` : 'We do not serve this pincode yet') : undefined}>
        <Input {...form.register('pincode')} {...fieldA11y('pincode', e.pincode?.message)} inputMode="numeric" maxLength={6} autoComplete="postal-code" />
      </FormField>
      <FormField label="Area / locality" htmlFor="area" required error={e.area?.message}><Input {...form.register('area')} {...fieldA11y('area', e.area?.message)} autoComplete="address-level3" /></FormField>
      <FormField label="City" htmlFor="city" required error={e.city?.message}><Input {...form.register('city')} {...fieldA11y('city', e.city?.message)} autoComplete="address-level2" /></FormField>
      <FormField label="State" htmlFor="state" required error={e.state?.message}><Input {...form.register('state')} {...fieldA11y('state', e.state?.message)} autoComplete="address-level1" /></FormField>
      <FormField label="Instructions for the technician" htmlFor="instructions" hint="Gate code, floor, parking" error={e.instructions?.message} className="sm:col-span-2"><Textarea {...form.register('instructions')} {...fieldA11y('instructions', e.instructions?.message)} rows={2} /></FormField>
      <div className="flex flex-col gap-2 sm:col-span-2">
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" leftIcon={<LocateFixed className="h-4 w-4" aria-hidden />} loading={geoState === 'busy'} onClick={useMyLocation}>Use my location</Button>
          <span className="text-sm text-muted">{lat != null && lng != null ? `Pinned at ${lat}, ${lng}` : 'Optional. Helps the technician find you faster.'}</span>
        </div>
        {geoState === 'error' && <InlineAlert tone="warning">We could not read your location. Check browser permissions or skip this step.</InlineAlert>}
      </div>
      <Checkbox className="sm:col-span-2" id="isDefault" label="Make this my default address" checked={form.watch('isDefault')} onCheckedChange={(v) => form.setValue('isDefault', v === true)} />
      {serverError && <InlineAlert tone="danger" className="sm:col-span-2">{serverError}</InlineAlert>}
      <div className="flex flex-col-reverse gap-2 sm:col-span-2 sm:flex-row sm:justify-end">
        {onCancel && <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>}
        <Button type="submit" loading={form.formState.isSubmitting}>{submitLabel}</Button>
      </div>
    </form>
  );
}
