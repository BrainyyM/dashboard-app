# Northstar contact form

React/Vite frontend with a Node.js contact endpoint and SMTP delivery through Nodemailer. The original page layout and styling are retained. A successful submission means the configured SMTP server accepted the message for the configured recipient; it does not guarantee inbox delivery or a reply.

## Local setup

Use Node.js 22.12 or newer and npm.

```sh
npm ci
cp .env.example .env
# Edit .env with your mail settings, then:
npm run dev
```

Open the Vite URL printed in the terminal. The Vite server also handles `POST /api/contact`, so no second development process or CORS configuration is required. Restart Vite after changing mail settings. `npm run preview` provides the same API for checking a production build locally.

## Configure real delivery

Get SMTP credentials from your mail provider and configure these **server-side** variables, either in `.env` locally or in the hosting platform's runtime secret settings:

| Variable | Purpose |
| --- | --- |
| `SMTP_HOST` | SMTP hostname supplied by your provider. Required. |
| `SMTP_PORT` | SMTP port; defaults to `587`. |
| `SMTP_SECURE` | `true` for implicit TLS, usually port 465; `false` for STARTTLS, usually 587. Defaults according to the port. |
| `SMTP_REQUIRE_TLS` | Defaults to `true`. TLS is required and certificates are verified. `false` is allowed only for a loopback SMTP catcher outside production. |
| `SMTP_USER`, `SMTP_PASS` | Provider credentials. Supply both together. Both may be omitted for a trusted relay that does not need authentication. |
| `CONTACT_FROM` | One plain sender email address verified/authorized by your SMTP provider. Required. |
| `CONTACT_TO` | One plain destination email address for your team. Required. |
| `HOST`, `PORT` | Production HTTP bind address and port; defaults `0.0.0.0:3000`. |

The example values are placeholders, not working credentials. Never use `VITE_` for secrets: those variables are exposed to browser code. Real `.env` files are gitignored. Mail settings are read only by Node; changing the destination or SMTP credentials does not require a frontend rebuild, but does require restarting the server. Vite also supports its usual mode-specific environment files for local development; `npm start` automatically loads only `.env` in addition to runtime environment variables, which take precedence.

Messages use `CONTACT_FROM` as the sender and `CONTACT_TO` as the only recipient. The visitor's validated email and name appear in `Reply-To` and the plain-text message body. Visitors cannot supply arbitrary recipients, senders, attachments, or message headers. Verify your sending domain and configure SPF/DKIM/DMARC as instructed by your provider. The host must permit outbound connections to the SMTP port. Provider sandboxes may require verifying the recipient too.

To test without sending external email, use a local SMTP catcher bound to `127.0.0.1`, set its port, leave `SMTP_USER` and `SMTP_PASS` empty, and set `SMTP_SECURE=false` and `SMTP_REQUIRE_TLS=false`. That TLS exception is rejected when `NODE_ENV=production`. Do not use real user data in a development catcher.

## Build, check, and run

```sh
npm test
npm run build
npm start
```

`npm start` serves `dist/` and `POST /api/contact` from the same Node process. Set `NODE_ENV=production` in your production runtime and route HTTPS traffic to `HOST:PORT`. Preserve the original `Host` header in your reverse proxy so the same-origin check works. Request bodies are capped at 32 KiB; allow at least that at the proxy, and allow at least 60 seconds for SMTP requests. Static-only hosting of `dist/` cannot deliver messages: run this Node server (or supply an equivalent server-side route) as well. `vite preview` is for local checks, not production hosting.

No live SMTP service is contacted by the automated tests. They cover validation, request limits, same-origin checks, configuration and delivery failures, accepted-recipient checks, static serving, and an HTTP-to-SMTP round trip using a local test server. For a final production smoke test, submit the deployed form after configuring your own provider and confirm the message arrives in `CONTACT_TO`, the reply address is correct, and the provider reports successful delivery. No credentials are included in this repository.

## Form and endpoint behavior

- The browser keeps the current design, uses native required/email constraints, and shares length/topic rules with the server. Whitespace-only required values, invalid types, control characters, invalid email addresses, and unlisted topics are rejected server-side too.
- During a request, inputs and the submit button are disabled and the button reads “Sending…”. Duplicate clicks are ignored. Success appears only after the API reports SMTP acceptance. Network, configuration, and delivery failures retain the entered values and show an accessible error so the visitor can retry or use the existing email link.
- `POST /api/contact` accepts JSON `{ "name": "…", "email": "…", "topic": "…", "message": "…" }`. Success is `200 { "ok": true }`. Invalid data returns `400` with field errors; unsupported media type `415`, oversized payload `413`, foreign browser origin `403`, wrong method `405`, excessive attempts `429`, unavailable configuration `503`, and SMTP delivery failure `502`.
- A basic in-memory limit allows five POST attempts per peer IP per ten minutes, including failed validation/delivery. It resets on process restart and is not shared across instances. Forwarded IP headers are deliberately not trusted. Behind a reverse proxy, visitors may share the proxy's limit; configure a trusted per-client rate limit at your edge and adapt the application limit for that topology before high-traffic use. Same-origin checks and the limiter reduce casual abuse but do not replace a managed spam defense for a public high-volume form.
- The service does not store messages or automatically retry sends. An interrupted SMTP or HTTP connection can leave delivery uncertain; the error copy reflects this, and a manual retry can produce a duplicate. SMTP acceptance can still be followed by a later bounce; monitor your provider and sending mailbox. Logs intentionally exclude message bodies, addresses, credentials, and raw provider errors. Missing configuration never returns a fake success.
