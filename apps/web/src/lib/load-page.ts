/**
 * Opens one of our pages with a full load instead of the router. The payment page needs it:
 * a browser keeps the Content Security Policy of the page it loaded first, and only that
 * page may use Stripe.
 */
export function loadPage(path: `/${string}`): void {
  window.location.assign(path);
}
