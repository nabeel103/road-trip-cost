// Structured data for search engines. "<" is escaped, so no text can close the script tag.
export const JsonLd = ({ graph }: { graph: object[] }) => (
  <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c") }} />
);
