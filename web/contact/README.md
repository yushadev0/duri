# The support form's server

`server.mjs` takes the form at https://yusa.app/duri/support/ and mails it through Gmail, with the
visitor's address as Reply-To (`letter.mjs` is how it looks). It writes nothing to disk and logs no names, addresses or messages.

1. Google Account › Security › 2-Step Verification on, then an [app password](https://myaccount.google.com/apppasswords).
2. On the server, `/etc/duri-contact.env` (root, mode 600):
   ```
   GMAIL_USER=someone@gmail.com
   GMAIL_APP_PASSWORD=the 16 letters, without spaces
   ```
   `MAIL_TO` sends to another address than `GMAIL_USER`.
3. `server.mjs`, `letter.mjs` and `package.json` go to `/opt/duri-contact`, then `npm install --omit=dev` there.
4. `duri-contact.service` goes to `/etc/systemd/system`, and `nginx.conf`'s block into the site's server block.

To try it here: set both variables to anything, `SMTP_TEST_PORT` to a local test mail server and
`ORIGIN=http://localhost:5180`, run `node server.mjs`, then `pnpm dev` in `web/`.
