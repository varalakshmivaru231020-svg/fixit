import * as React from 'react';
import { useNavigate } from 'react-router';
import { Modal } from '@fixit/ui';
import { AuthFlow } from './AuthFlow';

interface AuthModalCtx { openAuth: (opts?: { next?: string; onDone?: () => void }) => void }
const Ctx = React.createContext<AuthModalCtx | null>(null);

export function AuthModalProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  const [next, setNext] = React.useState<string | undefined>();
  const doneRef = React.useRef<(() => void) | undefined>(undefined);
  const navigate = useNavigate();
  const openAuth = React.useCallback((opts?: { next?: string; onDone?: () => void }) => { setNext(opts?.next); doneRef.current = opts?.onDone; setOpen(true); }, []);
  return (
    <Ctx.Provider value={{ openAuth }}>
      {children}
      <Modal open={open} onOpenChange={setOpen} title="Log in or sign up" size="sm">
        <AuthFlow onSuccess={() => { setOpen(false); doneRef.current?.(); if (next) navigate(next); }} />
      </Modal>
    </Ctx.Provider>
  );
}
export function useAuthModal() {
  const c = React.useContext(Ctx);
  if (!c) throw new Error('useAuthModal must be used within AuthModalProvider');
  return c;
}
