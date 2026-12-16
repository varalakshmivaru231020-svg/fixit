import * as React from 'react';
import { ImageOff } from 'lucide-react';
import { cn } from '@fixit/ui';
/** Image with reserved aspect ratio (CLS-safe), lazy by default, graceful fallback. */
export function Img({ src, alt, ratio = '4/3', className, imgClassName, eager }: { src?: string | null; alt: string; ratio?: string; className?: string; imgClassName?: string; eager?: boolean }) {
  const [failed, setFailed] = React.useState(false);
  return (
    <div className={cn('relative overflow-hidden bg-surface-sunken', className)} style={{ aspectRatio: ratio }}>
      {src && !failed ? (
        <img src={src} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" onError={() => setFailed(true)} className={cn('absolute inset-0 h-full w-full object-cover', imgClassName)} />
      ) : (
        <div role="img" aria-label={alt} className="absolute inset-0 flex items-center justify-center text-subtle"><ImageOff className="h-8 w-8" aria-hidden /></div>
      )}
    </div>
  );
}
