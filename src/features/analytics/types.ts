export type AnalyticsScope = "allWebsite" | "taxiBookings";

export type AnalyticsSource =
  | "google_ads"
  | "google_organic"
  | "direct"
  | "referral"
  | "other";

export type AnalyticsCampaign = "campaign_not_provided" | "not_applicable";

export type AnalyticsLandingCategory = "homepage" | "contact" | "about" | "legal" | "other";

export type AnalyticsFunnelStep =
  | "contact_details"
  | "driver_instructions"
  | "review_payment";

export type BrowserAnalyticsEventType =
  | "website_visited"
  | "service_activated"
  | "form_started"
  | "funnel_step_viewed"
  | "call_clicked";

export interface BrowserAnalyticsEvent {
  schemaVersion: 2;
  eventId: string;
  type: BrowserAnalyticsEventType;
  occurredAt: string;
  scope?: AnalyticsScope;
  stepKey?: AnalyticsFunnelStep;
  acquisition?: {
    source: AnalyticsSource;
    campaign: AnalyticsCampaign;
    landingCategory: AnalyticsLandingCategory;
  };
}

export interface AnalyticsBatchResult {
  accepted: number;
  rejected: number;
  duplicateBatch: boolean;
  acceptedEventIds: string[];
  duplicateEventIds: string[];
  rejectedEventIds: string[];
}
