# Privacy

SearchCase has no backend, no accounts, no analytics, no cookies and no third-party scripts.

* **Everything runs in your browser.** The model, Monte Carlo (in a web worker), Excel, .docx and zip exports are all computed on your device.
* **Where your data lives.** The deal you are modeling is kept in the page URL (after the `#`, which browsers never send to the server) and in this browser's localStorage, along with your pipeline, saved deals and diligence checklists. Uploaded P&L files are parsed in the browser and never uploaded.
* **Network requests.** The page loads its own files and, when you open the Industry data tab, its own `data/sba-7a.json` (public SBA data) from the same site. Nothing else is fetched and nothing is sent anywhere.
* **Sharing.** A share link contains the whole deal, compressed. Anyone with the link can read those numbers, so share it only with people who should see them.
* **Deleting your data.** Clear this site's data in your browser settings, or delete pipeline cards and saved deals in the app. Export JSON first if you want a backup.

The suggested hosting configs (vercel.json, netlify.toml) set a Content-Security-Policy with `connect-src 'self'`, so the browser itself blocks requests to any other origin.
