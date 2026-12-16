import { z } from 'zod';
export const reviewStepSchema = z.object({
  instructions: z.string().trim().max(300, 'Keep instructions under 300 characters'),
  terms: z.literal(true, { errorMap: () => ({ message: 'Please accept the terms to continue' }) }),
});
export type ReviewStepForm = z.infer<typeof reviewStepSchema>;
export const PAYMENT_METHOD_LABELS: Record<string, { label: string; description: string }> = {
  UPI: { label: 'UPI', description: 'Google Pay, PhonePe, Paytm and any UPI app' },
  CARD: { label: 'Credit or debit card', description: 'Visa, Mastercard, RuPay, Amex' },
  NETBANKING: { label: 'Net banking', description: 'All major Indian banks' },
  WALLET: { label: 'Wallet', description: 'Paytm, Amazon Pay, Mobikwik' },
  PAY_AFTER_SERVICE: { label: 'Pay after service', description: 'Pay the technician by UPI or cash once the job is done' },
};
