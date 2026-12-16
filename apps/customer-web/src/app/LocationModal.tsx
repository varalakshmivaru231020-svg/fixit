import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { MapPin } from 'lucide-react';
import { Button, FormField, InlineAlert, Input, Modal, fieldA11y, useToast } from '@fixit/ui';
import { api } from '@/lib/api';
import { useLocation } from '@/lib/location-store';
import { PINCODE, errorMessage } from '@/lib/utils';

const schema = z.object({ pincode: z.string().trim().regex(PINCODE, 'Enter a valid 6-digit pincode') });
type Form = z.infer<typeof schema>;

export function LocationModal() {
  const { area, areas, setArea, selectorOpen, closeSelector } = useLocation();
  const toast = useToast();
  const [result, setResult] = React.useState<{ serviceable: boolean; pincode: string } | null>(null);
  const form = useForm<Form>({ resolver: zodResolver(schema), defaultValues: { pincode: '' }, mode: 'onBlur' });
  const err = form.formState.errors.pincode?.message;

  const check = form.handleSubmit(async ({ pincode }) => {
    setResult(null);
    try {
      const r = await api.catalogue.checkArea(pincode);
      if (r.serviceable && r.area) { setArea({ areaId: r.area.id, name: r.area.name, city: r.area.city, pincode }); toast.success(`Showing services for ${r.area.name}`); closeSelector(); form.reset(); }
      else setResult({ serviceable: false, pincode });
    } catch (e) { toast.error('Could not check pincode', errorMessage(e)); }
  });

  return (
    <Modal open={selectorOpen} onOpenChange={(o) => { if (!o) { closeSelector(); setResult(null); } }} title="Choose your location" description="We show prices and slots for your area." size="sm">
      <form onSubmit={check} noValidate className="flex flex-col gap-4">
        <FormField label="Pincode" htmlFor="pincode" error={err} hint="6-digit PIN of your service address">
          <div className="flex gap-2">
            <Input {...form.register('pincode')} {...fieldA11y('pincode', err)} inputMode="numeric" maxLength={6} placeholder="560027" leftAddon={<MapPin className="h-4 w-4" aria-hidden />} />
            <Button type="submit" loading={form.formState.isSubmitting}>Check</Button>
          </div>
        </FormField>
        {result && !result.serviceable && <InlineAlert tone="warning" title={`We do not serve ${result.pincode} yet`}>Pick a nearby area below, or check back soon. We add new areas every month.</InlineAlert>}
      </form>
      {areas.length > 0 && (
        <div className="mt-5">
          <p className="mb-2 text-sm font-medium text-text">Popular areas</p>
          <ul className="flex flex-col divide-y divide-border rounded-[var(--radius-md)] border border-border">
            {areas.filter((a) => a.active).map((a) => (
              <li key={a.id}>
                <button type="button" onClick={() => { setArea({ areaId: a.id, name: a.name, city: a.city, pincode: a.pincodes[0] }); closeSelector(); }}
                  aria-current={area?.areaId === a.id ? 'true' : undefined}
                  className="flex min-h-[44px] w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-surface-sunken aria-[current=true]:bg-secondary-soft aria-[current=true]:font-medium">
                  <span>{a.name}, {a.city}</span><span className="text-xs text-muted">{a.pincodes.slice(0, 2).join(', ')}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  );
}
