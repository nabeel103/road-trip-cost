// Product analytics: counts what visitors do (trips worked out, links shared, savings tapped), never who they are.
// Plausible (cookieless, no consent banner needed), loaded in the layout only when NEXT_PUBLIC_PLAUSIBLE_DOMAIN is set;
// without it this does nothing.
type Props = Record<string, string | number | boolean>;
declare global { interface Window { plausible?: (event: string, options?: { props?: Props }) => void } }

export const track = (event: string, props?: Props) => window.plausible?.(event, props && { props });
