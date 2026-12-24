# Answers for Google's review

For the "Privacy practices" tab. Checked against the code on December 22, 2026. When a permission or a new outside address is added, change this file, PRIVACY.md and the dashboard together.

## Single purpose

RoExtra improves the Roblox website (roblox.com): it adds information, tools and themes to Roblox pages for the person who is signed in.

## Why each permission is needed

| Permission | Text for the form |
|---|---|
| `storage` | Saves the user's settings, themes, notes, lists and, if they use the account switcher, their encrypted saved accounts. All on the user's device. |
| `cookies` | Used only for the Roblox login cookie on roblox.com. The optional account switcher saves it (encrypted with the user's passphrase) and restores it when the user picks another of their own accounts. It is also read locally to tell which account is signed in, so one account never sees another's saved data. It is never sent anywhere except Roblox. |
| `webNavigation` | Used only on roblox.com. It notes which profile was opened, so a banned player's profile can still show their name, and it confirms that a request to the account switcher or avatar editor comes from a real Roblox page. No browsing history is saved. |
| `alarms` | Runs the optional background checks the user turned on: playtime, friend, trade, message and item alerts. |
| `notifications` | Shows those optional alerts. |
| `contextMenus` | Adds right-click items on Roblox links, such as copying an ID. |
| `clipboardWrite` | Copies an ID, link or text when the user presses a Copy button. |
| `declarativeNetRequestWithHostAccess` | Three narrow rules on Roblox addresses: show avatar pictures without background or frame (optional), stop the "I am online" signal when the user chooses Appear offline (optional), and set the User-Agent header on RoExtra's own server-region lookup, which Roblox answers only for its game client. |
| `nativeMessaging` (optional) | Asked for only when the user presses Connect MCP. Connects to a helper program the user installed on their own computer, so an AI chat of their choice can read their Roblox account and make changes in it. Off by default; Disconnect ends it. |
| Host access: `*.roblox.com`, `*.rbxcdn.com` | The website this extension improves, its public services and its picture and 3D model files. |
| Host access: `api.rolimons.com` | Loads public value data for limited items. No login or cookies are sent. |

## Remote code

No. All scripts are inside the package. Answers from Roblox and Rolimon's are read as data. The optional Google font is a style sheet.

## Data types to tick

Our server receives nothing, because there is none. RoExtra does handle these on the device or sends them to Roblox, so tick them to be on the safe side (the names in the form may differ a little):
- Personally identifiable information: Roblox user names and IDs
- Authentication information: the login cookie, for the account switcher
- Financial and payment information: Robux transactions shown to the user
- Personal communications: optional message alerts
- User activity: optional playtime
- Website content: the Roblox pages it changes

Then confirm the three statements: not sold, not used for anything unrelated, not used for credit checks.

## Test instructions

1. Sign in to roblox.com with any account. No RoExtra account or payment is needed.
2. Open the home page, a game page and My Avatar. The extras appear on the page.
3. Press Ctrl+K for search. Click the RoExtra icon for the switches.
4. Connect MCP is optional and needs a helper program that is not part of the extension. Everything else works without it.
5. The account switcher is optional: Manage accounts in the popup, choose a passphrase, save the current account.

## To do before the first upload

- [ ] Public address for the privacy policy, and a contact e-mail in it (not a private one)
- [ ] The source is available to users: RoExtra is GPL-3.0
- [ ] Rename the extension from ROXTRA to RoExtra, after `fix/consistency` is in. Manifest name "RoExtra for Roblox" and the new short description. `scripts/update.py` and `src/core/worker/updates.ts` look for the name "Roxtra": an installed copy must still accept the renamed version. Keep the stored keys (`rx.*`, `roxtra.*`) and the helper name `com.roxtra.roles`, so nobody loses settings or saved accounts. The description "Everything stays on this device" in `build/manifest.mjs` is not exact (Roblox and Rolimon's get requests) and should go everywhere
- [x] Connect MCP stays in the store build (decided December 22, 2026), as a small optional feature: off by default, asked for with its own browser permission
- [ ] Connect MCP runs changes without asking each time. A reviewer may ask about that: a "Ask me before changes" switch, on by default in the store build, would be a good answer
- [ ] `webNavigation` makes Chrome warn "Read your browsing history" at install. Three small uses: see if they can do without it
- [ ] Hosts listed one by one in `build/manifest.mjs` are already covered by `*.roblox.com`: shorten the list
- [ ] Screenshots, after `fix/consistency` is in
