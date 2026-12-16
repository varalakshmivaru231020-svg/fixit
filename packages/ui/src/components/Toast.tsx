import * as React from 'react';
import { Toast as RToast } from 'radix-ui';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { cn } from '../lib/cn';

type ToastTone = 'success' | 'error' | 'info';
interface ToastMsg { id: number; title: string; description?: string; tone: ToastTone }
interface ToastApi { toast: (t: Omit<ToastMsg, 'id'>) => void; success: (title: string, description?: string) => void; error: (title: string, description?: string) => void; info: (title: string, description?: string) => void }
const Ctx = React.createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<ToastMsg[]>([]);
  const api = React.useMemo<ToastApi>(() => {
    const push = (t: Omit<ToastMsg, 'id'>) => setItems((s) => [...s.slice(-3), { ...t, id: Date.now() + Math.random() }]);
    return { toast: push, success: (title, description) => push({ title, description, tone: 'success' }), error: (title, description) => push({ title, description, tone: 'error' }), info: (title, description) => push({ title, description, tone: 'info' }) };
  }, []);
  const icons = { success: <CheckCircle2 className="h-5 w-5 text-success" />, error: <AlertCircle className="h-5 w-5 text-danger" />, info: <Info className="h-5 w-5 text-info" /> };
  return (
    <Ctx.Provider value={api}>
      <RToast.Provider swipeDirection="right" duration={4500}>
        {children}
        {items.map((t) => (
          <RToast.Root key={t.id} onOpenChange={(o) => { if (!o) setItems((s) => s.filter((x) => x.id !== t.id)); }}
            className={cn('flex items-start gap-3 rounded-[var(--radius-md)] border border-border bg-surface p-4 shadow-lg data-[state=open]:animate-[fx-slide-left_var(--duration-slow)_var(--ease-emphasized)] data-[swipe=end]:animate-[fx-fade-out_var(--duration-base)_ease-in]')}>
            <span aria-hidden>{icons[t.tone]}</span>
            <div className="min-w-0 flex-1">
              <RToast.Title className="text-sm font-semibold text-text">{t.title}</RToast.Title>
              {t.description && <RToast.Description className="mt-0.5 text-sm text-muted">{t.description}</RToast.Description>}
            </div>
            <RToast.Close aria-label="Dismiss" className="rounded p-1 text-subtle hover:text-text"><X className="h-4 w-4" /></RToast.Close>
          </RToast.Root>
        ))}
        <RToast.Viewport className="fixed bottom-4 right-4 z-[80] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2 outline-none" />
      </RToast.Provider>
    </Ctx.Provider>
  );
}
export function useToast() {
  const c = React.useContext(Ctx);
  if (!c) throw new Error('useToast must be used within ToastProvider');
  return c;
}
