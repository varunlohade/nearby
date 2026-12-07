# nearby — iPhone app

The App Store version of nearby: see what your friends and family are up to
(parties, concerts, treks, book clubs, family dinners) and join in. It is the
same TypeScript web stack as `../app`, wrapped for iOS with Capacitor.

Status: **homepage only** (stitched-video montage, Sign in with Apple, Sign in
with Google). The friends feed, contact sharing and posting come next.

![Phone](shots/home-phone.jpg)

## Run

```sh
npm install
npm run dev          # http://localhost:5173 in a browser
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
4. **Montage license.** See `public/media/CREDITS.md`.
5. **Terms and Privacy Policy** pages for the links on the homepage, and a
   privacy policy URL for App Store Connect.

Until the keys are set, the buttons explain what is missing instead of failing.
The sign-in only keeps a session on the device; a backend must verify the ID
token before the app trusts the user.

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
