import app from './android-app.json';

// Browsers in standalone PWA mode are eligible. The APK uses the local
// appassets origin even on WebViews without document-start injection.
export function androidDownload() {
  if (location.hostname === 'appassets.androidplatform.net' ||
      'OfflineGamesLan' in window || 'offlineLobbyV1' in window) return '';
  const { userAgent, userAgentData } = navigator as Navigator & { userAgentData?: { platform?: string } };
  if (/\b(?:iPhone|iPad|iPod|wv)\b/i.test(userAgent)) return '';
  if (userAgentData?.platform ? userAgentData.platform !== 'Android' : !/\bAndroid\b/i.test(userAgent)) return '';

  return `<a class="lib-android" download href="./${app.path}">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>
    </svg>Download Android app <span>APK · ${(app.bytes / 1e6).toFixed(2)} MB</span>
  </a>`;
}
