// Text with its key words highlighted: "Count **everyone**, children too." Plain module, so server pages use it too.
export const Rich = ({ children }: { children: string }) =>
  children.split("**").map((part, i) => (i % 2 ? <strong key={i} className="font-extrabold text-ink">{part}</strong> : part));
