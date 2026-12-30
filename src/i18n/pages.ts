// Words of the pages search engines land on (tolls, petrol price, about) and of the home page's worked example.
// Not in the dictionaries, because those are sent to every visitor's browser. Figures always come in as arguments.
import type { Locale } from "./locales.ts";

type Example = { road: string; km: string; vehicle: string; fuel: string; toll: string; total: string; each: string };
type PageWords = {
  example: { title: string; body: (x: Example) => string; note: string };
  tolls: {
    metaTitle: string; metaDescription: (car: string) => string; title: string;
    answer: (x: { road: string; car: string; wagon: string | null; km: string }) => string;
    tableTitle: string; tableNote: (vehicle: string, average: string, price: string) => string;
    cols: { road: string; car: string; wagon: string; petrol: string; total: string };
    unknown: string; questions: (x: { gtFare: string | null; missing: string }) => [string, string][];
  };
  fuel: {
    metaTitle: string; metaDescription: (petrol: string, diesel: string, date: string) => string; title: string;
    answer: (petrol: string, diesel: string, date: string) => string;
    tableTitle: string; tableNote: string; cols: { car: string; fuel: string; average: string; per100: string };
    questions: [string, string][];
  };
  about: { metaTitle: string; metaDescription: string; title: string; intro: string; sections: [string, string][]; contact: string; contactBody: string };
};

