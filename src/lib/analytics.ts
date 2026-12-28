type Gtag = (...args: unknown[]) => void;

declare global {
  interface Window {
    dataLayer: unknown[];
    gtag: Gtag;
  }
}

const measurementId = import.meta.env.VITE_FIREBASE_MEASUREMENT_ID?.trim();
let initialized = false;

/**
 * Initializes GA4 for the Firebase project's registered web app.
 * No names, email addresses, message contents, or other personal data are sent.
 */
export function initializeAnalytics(): void {
  if (initialized || typeof window === 'undefined' || !measurementId) return;
  initialized = true;

  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag(...args: unknown[]) {
    window.dataLayer.push(args);
  };

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
  script.onerror = () => {
    initialized = false;
  };
  document.head.appendChild(script);

  window.gtag('js', new Date());
  window.gtag('config', measurementId, {
    send_page_view: true,
    page_location: window.location.origin + window.location.pathname,
    page_title: document.title,
  });
}

/** Record privacy-safe product events; never pass personally identifying data. */
export function trackAnalyticsEvent(
  eventName: string,
  parameters: Record<string, string | number | boolean> = {},
): void {
  if (!initialized || typeof window === 'undefined') return;
  window.gtag('event', eventName, parameters);
}
