// Mobile environment configuration
// Maps EXPO_PUBLIC_* variables to the format expected by shared packages

// Set up environment variables for shared packages
// The shared packages expect NEXT_PUBLIC_* but we use EXPO_PUBLIC_* in mobile
if (typeof process !== 'undefined' && process.env) {
  // Map mobile env vars to what shared packages expect
  if (process.env.EXPO_PUBLIC_API_URL) {
    process.env.NEXT_PUBLIC_ROOT_API_URL = process.env.EXPO_PUBLIC_API_URL;
  }

  if (process.env.EXPO_PUBLIC_LIVEWIRE_URL) {
    process.env.NEXT_PUBLIC_LIVEWIRE_URL = process.env.EXPO_PUBLIC_LIVEWIRE_URL;
  }

  if (process.env.EXPO_PUBLIC_PUSH_TOKEN_REGISTRATION_PATH) {
    process.env.NEXT_PUBLIC_PUSH_TOKEN_REGISTRATION_PATH =
      process.env.EXPO_PUBLIC_PUSH_TOKEN_REGISTRATION_PATH;
  }

  if (process.env.EXPO_PUBLIC_ENABLE_PUSH_REGISTRATION) {
    process.env.NEXT_PUBLIC_ENABLE_PUSH_REGISTRATION =
      process.env.EXPO_PUBLIC_ENABLE_PUSH_REGISTRATION;
  }

  if (process.env.EXPO_PUBLIC_APP_ENV) {
    process.env.NEXT_PUBLIC_APP_ENV = process.env.EXPO_PUBLIC_APP_ENV;
  }

}

export const config = {
  commonsMapPreview: process.env.EXPO_PUBLIC_COMMONS_MAP_PREVIEW === 'true',
  commonsMapShopSlug: process.env.EXPO_PUBLIC_COMMONS_MAP_SHOP_SLUG || 'demo-seed-commons-vintage',
  commonsMapGroupSlug: process.env.EXPO_PUBLIC_COMMONS_MAP_GROUP_SLUG || '',
  commonsPublicWebBaseUrl: process.env.EXPO_PUBLIC_COMMONS_PUBLIC_WEB_BASE_URL || 'https://www.crossroads.place',
  androidMapsConfigured: process.env.EXPO_PUBLIC_ANDROID_MAPS_CONFIGURED === 'true',
  commonsShopfrontBaseUrl: process.env.EXPO_PUBLIC_COMMONS_SHOPFRONT_BASE_URL || '',
  pilotCommons: process.env.EXPO_PUBLIC_PILOT_COMMONS === 'true',
  apiUrl: process.env.EXPO_PUBLIC_API_URL || 'http://10.0.2.2:8010',
  livewireUrl: process.env.EXPO_PUBLIC_LIVEWIRE_URL || 'http://10.0.2.2:5001',
  appEnv: process.env.EXPO_PUBLIC_APP_ENV || 'development',
  pushRegistrationPath: process.env.EXPO_PUBLIC_PUSH_TOKEN_REGISTRATION_PATH || '',
  pushRegistrationEnabled: process.env.EXPO_PUBLIC_ENABLE_PUSH_REGISTRATION === 'true',
};
