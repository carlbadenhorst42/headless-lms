# Gmail email delivery

The Headless LMS API can send invitations, password resets, and other application email through a single Gmail mailbox. It uses the `https://www.googleapis.com/auth/gmail.send` OAuth scope. Students receive messages through normal email and do not need to authorize Google access. [Gmail scopes](https://developers.google.com/workspace/gmail/api/auth/scopes)

## Authorize the sending mailbox

1. Sign in to Google Cloud as the mailbox owner. Enable the Gmail API in the project that will own the OAuth client. Use a dedicated Personal Mode project if only that Google account will authorize it. [Google Auth Platform](https://support.google.com/cloud/answer/15544987)
2. Create a Web application OAuth client. Add `https://developers.google.com/oauthplayground` as its authorized redirect URI for initial setup.
3. In OAuth Playground settings, select **Use your own OAuth credentials** and use that client's ID and secret. Enter only `https://www.googleapis.com/auth/gmail.send` in Step 1, authorize as the sender mailbox, then exchange the authorization code for a refresh token. The Playground's default OAuth client is for short-lived testing. [OAuth Playground](https://developers.google.com/oauthplayground)
4. Save the client secret and refresh token directly in the deployment's secret store. Keep them out of source control and chat.

## Configure the API service

Apply these variables together to the production API service.

| Variable              | Value                                     |
| --------------------- | ----------------------------------------- |
| `EMAIL_PROVIDER`      | `gmail`                                   |
| `GMAIL_SENDER_EMAIL`  | The authorized Gmail address              |
| `GMAIL_CLIENT_ID`     | The Google OAuth client ID                |
| `GMAIL_CLIENT_SECRET` | The Google OAuth client secret            |
| `GMAIL_REFRESH_TOKEN` | The refresh token for the sending mailbox |

On Railway, seal the client secret and refresh token. Clear `EMAIL_SINK_DIR` in production if it is set, since it takes precedence over the delivery provider. Redeploy the API and verify an invitation and a password reset by checking that both reach an inbox you control and that their links point to the intended portal. [Railway variables](https://docs.railway.com/develop/variables)
