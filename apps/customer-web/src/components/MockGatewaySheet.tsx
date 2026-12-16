import * as React from 'react';
import { ShieldCheck } from 'lucide-react';
import { Button, Drawer, InlineAlert, formatMoney } from '@fixit/ui';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/utils';

export interface GatewayPayment { gatewayOrderId: string; amount: number; key: string }
/**
 * Stand-in for the Razorpay/PayU checkout sheet. No real gateway SDK is loaded: the user confirms,
 * we post a fake payment id + signature to payments.verify and trust ONLY the server's answer.
 */
export function MockGatewaySheet({ payment, bookingId, orderId, open, onOpenChange, onPaid, onFailed }: { payment: GatewayPayment | null; bookingId?: string; orderId?: string; open: boolean; onOpenChange: (o: boolean) => void; onPaid: () => void; onFailed: (message: string) => void }) {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const pay = async (simulateFailure = false) => {
    if (!payment) return;
    setBusy(true); setError(null);
    try {
      const r = await api.payments.verify({ bookingId, orderId, gatewayOrderId: payment.gatewayOrderId, gatewayPaymentId: simulateFailure ? 'pay_fail_mock' : `pay_mock_${Date.now()}`, signature: simulateFailure ? 'invalid' : `sig_mock_${payment.gatewayOrderId}` });
      if (r.status === 'PAID') { onPaid(); onOpenChange(false); }
      else { const m = `Payment ${r.status.toLowerCase().replace('_', ' ')}.`; setError(m); onFailed(m); }
    } catch (e) { const m = errorMessage(e, 'Payment could not be verified.'); setError(m); onFailed(m); }
    finally { setBusy(false); }
  };
  return (
    <Drawer open={open} onOpenChange={onOpenChange} side="bottom" title="Secure payment" description="Test gateway. No money moves in this build." locked={busy}
      footer={<><Button variant="ghost" disabled={busy} onClick={() => void pay(true)}>Simulate failure</Button><Button variant="accent" size="lg" loading={busy} onClick={() => void pay()}>Pay {payment ? formatMoney(payment.amount) : ''}</Button></>}>
      <div className="mx-auto flex max-w-md flex-col gap-4">
        <div className="flex items-center gap-3 rounded-[var(--radius-md)] bg-surface-sunken p-4">
          <ShieldCheck className="h-8 w-8 text-success" aria-hidden />
          <div><p className="text-sm font-semibold">Order {payment?.gatewayOrderId}</p><p className="text-xs text-muted">Key {payment?.key}. Verified server-side after you pay.</p></div>
        </div>
        {error && <InlineAlert tone="danger" title="Payment failed">{error}</InlineAlert>}
      </div>
    </Drawer>
  );
}
