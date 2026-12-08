# Camera ni Butid

A React photo booth for RCY delegates. Delegates choose their council, take a photo, and save it to Google Drive. The camera screen includes timer and aspect-ratio controls, with Butid animations throughout the capture and save progress flow.

## Requirements

- Node.js and npm
- A browser with camera access

## Run locally

Link the directory to the Vercel project once:

```sh
npx vercel link
```

Then pull the project's environment variables and start the Vercel development server:

```sh
npx vercel env pull .env.local
npx vercel dev
```

Open the local URL printed by Vercel and allow camera access. Camera access generally requires `localhost` or a secure HTTPS origin. Do not commit `.env.local`.

## Available scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite frontend only (uploads require Vercel Dev) |
| `npm run build` | Create the production build in `dist/` |
| `npm run preview` | Preview the production build locally (uploads require Vercel Dev) |
| `npm run lint` | Run ESLint |

## Photo booth features

- Council selection and terms-and-conditions flow
- Front/rear camera switching and flash control where supported
- Timer choices (Off, 3, 5, or 10 seconds) and photo-ratio selection
- Camera idle animations alternate Butid's point-up with peeks in varied safe positions around the screen
- Butid's photographer appears at a randomized safe position for each capture, followed by a happy-spin celebration
- Save progress overlay with Butid's dance animation
- A saved-success card with Butid's salute animation after Drive uploads complete
- Photo upload through the Vercel Function at `/api/upload-photo`

The timer and ratio preferences are stored in browser local storage. Butid videos are muted and are not included in the captured photo; capture draws only from the camera preview.

For animation checks, `?test=pointup` plays the point-up idle animation immediately, `?test=photo` logs photographer timing, and `?test=photo-loop` automatically captures every timer, ratio, and front/rear camera combination while logging PASS/FAIL results without uploading photos. `?test=jump` forces the jump animation instead of the usual spin, and `?test=salute` shows the saved card when the camera opens.

The post-capture “Use RCY CYA template” option can be enabled or removed by setting `ENABLE_POST_CAPTURE_TEMPLATE` in `src/config.js` to `true` or `false`.

## Deployment

Deploy the repository to Vercel. Add `APPS_SCRIPT_URL` to **Project → Settings → Environment Variables** for each environment where uploads should work. It should be the deployed Google Apps Script web app URL ending in `/exec`; it is server-side configuration and must only be read by `api/upload-photo.js`.

The browser encodes uploads as JPEG at quality 0.9, caps the width at 1080 pixels, and reduces the image further if the complete JSON request would exceed 4 MB. The Vercel Function forwards the photo and selected council name to Apps Script, which stores files in its configured Drive folder. After updating `apps-script/code.gs`, update/redeploy the Apps Script web app so it accepts JPEG uploads, and ensure it is deployed for external access. The Netlify function remains in the repository for now but is no longer used by the app.

No Google service-account email, private key, client secret, or `googleapis` package is needed by this proxy: Google Drive access is performed by Apps Script using its deployment identity. If the deployment is later changed to authenticate directly to Google from Vercel, keep all credentials server-side and handle private-key line breaks with `.replace(/\\n/g, "\n")` when needed.
