# Putting THE SCIENCE QUEST online (phone only)

The whole competition is a static website, so GitHub Pages hosts it for free.

## 1. Switch on GitHub Pages (one time, about 2 minutes)

1. On your phone, open `github.com/soltanigaddour9-design/the-science-quest` in the browser (not the GitHub app).
2. Tap **Settings** (if you do not see it, tap the `···` menu first).
3. Tap **Pages** in the left menu.
4. Under **Build and deployment → Source**, choose **Deploy from a branch**.
5. Branch: **main**, folder: **/ (root)**. Tap **Save**.
6. Wait one or two minutes, then refresh. The page shows: *Your site is live at* `https://soltanigaddour9-design.github.io/the-science-quest/`

## 2. Links to bookmark

| Device | Link |
|---|---|
| Home page | `https://soltanigaddour9-design.github.io/the-science-quest/` |
| Smartboard | `…/the-science-quest/board.html` |
| Teacher phone | `…/the-science-quest/teacher.html` |
| Team phones | scan the QR on the smartboard (or `…/play.html`) |
| Answer key | `…/the-science-quest/bank-tool.html` (passphrase needed) |

## 3. Before the event

- Run the two-phone demo on the school Wi-Fi, in the amphitheater, with the real smartboard.
- On the smartboard, open `board.html`, choose **Competition**, then press F11 (or the browser's full-screen option).
- Tap anywhere on the smartboard once so the browser allows sound.
- Use Chrome or Edge on the smartboard for the smoothest animations. Phones can use Safari or Chrome.
- Print the team access cards from the teacher dashboard, or show each team its QR code privately.

## 4. Changing questions or the passphrase

1. Open `bank-tool.html`, unlock with the current passphrase.
2. To edit: tap **Download editable questions.json**, edit it, then load it back with the file button. The page checks the structure.
3. Type a new passphrase and tap **Download encrypted bank**.
4. In the repository open the `data` folder → **Add file → Upload files** → upload `bank.enc.json` (it replaces the old one) → **Commit changes**.

## 5. Network notes

- Devices find each other through the free PeerJS service (`0.peerjs.com`), then talk directly over WebRTC.
- If the school firewall blocks WebRTC, PeerJS falls back to its public relay servers. If those are blocked too, ask IT to allow `*.peerjs.com` and WebRTC (UDP/TCP 3478), or use a phone hotspot for the smartboard and the team phones.
- For a fully offline network, a computer on the same Wi-Fi can run `node tools/peer-server.mjs`, and every link gets `?peer=<computer-ip>:9000` added.
