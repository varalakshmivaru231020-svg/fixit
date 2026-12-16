import { LegalPage } from './LegalPage';
export default function TermsPage() {
  return <LegalPage title="Terms of service" updated="1 December 2026" sections={[
    { heading: 'Who we are', body: ['FixiT ("we", "us") operates a marketplace that connects customers with independent, verified home-service professionals ("technicians") and sells related products. These terms govern your use of the FixiT website and apps.', 'By creating an account or placing a booking you agree to these terms and to our Privacy policy.'] },
    { heading: 'Bookings and pricing', body: ['Prices shown before checkout are the standard price for the described scope of work. Additional charges (spare parts, extra work) are listed on each service page and are only added after you approve them in the app.', 'All prices include applicable taxes unless stated otherwise. A visit fee may apply if a booking is cancelled after the technician has arrived.'] },
    { heading: 'Cancellation and rescheduling', body: ['You may cancel or reschedule free of charge until the cut-off time shown on your booking. After the cut-off a cancellation fee, as displayed at checkout, may be deducted from any refund.', 'Refunds are returned to the original payment method within 5 to 7 working days.'] },
    { heading: 'Warranty', body: ['Workmanship on completed services is covered for the warranty period shown on the service page (typically 30 days). Parts carry the manufacturer warranty. To claim, raise a support ticket with your booking reference.'] },
    { heading: 'Your responsibilities', body: ['Provide accurate address and contact details, ensure safe access for the technician, and share the start OTP only when the technician is present. You are responsible for securing valuables during the visit.'] },
    { heading: 'Payments', body: ['Online payments are processed by a PCI-DSS compliant payment partner. FixiT never stores your full card details. Pay-after-service bookings must be settled with the technician through the app before the job is marked complete.'] },
    { heading: 'Liability', body: ['Technicians are independent contractors. FixiT verifies identity and skills but is not the employer of the technician. Our liability for any claim is limited to the amount paid for the booking in question, except where law provides otherwise.'] },
    { heading: 'Changes to these terms', body: ['We may update these terms. Material changes are notified in-app at least 14 days before they apply. Continued use after that date means you accept the new terms.'] },
    { heading: 'Contact', body: ['Questions about these terms: legal@fixit.example, or write to FixiT, Sudhama Nagar, Bengaluru 560027.'] },
  ]} />;
}
