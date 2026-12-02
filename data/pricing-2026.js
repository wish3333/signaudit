/* SignAudit price book — list prices read from each vendor's own pricing page
 * on 2026-12-03, cross-checked against the vendors' published pricing notes and
 * two independent price trackers. Every page that shows a number reads it from
 * here, so a correction is made once.
 *
 * Conventions
 *   price           per seat, per month, in USD, by billing term
 *   envPerUserPerYear  allowance on annual terms (DocuSign counts per seat)
 *   envPerUserPerMonth allowance on monthly terms, or for vendors that meter monthly
 *   overage         per-envelope rate beyond the allowance; null = cannot be bought
 *   flat: true      one price for the whole account, not per seat
 */
window.SA = window.SA || {};

window.SA.pricing = {
  asOf: '2026-12-03',
  currency: 'USD',

  vendors: {
    docusign: {
      id: 'docusign',
      name: 'DocuSign',
      product: 'eSignature',
      commitment: true,
      terms: [
        { id: 'annual', label: 'Annual contract, paid up front', short: 'Annual, prepaid' },
        { id: 'annualMonthly', label: 'Annual contract, paid monthly', short: 'Annual, monthly' },
        { id: 'monthly', label: 'Monthly, no contract', short: 'Monthly, no contract' }
      ],
      defaultTerm: 'annualMonthly',
      defaultPlan: 'standard',
      plans: [
        {
          id: 'personal',
          name: 'Personal',
          seatsFixed: 1,
          envelopes: '5 a month',
          price: { annual: 10, annualMonthly: 11, monthly: 15 },
          envPerMonth: 5,
          overage: null,
          summary: 'One user, five envelopes a month, no extra envelopes for sale.'
        },
        {
          id: 'standard',
          name: 'Standard',
          envelopes: '100 per user a year',
          price: { annual: 25, annualMonthly: 30, monthly: 45 },
          envPerUserPerYear: 100,
          envPerUserPerMonth: 10,
          overage: {
            annual: 3.60, annualPrepay: 3.00,
            annualMonthly: 3.60, annualMonthlyPrepay: 3.00,
            monthly: 5.40, monthlyPrepay: 4.50
          },
          summary: 'Shared templates and commenting. The plan most small teams land on.'
        },
        {
          id: 'businessPro',
          name: 'Business Pro',
          envelopes: '100 per user a year',
          price: { annual: 40, annualMonthly: 45, monthly: 65 },
          envPerUserPerYear: 100,
          envPerUserPerMonth: 10,
          overage: {
            annual: 5.80, annualPrepay: 4.80,
            annualMonthly: 5.80, annualMonthlyPrepay: 4.80,
            monthly: 7.80, monthlyPrepay: 6.50
          },
          summary: 'Payments in the envelope, web forms, bulk send.'
        }
      ],
      addons: {
        sms: { rate: 0.36, unit: 'delivery', label: 'SMS delivery', note: 'From $0.36 a delivery; Standard and Business Pro only.' },
        idv: { rate: 2.40, unit: 'verification', label: 'ID verification', note: 'From $2.40 an attempt; Standard and Business Pro only.' }
      },
      refund: '30 days, once per customer, on an annual plan',
      renewal: 'Auto-renews for another 12 months',
      sources: [
        { label: 'DocuSign plans and pricing (annual and monthly tabs, read 2026-12-03)', url: 'https://ecom.docusign.com/plans-and-pricing/esignature' },
        { label: 'DocuSign: plans and pricing explained, updated October 2026', url: 'https://www.docusign.com/blog/docusign-plans-and-pricing' },
        { label: 'DocuSign overage FAQ', url: 'https://support.docusign.com/s/articles/FAQ-Docusign-overage-charges?language=en_US' }
      ]
    },

    dropboxsign: {
      id: 'dropboxsign',
      name: 'Dropbox Sign',
      product: 'Dropbox Sign',
      commitment: false,
      terms: [
        { id: 'yearly', label: 'Yearly billing', short: 'Yearly' },
        { id: 'monthly', label: 'Monthly billing', short: 'Monthly' }
      ],
      defaultTerm: 'yearly',
      defaultPlan: 'standard',
      plans: [
        {
          id: 'essentials',
          name: 'Essentials',
          seatsFixed: 1,
          envelopes: 'Unlimited requests',
          price: { yearly: 15, monthly: 20 },
          summary: 'One sender, unlimited signature requests.'
        },
        {
          id: 'standard',
          name: 'Standard',
          minSeats: 2,
          envelopes: 'Unlimited requests',
          price: { yearly: 25, monthly: 30 },
          summary: 'Team features, unlimited requests. Billed for at least two users.'
        }
      ],
      addons: null,
      refund: 'Cancel anytime; no annual contract',
      renewal: 'Renews each billing period until cancelled',
      sources: [
        { label: 'Dropbox Sign plans and pricing (read 2026-12-03)', url: 'https://sign.dropbox.com/products/dropbox-sign/pricing' }
      ]
    },

    boldsign: {
      id: 'boldsign',
      name: 'BoldSign',
      product: 'BoldSign eSignature',
      commitment: false,
      terms: [
        { id: 'yearly', label: 'Yearly billing', short: 'Yearly' },
        { id: 'monthly', label: 'Monthly billing', short: 'Monthly' }
      ],
      defaultTerm: 'yearly',
      defaultPlan: 'business',
      plans: [
        {
          id: 'growth',
          name: 'Growth',
          envelopes: '50 per user a month',
          price: { yearly: 5, monthly: 15 },
          envPerUserPerMonth: 50,
          overage: null,
          summary: 'Fifty envelopes per user a month. No pay-as-you-go on this plan.'
        },
        {
          id: 'business',
          name: 'Business',
          envelopes: 'Unlimited envelopes',
          price: { yearly: 15, monthly: 25 },
          summary: 'Unlimited envelopes, SSO, custom roles, signed HIPAA BAA on annual plans.'
        },
        {
          id: 'premium',
          name: 'Premium',
          envelopes: '250 a month, then $0.50',
          price: { yearly: 99, monthly: null },
          flat: true,
          yearlyOnly: true,
          envPerMonth: 250,
          overage: { yearly: 0.50, monthly: null },
          summary: 'One flat price for unlimited users, 250 envelopes a month, $0.50 each after.'
        }
      ],
      addons: null,
      refund: 'Cancel before the renewal date; fees are non-refundable',
      renewal: 'Renews automatically at the price in effect on the first day of the new cycle',
      sources: [
        { label: 'BoldSign eSignature pricing (yearly and monthly tabs, read 2026-12-03)', url: 'https://boldsign.com/electronic-signature-pricing/' },
        { label: 'BoldSign add-ons by plan', url: 'https://support.boldsign.com/kb/article/24677/available-add-ons-across-boldsign-plans' }
      ]
    },

    signwell: {
      id: 'signwell',
      name: 'SignWell',
      product: 'SignWell',
      commitment: false,
      terms: [
        { id: 'yearly', label: 'Yearly billing', short: 'Yearly' },
        { id: 'monthly', label: 'Monthly billing', short: 'Monthly' }
      ],
      defaultTerm: 'yearly',
      defaultPlan: 'business',
      plans: [
        {
          id: 'light',
          name: 'Light',
          envelopes: 'Unlimited documents',
          price: { yearly: 10, monthly: 12 },
          summary: 'One sender, unlimited documents, template links and bulk send.'
        },
        {
          id: 'business',
          name: 'Business',
          envelopes: 'Unlimited documents',
          includedSeats: 3,
          price: { yearly: 30, monthly: 36 },
          extraSeat: { yearly: 12, monthly: 15 },
          summary: 'Three senders included, unlimited documents, 50 SMS credits a month.'
        }
      ],
      addons: null,
      refund: 'No annual contract; cancel anytime',
      renewal: 'Renews each billing period until cancelled',
      sources: [
        { label: 'SignWell pricing (read 2026-12-03)', url: 'https://www.signwell.com/pricing/' },
        { label: 'SignWell billing FAQ: no annual contract required', url: 'https://www.signwell.com/pricing/' }
      ]
    }
  },

  /* The order alternatives appear in, and the line that sells each one. */
  alternativeOrder: ['boldsign', 'signwell', 'dropboxsign'],
  alternativeLine: {
    boldsign: 'No annual contract. Business adds unlimited envelopes, SSO and custom roles.',
    signwell: 'Unlimited documents on every paid plan, no annual contract.',
    dropboxsign: 'Unlimited signature requests on both paid plans; Standard bills at least two users.'
  }
};
