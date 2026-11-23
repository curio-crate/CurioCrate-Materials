# Google Drive: OAuth setup and verification

Checked 17 November 2026 against Google's current documentation (sources at the end).

## What Studio asks for

| Scope | Why | Google's category |
| --- | --- | --- |
| `openid`, `email`, `profile` | Show which Google account is connected | Non-sensitive |
| `https://www.googleapis.com/auth/drive.file` | Files the person picks in the Google Picker or uploads through Studio, and Sheets Studio creates ("Open as Google Sheet") | **Non-sensitive** |

Studio never lists or reads the rest of anyone's Drive, so no sensitive or restricted Drive scope (`drive`, `drive.readonly`,
`drive.metadata.readonly`) is needed. Those would require Google's restricted-scope review and a yearly security assessment.

One consequence of `drive.file`: Google only lets the app see a file for people who picked it themselves, or for files the app
created for them. So Studio stores the file's details (name, owner, last modified, thumbnail) when someone attaches it, and
shows that saved card to the team. Opening the file itself uses Google's own sharing. Anyone without access sees Google's
"Request access" page, and Studio's **Request access** button also tells whoever attached the file.

## Recommended: an Internal app (Curiocrate on Google Workspace)

1. In Google Cloud Console, create (or pick) a project **owned by the Curiocrate Workspace organization**.
2. **APIs & Services → Library**: enable **Google Drive API** and **Google Picker API**.
3. **Google Auth Platform → Branding / Audience**: user type **Internal**. Internal apps skip Google's app verification. Scopes
   are not listed on the consent screen, and only accounts in the Curiocrate Workspace can connect.
4. **Data access**: add the four scopes above.
5. **Clients → Create client → Web application**:
   - Authorized JavaScript origins: `https://studio.curiocrate.org` (and `http://localhost:3000` for development)
   - Authorized redirect URIs: `https://studio.curiocrate.org/api/admin/google/callback` (and
     `http://localhost:3000/api/admin/google/callback`)
6. **Credentials → Create credentials → API key**. Restrict it to **HTTP referrers** `https://studio.curiocrate.org/*`
   and to the **Google Picker API** only.
7. Set in Vercel (Production): `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (already used by teacher sign-in. A
   separate client for Studio is fine, but then the teacher sign-in keeps its own values), `GOOGLE_API_KEY`, and
   `GOOGLE_PROJECT_NUMBER` (the project number on the Cloud Console dashboard; the Picker uses it as `appId`).
8. A Workspace admin may need to allow the app under **Admin console → Security → API controls → App access control**
   if third-party app access is restricted.

## If Curiocrate is not on Google Workspace: an External app

- User type **External**, publishing status **Testing**: add each Studio teammate's Google account as a test user (up
  to 100). Testing-mode refresh tokens expire after 7 days, so people reconnect weekly.
- To leave Testing: publish the app. With only non-sensitive scopes, Google doesn't require app verification, but
  **brand verification** (a verified domain, home page and privacy policy) is needed to show Curiocrate's name and
  logo on the consent screen. Without it, people see an "unverified app" notice.

## How the connection is stored

- Each Studio account connects its own Google account (`google_connections`). The refresh token is encrypted with
  AES-256-GCM under a key derived from `SESSION_SECRET`. Rotating `SESSION_SECRET` disconnects everyone; they reconnect.
- Access tokens are refreshed on the server. The browser only gets a short-lived access token for the Picker and for
  uploading straight to Drive (`GET /api/admin/google?what=token`).
- Disconnect (My account → Google Drive) revokes the token at Google and deletes the row. A token Google rejects
  (`invalid_grant`) is deleted automatically, and the person is asked to connect again.

## Docs, Sheets and Slides inside Studio

`/admin/drive/<file id>` shows Google's live **preview** (it updates as people edit). **Edit here** loads Google's editor
in the page. When Google refuses to be embedded (most accounts and browsers), **Edit in a side window** opens the editor
next to Studio, and the card refreshes when you come back. Studio has no editor of its own for documents or sheets.

## Sources

- [Choose Google Drive API scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)
- [Configure the OAuth consent screen and choose scopes](https://developers.google.com/workspace/guides/configure-oauth-consent)
- [OAuth App Verification Help Center](https://support.google.com/cloud/answer/13463073?hl=en)
- [Requesting minimum scopes](https://support.google.com/cloud/answer/13807380?hl=en)
