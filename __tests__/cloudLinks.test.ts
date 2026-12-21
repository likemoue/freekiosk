/**
 * The app's links to the management website. Upstream tags its links to FreeKiosk Cloud's sign-up
 * page; this fork's website has no sign-up page and reads no tag, so they open DEFAULT_CLOUD_URL.
 */
import { CLOUD_SIGNUP_URL, cloudSignupLink } from '../src/utils/cloudLinks';
import type { CloudLinkPlace } from '../src/utils/cloudLinks';
import { DEFAULT_CLOUD_URL } from '../src/config/features';

const PLACES: CloudLinkPlace[] = ['first_launch', 'welcome_screen', 'settings'];

describe('cloudSignupLink', () => {
  it('opens the website this build enrolls with', () => {
    expect(CLOUD_SIGNUP_URL).toBe(DEFAULT_CLOUD_URL);
  });

  it.each(PLACES)('%s opens the website as it is', (place) => {
    expect(cloudSignupLink(place)).toBe(DEFAULT_CLOUD_URL);
  });
});