export const PAGE_WORDS: Record<Locale, PageWords> = {
  en: {
    example: {
      title: "What does a motorway drive cost?",
      body: (x) => `Driving the whole **${x.road}** (${x.km}) in a ${x.vehicle.toLowerCase()} costs about **${x.total} one way**: ${x.fuel} for petrol and ${x.toll} in tolls. Split between four people, that is ${x.each} each.`,
      note: "For the motorway only, at today's prices. Plan your trip above to add city roads, Hotel and Food.",
    },
    tolls: {
      metaTitle: "Pakistan Motorway Toll Tax: M-1, M-2, M-3, M-4, M-5 Rates",
      metaDescription: (car) => `Motorway toll rates in Pakistan with M-Tag: ${car} by car on the M-2 Lahore to Islamabad, plus M-1, M-3, M-4, M-5, M-14 and Hazara, with petrol cost for each.`,
      title: "Motorway toll tax in Pakistan",
      answer: (x) => `A car pays **${x.car}** to drive the whole ${x.road} (${x.km}) one way with an M-Tag${x.wagon ? `, and a wagon pays **${x.wagon}**` : ""}. A return trip pays twice.`,
      tableTitle: "Toll and petrol for each motorway",
      tableNote: (vehicle, average, price) => `For the full length, one way. Petrol is for a ${vehicle.toLowerCase()} at ${average}, with petrol at ${price}.`,
      cols: { road: "Motorway", car: "Car toll", wagon: "Wagon toll", petrol: "Petrol", total: "Car, in total" },
      unknown: "Not known",
      questions: ({ gtFare, missing }) => [
        ["What if I drive only part of a motorway?", "You pay for the distance between where you enter and where you leave. The calculator works out that part for your trip."],
        ...(gtFare ? [["How much is the toll on GT Road (N-5)?", `GT Road and other national highways have toll plazas instead. We count about ${gtFare} for a car at each plaza you pass. This is an estimate, so check the board at the plaza.`] as [string, string]] : []),
        ["Which motorways have no rate here?", `We found no current rate for ${missing}. Trips on these roads warn you that their tolls are not in the total.`],
      ],
    },
    fuel: {
      metaTitle: "Petrol Price in Pakistan Today and Cost per 100 km",
      metaDescription: (petrol, diesel, date) => `Petrol is ${petrol} and diesel ${diesel} in Pakistan, from ${date}. See what 100 km costs in Alto, Corolla, City, Civic, Fortuner and more.`,
      title: "Petrol price in Pakistan today",
      answer: (petrol, diesel, date) => `Petrol is **${petrol}** and diesel is **${diesel}** in Pakistan. The latest price we hold took effect on ${date}.`,
      tableTitle: "What 100 km costs, car by car",
      tableNote: "At the prices above and a typical highway average with a loaded car. Your own average may differ.",
      cols: { car: "Car", fuel: "Fuel", average: "Average", per100: "Cost of 100 km" },
      questions: [
        ["Who sets the petrol price?", "OGRA, Pakistan's oil and gas regulator, which can change it on any working day. We check for a new price through the day."],
        ["Why does my pump charge a little more?", "Stations can add a small delivery charge. Hi-octane is priced by each company, so it is not listed here."],
        ["How do I work out petrol for a trip?", "Divide the distance by your car's average, then multiply by the price. For 300 km at 15 km a litre you need 20 litres."],
      ],
    },
    about: {
      metaTitle: "About Road Trip Cost: How We Work Out Your Trip",
      metaDescription: "What Road Trip Cost does, where its fuel, toll, hotel and food figures come from, and which of them are only estimates.",
      title: "About Road Trip Cost",
      intro: "Road Trip Cost is a **free calculator** that works out what a trip by road will cost, before you go.",
      sections: [
        ["Why it exists", "Fuel is only part of a road trip. Tolls, Hotel and Food add up too, and it is hard to split it all fairly. This site puts them in **one total**, with each person's share."],
        ["Where the figures come from", "Fuel prices in Pakistan are OGRA's. Motorway tolls are NHA rates, as reported in the press. Distances come from Google Maps. Fuel prices and tolls show their **date and source**."],
        ["What is an estimate", "Hotel, Food and parking are **typical figures we chose**, and some tolls are not confirmed yet. These are marked as estimates, and you can enter your own Fuel, Hotel and Food prices."],
        ["Independent", "This site is not run by OGRA, NHA or Google. Always check the pump price and the board at the toll plaza."],
      ],
      contact: "Found a wrong figure?",
      contactBody: "Tell us which figure is wrong and where you saw the right one:",
    },
  },
  ur: {
    example: {
      title: "موٹروے کے سفر پر کتنا خرچ آتا ہے؟",
      body: (x) => `پوری **${x.road}** (${x.km}) پر ${x.vehicle} میں **ایک طرف کا خرچ تقریباً ${x.total}** ہے: پیٹرول ${x.fuel} اور ٹول ${x.toll}۔ چار افراد میں تقسیم کریں تو ${x.each} فی کس۔`,
      note: "یہ صرف موٹروے کا خرچ ہے، آج کی قیمتوں پر۔ شہر کی سڑکیں، ہوٹل اور کھانا شامل کرنے کے لیے اوپر اپنا سفر پلان کریں۔",
    },
    tolls: {
      metaTitle: "پاکستان موٹروے ٹول ٹیکس: M-1، M-2، M-3، M-4، M-5 ریٹ",
      metaDescription: (car) => `پاکستان کی موٹرویز کے ایم ٹیگ ٹول ریٹ: لاہور سے اسلام آباد M-2 پر کار کا ٹول ${car}، اور M-1، M-3، M-4، M-5، M-14 اور ہزارہ موٹروے، پیٹرول کے خرچ کے ساتھ۔`,
      title: "پاکستان میں موٹروے کا ٹول ٹیکس",
      answer: (x) => `ایم ٹیگ کے ساتھ پوری ${x.road} (${x.km}) پر ایک طرف کار کا ٹول **${x.car}** ہے${x.wagon ? `، اور ویگن کا **${x.wagon}**` : ""}۔ آنے جانے پر ٹول دو بار لگتا ہے۔`,
      tableTitle: "ہر موٹروے کا ٹول اور پیٹرول",
      tableNote: (vehicle, average, price) => `پوری لمبائی، ایک طرف۔ پیٹرول کا حساب ${vehicle} کے لیے ہے: ایوریج ${average}، قیمت ${price}۔`,
      cols: { road: "موٹروے", car: "کار کا ٹول", wagon: "ویگن کا ٹول", petrol: "پیٹرول", total: "کار کا کل خرچ" },
      unknown: "معلوم نہیں",
      questions: ({ gtFare, missing }) => [
        ["اگر موٹروے کے صرف کچھ حصے پر سفر کریں؟", "آپ داخلے سے اخراج تک کے فاصلے کا ٹول دیتے ہیں۔ کیلکولیٹر آپ کے سفر کے مطابق اسی حصے کا حساب لگاتا ہے۔"],
        ...(gtFare ? [["جی ٹی روڈ (N-5) پر ٹول کتنا ہے؟", `جی ٹی روڈ اور دوسری قومی شاہراہوں پر ٹول پلازے ہیں۔ ہم ہر پلازہ پر کار کے تقریباً ${gtFare} گنتے ہیں۔ یہ اندازہ ہے، اس لیے پلازہ کا ریٹ بورڈ دیکھ لیں۔`] as [string, string]] : []),
        ["کن موٹرویز کا ریٹ یہاں نہیں؟", `${missing} کا موجودہ ریٹ ہمیں نہیں ملا۔ ان سڑکوں کے سفر پر ہم بتاتے ہیں کہ ان کا ٹول کل میں شامل نہیں۔`],
      ],
    },
    fuel: {
      metaTitle: "پاکستان میں آج پیٹرول کی قیمت اور 100 کلومیٹر کا خرچ",
      metaDescription: (petrol, diesel, date) => `پاکستان میں پیٹرول ${petrol} اور ڈیزل ${diesel} ہے، ${date} سے۔ دیکھیں کہ آلٹو، کرولا، سٹی، سوک اور فورچونر میں 100 کلومیٹر پر کتنا خرچ آتا ہے۔`,
      title: "پاکستان میں آج پیٹرول کی قیمت",
      answer: (petrol, diesel, date) => `پاکستان میں پیٹرول **${petrol}** اور ڈیزل **${diesel}** ہے۔ ہمارے پاس تازہ ترین قیمت ${date} سے لاگو ہے۔`,
      tableTitle: "ہر گاڑی میں 100 کلومیٹر کا خرچ",
      tableNote: "اوپر دی گئی قیمتوں اور ہائی وے پر بھری گاڑی کی عام ایوریج کے مطابق۔ آپ کی گاڑی کی ایوریج مختلف ہو سکتی ہے۔",
      cols: { car: "گاڑی", fuel: "ایندھن", average: "ایوریج", per100: "100 کلومیٹر کا خرچ" },
      questions: [
        ["پیٹرول کی قیمت کون طے کرتا ہے؟", "اوگرا، یعنی پاکستان کا تیل اور گیس کا نگران ادارہ، جو کسی بھی کام کے دن قیمت بدل سکتا ہے۔ ہم دن بھر نئی قیمت دیکھتے رہتے ہیں۔"],
        ["میرا پمپ تھوڑا زیادہ کیوں لیتا ہے؟", "پمپ ترسیل کا تھوڑا سا خرچ شامل کر سکتے ہیں۔ ہائی آکٹین کی قیمت ہر کمپنی خود طے کرتی ہے، اس لیے وہ یہاں درج نہیں۔"],
        ["سفر کے پیٹرول کا حساب کیسے لگائیں؟", "فاصلے کو گاڑی کی ایوریج پر تقسیم کریں، پھر قیمت سے ضرب دیں۔ 300 کلومیٹر کے لیے، 15 کلومیٹر فی لیٹر پر، 20 لیٹر چاہییں۔"],
      ],
    },
    about: {
      metaTitle: "روڈ ٹرپ کاسٹ کے بارے میں: ہم خرچ کیسے نکالتے ہیں",
      metaDescription: "روڈ ٹرپ کاسٹ کیا کرتا ہے، ایندھن، ٹول، ہوٹل اور کھانے کے اعداد کہاں سے آتے ہیں، اور کون سے اعداد صرف اندازہ ہیں۔",
      title: "روڈ ٹرپ کاسٹ کے بارے میں",
      intro: "روڈ ٹرپ کاسٹ ایک **مفت کیلکولیٹر** ہے جو نکلنے سے پہلے بتاتا ہے کہ سڑک کے سفر پر کتنا خرچ آئے گا۔",
      sections: [
        ["یہ کیوں بنایا گیا", "سفر کا خرچ صرف ایندھن نہیں۔ ٹول، ہوٹل اور کھانے کا خرچ بھی جمع ہوتا جاتا ہے، اور سب میں برابر تقسیم مشکل ہوتی ہے۔ یہ سائٹ سب کچھ **ایک ہی رقم** میں دکھاتی ہے، ہر فرد کے حصے کے ساتھ۔"],
        ["اعداد کہاں سے آتے ہیں", "پاکستان میں ایندھن کی قیمتیں اوگرا کی ہیں۔ موٹروے ٹول این ایچ اے کے ریٹ ہیں، جیسا کہ اخبارات میں رپورٹ ہوا۔ فاصلہ گوگل میپس سے آتا ہے۔ ایندھن کی قیمت اور ٹول کے ساتھ ان کی **تاریخ اور ماخذ** ہے۔"],
        ["کون سے اعداد اندازہ ہیں", "ہوٹل، کھانا اور پارکنگ **عام اعداد ہیں جو ہم نے خود چنے**، اور کچھ ٹول کی ابھی تصدیق نہیں ہوئی۔ ان پر اندازہ لکھا ہوتا ہے، اور آپ ایندھن، ہوٹل اور کھانے کی اپنی قیمتیں لکھ سکتے ہیں۔"],
        ["آزاد سائٹ", "یہ سائٹ اوگرا، این ایچ اے یا گوگل کی نہیں ہے۔ پمپ کی قیمت اور ٹول پلازہ کا ریٹ بورڈ ضرور دیکھ لیں۔"],
      ],
      contact: "کوئی عدد غلط ہے؟",
      contactBody: "ہمیں بتائیں کہ کون سا عدد غلط ہے اور درست عدد کہاں دیکھا:",
    },
  },
};
