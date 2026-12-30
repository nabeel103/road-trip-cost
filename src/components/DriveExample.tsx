// A real answer on the home page, in its first HTML: what one motorway costs today, and where to read more.
import { DICTS } from "@/i18n/index.ts";
import { PAGE_WORDS } from "@/i18n/pages.ts";
import type { Locale } from "@/i18n/locales.ts";
import { SEDAN, mainMotorway, motorwayCost } from "@/lib/motorways.ts";
import { getRefData } from "@/lib/refdata.ts";
import { named } from "./format";
import { PageLinks } from "./PageShell";
import { Rich } from "./Rich";

export async function DriveExample({ lang }: { lang: Locale }) {
  const t = DICTS[lang], w = PAGE_WORDS[lang].example, ref = await getRefData();
  const road = mainMotorway(ref), { fuel, toll, total } = motorwayCost(road, ref);
  return (
    <section className="relative z-10 border-t border-line bg-surface">
      <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4 px-5 py-14 sm:px-8">
        {toll != null && total != null && <>
          <h2 className="font-display text-4xl font-extrabold tracking-tight text-balance m-0">{w.title}</h2>
          <p className="m-0 max-w-[62ch] text-lg text-muted"><Rich>{w.body({ road: named(t, road.name), km: t.km(road.lengthKm), vehicle: t.vehicles[SEDAN.id].name, fuel: t.rs(fuel), toll: t.rs(toll), total: t.rs(total), each: t.rs(total / 4) })}</Rich></p>
          <p className="m-0 max-w-[62ch] text-sm text-muted">{w.note}</p>
        </>}
        <PageLinks lang={lang} not={["/sources", "/privacy"]} />
      </div>
    </section>
  );
}
