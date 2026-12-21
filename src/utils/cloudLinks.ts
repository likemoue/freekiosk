/**
 * Links from the app to the management website. Upstream's open FreeKiosk Cloud's sign-up page,
 * tagged for its audience statistics; this fork's website (cloud/, DEFAULT_CLOUD_URL) has neither
 * a sign-up page nor such statistics, so every link opens the website itself.
 */
import { DEFAULT_CLOUD_URL } from '../config/features';

export const CLOUD_SIGNUP_URL = DEFAULT_CLOUD_URL;

/** Where in the app the link was tapped. */
export type CloudLinkPlace = 'first_launch' | 'welcome_screen' | 'settings';

export function cloudSignupLink(_place: CloudLinkPlace): string {
  return CLOUD_SIGNUP_URL;
}
