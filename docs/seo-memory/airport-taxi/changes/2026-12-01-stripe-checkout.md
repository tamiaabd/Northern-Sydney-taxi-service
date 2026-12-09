# 2026-12-01 · Airport Taxi Stripe checkout

| Decision context | Evidence |
| --- | --- |
| Scope | `airporttaxisydney.com` full booking form, checkout return, homepage payment FAQ, six policy pages, service and transfer pages that share payment copy, and 92 suburb FAQs. |
| Previous wording | `/payment-policy` said the website did not offer online card checkout. `/book` offered Pay to driver, Card and Cabcharge/TTSS. The previous live Hosting version `a94f1a1a991fc985` preserves those pages. |
| Decision | Offer Online card through the existing live Stripe account on `silver-texi` for trips entirely within six days. Stripe displays the exact fare before authorisation. The website adds zero surcharge. Instant booking continues to use Pay to driver. |
| Configuration | Disabled `onlinePaymentSurchargeEnabled` on `settings/fare_airport_taxi` only. The other fare fields matched the previous values. The common surcharge verification flag stayed false. Read-only live previews confirmed Airport Taxi checkout available with zero surcharge and Northern and Silver Cab still blocked by their existing surcharge settings. |
| Publication | Airport Taxi Hosting version `ced11485831dcfa9` released on 1 December 2026. Thirteen representative production URLs matched the built HTML. Across all 137 exported HTML files, the text diff was confined to payment copy, and titles, primary headings and canonical URLs matched the previous export. |
| Checkout evidence | The existing card configuration is active in Stripe live mode and the shared `checkout.session.completed` webhook is registered. The published booking form passed browser checks for the Stripe handoff and both return paths using mocked checkout calls. No live booking or charge was created during verification. |
| Search baseline | No new GSC metrics were collected for this functional and copy change. The [existing page register](../pages.md) and the prior Hosting version provide the wording baseline. The pending November regional measurement covers a separate rollout. |
| Review | On 29 December, check the first genuine authorisations and captures in shared analytics and compare actual queries for `/book`, `/payment-policy` and the changed FAQs using Airport Taxi's own GSC property. Account for the holiday period and extend observation if volume is low. |
| Rollback | Restore the previous Airport Taxi Hosting version. Restore the prior surcharge flag on `settings/fare_airport_taxi` only if rolling back Airport Taxi checkout availability. Preserve the shared Functions and already-authorised bookings. |
