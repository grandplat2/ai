# AI Chat Desk — Vercel deployment

This project keeps the chat UI in one `index.html` file and adds two Vercel serverless functions:

- `POST /api/models` — retrieves the model catalog for a provider/API key.
- `POST /api/chat` — sends chat messages to the selected model.

## Deploy

1. Create a GitHub repository and upload the contents of this folder (keep `api/` at the repository root).
2. Import that repository into Vercel.
3. Framework Preset: **Other**. Build Command: leave blank. Output Directory: leave blank (or `.` if Vercel asks).
4. Deploy. Open the deployed Vercel URL and add your provider API keys in the app.

No provider API keys need to be placed in Vercel environment variables: the browser sends the selected key to the same-origin serverless function over HTTPS, and the function forwards it to that provider. Keys remain in the browser's local storage, not on this server.

## Notes

- This project requires Vercel (or a compatible Node serverless host); opening `index.html` directly as a `file://` page will not make `/api/*` work.
- The proxy deliberately only accepts HTTPS endpoints and rejects obvious localhost/private-network destinations. Use trusted provider endpoints only.
- Provider account permissions determine which models are returned. Some model-list endpoints omit models that the key cannot use.
- The proxy returns provider errors to the UI. It does not store API keys or conversation history.
- Browser local storage is not encrypted. Do not use this on a shared or untrusted device.
