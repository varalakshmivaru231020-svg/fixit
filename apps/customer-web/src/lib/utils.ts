import * as React from 'react';
import { HttpError } from '@fixit/api-client';

/** Human-readable message from any thrown value (prefers the server message). */
export function errorMessage(e: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (e instanceof HttpError) return e.body?.message ?? (e.isNetwork ? 'Network error. Check your connection.' : fallback);
  if (e instanceof Error && e.message) return e.message;
  return fallback;
}

export function useDebouncedValue<T>(value: T, delay = 300): T {
  const [v, setV] = React.useState(value);
  React.useEffect(() => { const t = setTimeout(() => setV(value), delay); return () => clearTimeout(t); }, [value, delay]);
  return v;
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60); const m = minutes % 60;
  return m ? `${h} hr ${m} min` : `${h} hr${h > 1 ? 's' : ''}`;
}

export function toDateInput(d: Date): string {
  const y = d.getFullYear(); const m = String(d.getMonth() + 1).padStart(2, '0'); const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function nextDays(n: number): Date[] {
  const out: Date[] = []; const base = new Date(); base.setHours(0, 0, 0, 0);
  for (let i = 0; i < n; i++) { const d = new Date(base); d.setDate(base.getDate() + i); out.push(d); }
  return out;
}

export const INDIA_PHONE = /^[6-9]\d{9}$/;
export const PINCODE = /^[1-9]\d{5}$/;

export function downloadText(filename: string, content: string, type = 'text/plain') {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}

export function icsForBooking(b: { reference: string; scheduledStart: string; scheduledEnd: string; items: { serviceName: string }[]; address: { line1: string; area: string; city: string } }) {
  const fmt = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//FixiT//Booking//EN', 'BEGIN:VEVENT',
    `UID:${b.reference}@fixit`, `DTSTAMP:${fmt(new Date().toISOString())}`, `DTSTART:${fmt(b.scheduledStart)}`, `DTEND:${fmt(b.scheduledEnd)}`,
    `SUMMARY:FixiT: ${b.items.map((i) => i.serviceName).join(', ')}`, `LOCATION:${b.address.line1}, ${b.address.area}, ${b.address.city}`,
    `DESCRIPTION:Booking ${b.reference}. Keep your start OTP ready for the technician.`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
}
