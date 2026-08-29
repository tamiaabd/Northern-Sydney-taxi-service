# Online card surcharge rollout

The website surcharge is controlled by `settings/fare.onlinePaymentSurchargeEnabled` and
`settings/fare.onlinePaymentSurchargePercent`. Functions clamp the percentage to 0-5%.

Online surcharge checkout also requires
`STRIPE_SURCHARGE_PAYMENT_METHOD_CONFIGURATION_ID`. This must identify the reviewed Stripe
Payment Method Configuration containing only supported card and card-backed wallet methods.
Checkout deliberately omits `payment_method_types` so Stripe can rank the eligible methods in
that configuration dynamically.

## Required release checks

- Confirm the current NSW booked-taxi non-cash surcharge cap, GST treatment, and nearest-cent
  rounding rule against the current Transport for NSW fares order.
- Confirm current Stripe and card-network merchant rules for the business and every enabled
  method in the dedicated Payment Method Configuration.
- Verify booking review, email, SMS, payment, refund, and policy disclosures.
- Verify Pay to Driver and externally handled Cabcharge receive no website surcharge.
- Test full and repeated partial refunds and reconcile ride fare, surcharge, and gross totals.

## 1 October 2026 gate

From 1 October 2026, Functions disable surcharge-enabled online checkout unless the checks above
have been completed and recorded for that release. Only then set
`ONLINE_SURCHARGE_OCTOBER_2026_VERIFIED=true`. Leaving it unset or false is the kill switch.

The verification record must include written confirmation from Stripe or the applicable payment
service provider that every enabled card network and wallet method permits this taxi merchant to
continue applying the disclosed surcharge after 30 September 2026. The NSW 5% cap alone is not
enough to satisfy card-network or merchant-contract rules. If that confirmation is absent, keep the
verification flag unset, disable the surcharge setting, and remove surcharge notices from customer
materials before re-enabling online checkout.

References:

- Transport for NSW, Point to Point Transport (Fares) Order 2025 No. 2:
  https://www.transport.nsw.gov.au/system/files/media/documents/2025/ptp-transport-fares-order-2025-no-2_0.pdf
- ACCC card surcharge guidance: https://www.accc.gov.au/business/pricing/card-surcharges
- Stripe Payment Method Configurations:
  https://docs.stripe.com/payments/payment-method-configurations
