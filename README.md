# Christmas Decorations Sale

A free, temporary sale site with two pages:

| Page | Link | Who |
|---|---|---|
| Shop | `https://<user>.github.io/moms-christmas-stuff/` | Shoppers: browse items, see item numbers and whether each is available, pending or sold |
| Sale Manager | `https://<user>.github.io/moms-christmas-stuff/admin.html#key=<SECRET>` | Mom (and anyone you share that link with): name, describe and price items by voice, then mark them sold/pending |

No build step and no paid services: GitHub Pages hosts it, Firebase's free tier stores names, prices and statuses, and voice uses the browser's built-in speech recognition (Chrome, Edge and Safari, including iPhone).

## How it fits together

- `items.json`: the catalog. Each item has a permanent `id`, its photo/video files in `photos/`, and an `unclear` flag for items whose photos are all blurry. IDs are never renumbered, so selling items doesn't change anyone else's number.
- Firestore `items/{id}` holds `name`, `description`, `price` (`{type: amount|free|offer, amount, obo}`) and `status` (`available|pending|sold`). The shop updates live.
- `js/clean.js` tidies speech: drops "um", "this is a…", fixes capitalisation, and turns "twenty five dollars or best offer" into `$25 or best offer`.
- Until `js/config.js` has a Firebase config the site runs in **demo mode** (saves only in your own browser).

## Set up Firebase (once, about 10 minutes, free)

1. Go to <https://console.firebase.google.com>, click **Add project**, and turn Google Analytics off.
2. **Build → Firestore Database → Create database**, choose production mode and any region.
3. **Firestore → Rules**: paste the contents of `firestore.rules`, then click **Publish**.
4. **Build → Authentication → Get started → Sign-in method → Anonymous → Enable**.
5. **Firestore → Data → Start collection** `secrets`, with a document ID set to your secret admin key (any long random string) and one field, e.g. `note: "admin"`.
6. **Project settings (gear) → Your apps → Web (`</>`)**: register an app, then copy the `firebaseConfig` object into `js/config.js`. These values are not secret; the rules protect the data.
7. Commit and push. Mom's link is `…/admin.html#key=<the document ID from step 5>`.

To revoke a link, delete that `secrets` document and create a new one.

## Host on GitHub Pages

Repo **Settings → Pages → Deploy from a branch → `main` / root**. The site appears at `https://<user>.github.io/moms-christmas-stuff/` within a minute or two.

## Adding photos

Put files in `photos/` and add entries to `items.json`:

```json
[
  { "id": 1, "media": ["photos/001-a.jpg", "photos/001-b.jpg", "photos/001-c.mp4"], "unclear": false }
]
```

Add new items with the next unused number. Never reuse or renumber IDs.

## Run locally

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000> and <http://localhost:8000/admin.html>.
