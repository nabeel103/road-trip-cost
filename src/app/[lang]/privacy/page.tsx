// What the site keeps and who else sees it. AdSense requires this page. The words live here, not in the dictionaries,
// because those are sent to every visitor's browser. Keep it true: change it when what the site stores or loads changes.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DICTS } from "@/i18n/index.ts";
import { isLocale, plain, type Locale } from "@/i18n/locales.ts";
import { ADSENSE_CLIENT } from "@/lib/ads.ts";
import { CRASH_REPORTS } from "@/components/crash.ts";
import { pageMetadata } from "@/lib/site.ts";
import { PageShell, Paragraph, TextSection } from "@/components/PageShell";

type Words = { intro: string; sections: [string, string][]; analytics: [string, string]; crashes: [string, string]; ads: [string, string]; links: [string, string][] };
const WORDS: Record<Locale, Words> = {
  en: {
    intro: "You can plan a trip **without an account**. This is what happens to what you enter.",
    sections: [
      ["Your trips", "Your last three trips are saved in your browser, **on this device only**. Clearing this site's data in your browser removes them. A trip's link holds its places and answers, so anyone you send it to can see them."],
      ["Google Maps", "Places you search for and the routes you plan are **sent to Google** to find them, measure the road and draw the map. Google's privacy policy covers what it does with them."],
      ["Our server", "Your IP address is used **for a short time** to count requests and stop misuse. Routes are kept for a while so they need not be worked out again, without who asked for them. Our hosting company may keep ordinary access logs."],
    ],
    analytics: ["Visitor counts", "We count visits and actions, such as a trip worked out or a link shared, with Plausible. It uses **no cookies**, and does not identify you."],
    crashes: ["Error reports", "If the page breaks, a report goes to **Google Firebase Crashlytics** so we can fix it: the technical details of the error, your browser type, and a random ID kept in your browser, which does not hold your name. Nothing is sent when nothing breaks."],
    ads: ["Advertising", "We show ads from Google AdSense. Third-party vendors, including Google, **use cookies** to serve ads based on your earlier visits to this site or other sites. Google's advertising cookies let it and its partners show you ads based on those visits. The address of the page an ad is on, which can include your trip, is sent to Google. You can turn off personalised ads in Google's Ads Settings, or for other vendors at aboutads.info."],
    links: [["Google Ads Settings", "https://www.google.com/settings/ads"], ["aboutads.info", "https://www.aboutads.info/choices/"], ["How Google uses data from sites like this", "https://policies.google.com/technologies/partner-sites"]],
  },
  ur: {
    intro: "سفر پلان کرنے کے لیے **اکاؤنٹ ضروری نہیں**۔ آپ جو کچھ لکھتے ہیں اس کا کیا ہوتا ہے، یہاں پڑھیں۔",
    sections: [
      ["آپ کے سفر", "آپ کے آخری تین سفر **صرف اسی ڈیوائس پر**، آپ کے براؤزر میں محفوظ ہوتے ہیں۔ براؤزر سے اس سائٹ کا ڈیٹا صاف کریں تو وہ مٹ جاتے ہیں۔ سفر کے لنک میں اس کی جگہیں اور جواب ہوتے ہیں، اس لیے جسے آپ لنک بھیجیں وہ انہیں دیکھ سکتا ہے۔"],
      ["گوگل میپس", "آپ جو جگہیں تلاش کرتے ہیں اور جو راستے پلان کرتے ہیں، وہ **گوگل کو بھیجے جاتے ہیں** تاکہ جگہ ملے، فاصلہ معلوم ہو اور نقشہ بنے۔ گوگل ان کا کیا کرتا ہے، یہ اس کی پرائیویسی پالیسی میں ہے۔"],
      ["ہمارا سرور", "غلط استعمال روکنے اور درخواستیں گننے کے لیے آپ کا آئی پی ایڈریس **تھوڑی دیر** استعمال ہوتا ہے۔ راستے کچھ عرصہ محفوظ رہتے ہیں تاکہ دوبارہ حساب نہ کرنا پڑے، مگر یہ نہیں کہ کس نے پوچھا۔ ہماری ہوسٹنگ کمپنی عام رسائی کا ریکارڈ رکھ سکتی ہے۔"],
    ],
    analytics: ["آنے والوں کی گنتی", "ہم Plausible سے وزٹ اور کام گنتے ہیں، جیسے سفر کا حساب یا لنک شیئر کرنا۔ یہ **کوکیز استعمال نہیں کرتا**، اور آپ کی شناخت نہیں کرتا۔"],
    crashes: ["خرابی کی رپورٹ", "اگر صفحہ خراب ہو جائے تو ایک رپورٹ **Google Firebase Crashlytics** کو جاتی ہے تاکہ ہم اسے ٹھیک کر سکیں: خرابی کی تکنیکی تفصیل، آپ کے براؤزر کی قسم، اور آپ کے براؤزر میں رکھی گئی ایک بے ترتیب آئی ڈی، جس میں آپ کا نام نہیں ہوتا۔ کچھ خراب نہ ہو تو کچھ نہیں بھیجا جاتا۔"],
    ads: ["اشتہارات", "ہم Google AdSense کے اشتہار دکھاتے ہیں۔ گوگل سمیت تیسرے فریق **کوکیز کے ذریعے** اس سائٹ یا دوسری سائٹس پر آپ کے پچھلے وزٹ کی بنیاد پر اشتہار دکھاتے ہیں۔ گوگل کی اشتہاری کوکیز اسے اور اس کے شراکت داروں کو ان وزٹس کے مطابق اشتہار دکھانے دیتی ہیں۔ جس صفحے پر اشتہار ہو اس کا پتہ، جس میں آپ کا سفر شامل ہو سکتا ہے، گوگل کو بھیجا جاتا ہے۔ ذاتی نوعیت کے اشتہار آپ گوگل کی Ads Settings میں، یا دوسرے فریقوں کے لیے aboutads.info پر بند کر سکتے ہیں۔"],
    links: [["Google Ads Settings", "https://www.google.com/settings/ads"], ["aboutads.info", "https://www.aboutads.info/choices/"], ["گوگل ایسی سائٹس کا ڈیٹا کیسے استعمال کرتا ہے", "https://policies.google.com/technologies/partner-sites"]],
  },
};

export async function generateMetadata({ params }: PageProps<"/[lang]/privacy">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const { privacy, appName } = DICTS[lang];
  return pageMetadata(lang, "/privacy", { title: `${privacy} | ${appName}`, description: plain(WORDS[lang].intro), siteName: appName });
}

export default async function Privacy({ params }: PageProps<"/[lang]/privacy">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const t = DICTS[lang], w = WORDS[lang];
  const sections = [...w.sections, ...(process.env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN ? [w.analytics] : []), ...(CRASH_REPORTS ? [w.crashes] : []), ...(ADSENSE_CLIENT ? [w.ads] : [])];
  return (
    <PageShell lang={lang} path="/privacy" title={t.privacy} intro={w.intro}>
        {sections.map(([title, body]) => <TextSection key={title} title={title}><Paragraph>{body}</Paragraph></TextSection>)}
        {ADSENSE_CLIENT && (
          <ul className="m-0 list-none p-0">
            {w.links.map(([name, href]) => <li key={href}><a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-brand underline">{name}</a></li>)}
          </ul>
        )}
    </PageShell>
  );
}
