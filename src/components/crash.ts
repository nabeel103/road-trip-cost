// Crash reports from visitors' browsers, to Firebase Crashlytics (web, a preview release). Off until the three
// NEXT_PUBLIC_FIREBASE_* values are set. The privacy page describes what is sent: change it when this changes.
// The SDK is big and gives the browser a lasting id, so it loads only once something has crashed.
// ponytail: visits without a crash are never counted, so Crashlytics' crash-free rate means nothing here; call
// getCrashlytics on every page load if that number is wanted.
const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};
export const CRASH_REPORTS = Boolean(config.apiKey && config.projectId && config.appId);

async function load() {
  const [{ initializeApp }, { getCrashlytics, recordError }] = await Promise.all([import("firebase/app"), import("firebase/crashlytics")]);
  const crashlytics = getCrashlytics(initializeApp(config), {
    appVersion: process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA, // set by Vercel: which deploy crashed
    captureUnhandledErrors: false, // instrumentation-client.ts listens from the start, before this is loaded
  });
  return (error: unknown) => recordError(crashlytics, error);
}
let sdk: ReturnType<typeof load> | undefined;

// Never throws or rejects: a failed report would be an unhandled rejection, which would be reported again, forever.
export async function reportCrash(error: unknown) {
  if (!CRASH_REPORTS) return;
  try { (await (sdk ??= load()))(error); } catch (e) { sdk = undefined; console.warn("crash report not sent", e); }
}
