// Google AdSense. Everything here is off until NEXT_PUBLIC_ADSENSE_CLIENT ("ca-pub-…") is set, and a position shows only
// when its own ad unit's id is set. One ad a screen, and none on the planner, questions, waiting or error screens:
// AdSense does not allow ads on screens without content.
export const ADSENSE_CLIENT = process.env.NEXT_PUBLIC_ADSENSE_CLIENT;
export const AD_SLOTS = {
  result: process.env.NEXT_PUBLIC_ADSENSE_SLOT_RESULT,
  home: process.env.NEXT_PUBLIC_ADSENSE_SLOT_HOME,
  sources: process.env.NEXT_PUBLIC_ADSENSE_SLOT_SOURCES,
  tolls: process.env.NEXT_PUBLIC_ADSENSE_SLOT_TOLLS,
  fuel: process.env.NEXT_PUBLIC_ADSENSE_SLOT_FUEL,
};
