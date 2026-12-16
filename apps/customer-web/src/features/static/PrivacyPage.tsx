import { LegalPage } from './LegalPage';
export default function PrivacyPage() {
  return <LegalPage title="Privacy policy" updated="1 December 2026" sections={[
    { heading: 'What we collect', body: ['Account data: mobile number, name and optional email. Booking data: service addresses, instructions, photos the technician uploads, and payment records (never full card numbers). Device data: app version, device type and, with your permission, approximate location to check serviceability.'] },
    { heading: 'Why we use it', body: ['To fulfil bookings and orders, assign the nearest qualified technician, process payments and refunds, send booking updates by SMS, push and email, prevent fraud and comply with tax law. With your consent we also send offers; you can opt out any time from Notifications.'] },
    { heading: 'Who we share it with', body: ['The technician assigned to your booking sees your name, service address and a masked phone number routed through our system. Payment partners receive the amount and a reference. We never sell personal data.'] },
    { heading: 'Location', body: ['Live technician tracking shows the technician\'s location to you during a booking. Your own location is used only when you tap "Use my location" to pin an address, and is stored with that address.'] },
    { heading: 'Retention', body: ['Account data is kept while your account is active and deleted within 30 days of a deletion request. Invoices and transaction records are retained for 8 years as required under Indian tax law.'] },
    { heading: 'Your rights', body: ['You can view and edit your profile and addresses in Account, download invoices from each booking, and request deletion from Account > Delete account. For anything else contact privacy@fixit.example.'] },
    { heading: 'Cookies and storage', body: ['The website stores your session, chosen location and guest cart in your browser\'s local storage. We use no third-party advertising cookies.'] },
    { heading: 'Changes', body: ['We will notify you in-app before material changes to this policy take effect.'] },
  ]} />;
}
