import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ServiceArea } from '@fixit/api-client';
import { api } from './api';

export interface SelectedArea { areaId: string; name: string; city: string; pincode?: string }
const KEY = 'fixit.customer.area';
function load(): SelectedArea | null { try { const r = localStorage.getItem(KEY); return r ? (JSON.parse(r) as SelectedArea) : null; } catch { return null; } }

interface LocationCtx { area: SelectedArea | null; setArea: (a: SelectedArea | null) => void; areas: ServiceArea[]; openSelector: () => void; closeSelector: () => void; selectorOpen: boolean }
const Ctx = React.createContext<LocationCtx | null>(null);

export function LocationProvider({ children }: { children: React.ReactNode }) {
  const [area, setAreaState] = React.useState<SelectedArea | null>(load);
  const [selectorOpen, setOpen] = React.useState(false);
  const areasQ = useQuery({ queryKey: ['catalogue', 'areas'], queryFn: () => api.catalogue.areas(), staleTime: 60 * 60 * 1000 });
  const setArea = React.useCallback((a: SelectedArea | null) => {
    setAreaState(a);
    try { if (a) localStorage.setItem(KEY, JSON.stringify(a)); else localStorage.removeItem(KEY); } catch { /* ignore */ }
  }, []);
  // Default to the proposal's reference location when nothing is stored yet.
  React.useEffect(() => {
    if (area || !areasQ.data?.length) return;
    const def = areasQ.data.find((a) => /sudhama/i.test(a.name)) ?? areasQ.data[0];
    if (def) setArea({ areaId: def.id, name: def.name, city: def.city, pincode: def.pincodes[0] });
  }, [area, areasQ.data, setArea]);
  const value = React.useMemo<LocationCtx>(() => ({ area, setArea, areas: areasQ.data ?? [], selectorOpen, openSelector: () => setOpen(true), closeSelector: () => setOpen(false) }), [area, setArea, areasQ.data, selectorOpen]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export function useLocation() {
  const c = React.useContext(Ctx);
  if (!c) throw new Error('useLocation must be used within LocationProvider');
  return c;
}
