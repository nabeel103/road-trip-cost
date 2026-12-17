"use client";
// Catches a crash in the page (a bad render, a browser without WebGL…) and offers a retry in the visitor's language,
// instead of Next's blank error screen.
import { useEffect } from "react";
import { useT } from "@/i18n/I18n.tsx";
import { Button, Notice } from "@/components/ui";

export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useT();
  useEffect(() => console.error(error), [error]);
  return (
    <main className="mx-auto max-w-xl p-6 grid gap-4">
      <Notice tone="danger" title={t.crash.title}>{t.crash.body}</Notice>
      <Button onClick={retry}>{t.error.retry}</Button>
    </main>
  );
}
