# Camera ni Butid

A React photo booth for RCY delegates. Delegates choose their council, take a photo, and save it to Google Drive. The camera screen includes timer and aspect-ratio controls, with Butid animations throughout the capture and save progress flow.

## Requirements

- Node.js and npm
- A browser with camera access

## Run locally

From this directory:

```sh
npm install
npm run dev
```

Open the local URL printed by Vite and allow camera access. Camera access generally requires `localhost` or a secure HTTPS origin.

The Vite server does not serve Netlify Functions. To test photo uploads locally, run the app with Netlify Dev so the `/.netlify/functions/upload-photo` endpoint is available.

## Available scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm run build` | Create the production build in `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Run ESLint |

## Photo booth features

- Council selection and terms-and-conditions flow
- Front/rear camera switching and flash control where supported
- Timer choices (Off, 3, 5, or 10 seconds), photo-ratio selection, and a persistent RCY frame toggle
- Live rounded-rectangle RCY frames and framed captures for 9:16, 3:4, and 1:1 ratios
- Camera idle animations alternate Butid's point-up with peeks in varied safe positions around the screen
- Butid's photographer appears at a randomized safe position for each capture, followed by a happy-spin celebration
- Save progress overlay with Butid's dance animation
- A saved-success card with Butid's salute animation after Drive uploads complete
- Photo upload through the Netlify Function at `/.netlify/functions/upload-photo`

The timer, ratio, and frame preferences are stored in browser local storage. Add the transparent rounded-rectangle frame PNGs under `public/frames/`: `rcy-frame-9x16-rect.png`, `rcy-frame-3x4-rect.png`, and `rcy-frame-1x1-rect.png`. The frame option is on by default. Butid videos are muted and are not included in the captured photo; only the selected RCY frame is composited over the camera image.

For animation checks, `?test=pointup` plays the point-up idle animation immediately, `?test=photo` logs photographer timing, and `?test=photo-loop` automatically captures every timer, ratio, and front/rear camera combination while logging PASS/FAIL results without uploading photos. `?test=jump` forces the jump animation instead of the usual spin, and `?test=salute` shows the saved card when the camera opens.

## Deployment

Deploy the `photo-app` directory to Netlify so its functions are available alongside the site. The upload function forwards PNG photos and the selected council name to the configured Google Apps Script web app. That web app must be deployed with external access for uploads to work.
