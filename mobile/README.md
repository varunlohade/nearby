# nearby — iPhone app

The App Store version of nearby: see what your friends and family are up to
(parties, concerts, treks, book clubs, family dinners) and join in. It is the
same TypeScript web stack as `../app`, wrapped for iOS with Capacitor.

| Homepage | Find your people | Feed | Share a plan |
|---|---|---|---|
| ![](shots/home-phone.jpg) | ![](shots/find-results.jpg) | ![](shots/feed.jpg) | ![](shots/compose.jpg) |

## What works

1. **Main page / onboarding** (`src/home`): stitched video montage, Sign in with Apple,
   Sign in with Google. The provider's ID token goes to the server once, which checks it
   against Apple's or Google's published keys and returns a nearby session.
2. **Find your people** (`src/find`, `src/lib/contacts.ts`): your own number and area, then
   the address book (with permission). Numbers and emails become salted SHA-256 codes on
   the phone; only codes go to the server, never names. Friends are **mutual**: someone
   appears only if they have you saved too. Mum, Dad, sis and similar are pre-marked as
   Family. Everyone else can be invited through the share sheet.
3. **Feed** (`src/feed`): plans from Family, Friends and Nearby (same area), with who is
   going and "I'm in".
4. **Share a plan**: kind, when, area, and who sees it: family only (the people *you*
   marked as family), friends and family, or everyone nearby. Only the area is shared.
5. **Account**: change area, find more people, sign out, delete account (removes plans,
   friendships, joins and contact codes).

## Server

The social API lives in the nearby web app's server: `../app/server/social.ts`, deployed
with it on Vercel (`/api/social/*`) and stored in its Redis. Tests:
`cd ../app && npm run test:social` (token checks, mutual matching, who sees which plan,
account deletion, CORS for the iPhone web view).

Known limits before a public launch:
- **Phone numbers are not verified** (no SMS yet). Mutual matching limits what a false claim
  can do, and emails from Apple/Google are verified, but add SMS verification before launch.
- Matching and the feed read whole Redis hashes: fine for thousands of users, not millions.

## Run

```sh
npm install
(cd ../app && npm install && npm run dev)   # the server, on :5173, with demo people and plans
npm run dev          # http://localhost:5174, /api proxied to :5173
npm run build        # type-check + bundle into dist/
npm run shots        # phone + desktop screenshots into shots/ (needs Playwright)
```

## iPhone build (on a Mac with Xcode 16+)

The Capacitor 9 CLI needs Node 24; `npm run cap` runs it through `npx node@24`.

```sh
npm run ios                  # build, then copy dist/ into ios/App
npm run cap -- open ios      # open in Xcode, pick a team, run on a phone
```

Before the first App Store upload:

1. **Bundle ID.** `world.nearby.app` is a placeholder in `capacitor.config.ts`
   and the Xcode project. Register the real one in the Apple Developer account.
2. **Sign in with Apple.** The entitlement is already in
   `ios/App/App/App.entitlements`. Turn on the same capability for the App ID
   in the developer portal. App Store rule 4.8 requires it because we offer Google sign-in.
3. **Sign in with Google.** Create an iOS OAuth client and a Web OAuth client in
   Google Cloud. Put both IDs in `../.env` (`VITE_GOOGLE_IOS_CLIENT_ID`,
   `VITE_GOOGLE_WEB_CLIENT_ID`), and add the *reversed* iOS client ID
   (`com.googleusercontent.apps.…`) as a URL scheme under Target → Info → URL Types.
4. **Contacts.** `NSContactsUsageDescription` is already in `Info.plist`. Keep the
   App Store privacy label in line with it (contacts are used on device, not collected).
5. **Montage license.** See `public/media/CREDITS.md`.
6. **Terms and Privacy Policy** pages for the links on the homepage, and a
   privacy policy URL for App Store Connect.
7. **SMS verification** of phone numbers (see Server).

Until the keys are set, the buttons explain what is missing instead of failing, and on
a development server "Look around without signing in" uses a demo account. Production
also needs `SOCIAL_SECRET`, `GOOGLE_CLIENT_IDS` and `APPLE_AUDIENCES` on Vercel, and
`VITE_API_URL` set to the deployed site for the iPhone build (see `../.env.example`).

## Homepage montage

`public/media/montage-portrait.mp4` (phones) and `montage-landscape.mp4` (wide
screens) are 11 clips with crossfades, about 24 s, muted and looping.
To change clips, edit the `cuts` list in `scripts/build-montage.sh`, keep
`CUTS` in `src/home/montage.ts` in the same order, and run:

```sh
scripts/build-montage.sh <folder of 720p Mixkit clips named <id>.mp4>
```

With reduced motion turned on, the video holds a still frame. It pauses while
the app is in the background.
