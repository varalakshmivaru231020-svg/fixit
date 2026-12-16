import { MapPin } from 'lucide-react';
/** No Maps key in this build: embed OpenStreetMap when coordinates exist, else a labelled placeholder. */
export function MapPlaceholder({ lat, lng, label, className }: { lat?: number | null; lng?: number | null; label: string; className?: string }) {
  if (lat != null && lng != null) {
    const d = 0.01;
    const src = `https://www.openstreetmap.org/export/embed.html?bbox=${lng - d},${lat - d},${lng + d},${lat + d}&layer=mapnik&marker=${lat},${lng}`;
    return (
      <div className={className} style={{ aspectRatio: '16/9' }}>
        <iframe title={`Map showing ${label}`} src={src} className="h-full w-full rounded-[var(--radius-md)] border border-border" loading="lazy" />
        <p className="mt-1 text-xs text-muted">{lat.toFixed(5)}, {lng.toFixed(5)}</p>
      </div>
    );
  }
  return (
    <div role="img" aria-label={`Map placeholder for ${label}`} className={`flex items-center justify-center rounded-[var(--radius-md)] border border-dashed border-border-strong bg-surface-sunken text-sm text-muted ${className ?? ''}`} style={{ aspectRatio: '16/9' }}>
      <MapPin className="mr-2 h-5 w-5" aria-hidden />Live map appears once the technician shares location
    </div>
  );
}
