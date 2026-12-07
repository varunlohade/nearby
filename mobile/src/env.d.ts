/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_GOOGLE_WEB_CLIENT_ID?: string;
  readonly VITE_GOOGLE_IOS_CLIENT_ID?: string;
  readonly VITE_APPLE_SERVICE_ID?: string;
  readonly VITE_APPLE_REDIRECT_URL?: string;
  readonly VITE_INVITE_URL?: string;
  readonly VITE_API_URL?: string;
}
