<div align="center">

<img src="src/core/public/icons/128.png" width="96" alt="">

# ROXTRA

**More tools for the Roblox website. Free and open source.**

[![Add to Chrome](https://img.shields.io/badge/Add_to_Chrome-free-e5342b?style=for-the-badge&logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/roxtra/jijpigeakdiobafpghigddhcjolfeheh)

[![Latest release](https://img.shields.io/github/v/release/ToneFloor/roxtra?label=release&color=e5342b)](../../releases/latest)
[![Licence: GPL-3.0](https://img.shields.io/badge/licence-GPL--3.0-555)](LICENSE)

[Install](#install) · [Features](#features) · [Privacy](#privacy) · [Report a bug](../../issues)

<img src="docs/images/home.webp" width="840" alt="Roblox Home with a ROXTRA look: a big Jump back in banner above the friends row">

</div>

ROXTRA adds what the Roblox website is missing: account switching, a 3D avatar editor, a better server browser, trade values, themes and much more.
Every feature can be switched on or off. Everything is saved in your own browser: there is no ROXTRA server, no ROXTRA account and no tracking.

<table>
<tr>
<td width="50%" align="center"><img src="docs/images/accounts.webp" alt="Switch Accounts menu with three labeled accounts"><br><b>Switch accounts</b> without typing your password again</td>
<td width="50%" align="center"><img src="docs/images/avatar.webp" alt="3D avatar wearing wings and a sword next to the inventory"><br><b>Avatar editor</b> with a live 3D preview</td>
</tr>
<tr>
<td width="50%" align="center"><img src="docs/images/servers.webp" alt="Server list with ping, fps and a server marked with two friends"><br><b>Servers</b> with ping, fps and your friends marked</td>
<td width="50%" align="center"><img src="docs/images/trades.webp" alt="Trade insights with a win and a loss in percent"><br><b>Trades</b> with values, wins and losses</td>
</tr>
<tr>
<td width="50%" align="center"><img src="docs/images/market.webp" alt="Market insights with a price chart, demand and trend"><br><b>Market insights</b> with price history</td>
<td width="50%" align="center"><img src="docs/images/search.webp" alt="Power Search showing games, items and communities for the word bee"><br><b>Power Search</b> with Ctrl+K</td>
</tr>
</table>

<sub>The players in these pictures are made up.</sub>

## Install

**[Get ROXTRA from the Chrome Web Store](https://chromewebstore.google.com/detail/roxtra/jijpigeakdiobafpghigddhcjolfeheh)** and press **Add to Chrome**. It works in Chrome, Brave, Vivaldi and Edge, and it updates by itself.

Then open [roblox.com](https://www.roblox.com). To find ROXTRA's settings, click the **gear** (top right) and choose **ROXTRA settings**.

Optional: click the puzzle-piece icon in the toolbar and pin ROXTRA.

<details>
<summary><b>Install it from a ZIP instead</b></summary>

<br>

For people who want a version from GitHub. It does not update by itself.

1. **Download** the `roxtra-chrome` ZIP from the [latest release](../../releases/latest). It's under *Assets* at the bottom.
2. **Unzip it** into a folder you'll keep, for example `Documents\ROXTRA`.
   Don't put it in Downloads or a temp folder. The browser runs ROXTRA from that folder, so deleting the folder removes the extension.
3. **Open the extensions page** by typing one of these in the address bar:
   - Chrome: `chrome://extensions`
   - Brave: `brave://extensions`
   - Vivaldi: `vivaldi://extensions`
   - Edge: `edge://extensions`
4. **Turn on Developer mode** (top-right switch; on Edge it's in the left sidebar).
5. Click **Load unpacked** and pick the folder you unzipped. It's the folder that has `manifest.json` directly inside it.
6. Open [roblox.com](https://www.roblox.com). To find ROXTRA's settings, click the **gear** (top right) and choose **ROXTRA settings**. (Alt+Shift+S is not a settings shortcut: it turns Streamer mode on and off.)

**Moving from the ZIP to the store?** The browser sees them as two extensions, so your settings don't come along. Export them in ROXTRA's settings first, save your accounts again in the new one, and then remove the old one. Don't run both at the same time.

</details>

<a id="updating"></a>

<details>
<summary><b>Updating the ZIP version</b></summary>

<br>

**Manual updates**

1. Download the Chrome zip from the [latest release](../../releases/latest).
2. Unzip it **over the same folder**, replacing the old files. Using the same folder keeps your settings.
   Folders named `f` and an older version number are leftovers. You may delete them after step 3.
3. On the extensions page, click the **↻ reload** arrow on the ROXTRA card, then refresh any open Roblox tabs.

**Automatic updates for unpacked Chromium installs**

Schedule the [local updater](scripts/update.py) hourly on the computer that runs your browser.
It needs Python 3.9+ and the GitHub CLI (`gh`) signed in.
Pass the folder you picked in **Load unpacked**. For example, run this in the source checkout on Windows.

```powershell
python -I scripts/update.py "$HOME\Documents\ROXTRA"
```

The helper checks the latest published release. It skips older and equal versions, drafts and previews.
It verifies the ZIP against GitHub's digest and checks the files. Backups go in a sibling folder ending in `.roxtra-updates`.
Releases requesting new permissions need a manual update. Pause the scheduled job to stop automatic downloads.

Keep Developer mode on. ROXTRA checks for a newer local version every 15 minutes. It waits while Roblox is active,
a ROXTRA page is open or the vault is unlocked. Refresh existing Roblox tabs when convenient.
Older builds need one manual reload to pick up this feature.
The helper does not renew itself. If you set it up before 1.1.0, copy it again: the old one refuses 1.2.0 and newer.

</details>

<details>
<summary><b>Problems?</b></summary>

<br>

- **"Manifest file is missing"**: you picked the outer folder. Pick the one with `manifest.json` directly inside it.
- **Nothing changes on Roblox**: refresh the Roblox tab, and check that ROXTRA's switch is on in the extensions page.
- **The browser warns about developer-mode extensions**: that's normal for extensions not installed from the store. Click to keep it.
- **Firefox**: there's a build, but it's untested. Use Chrome, Brave or Edge for now.

</details>

## Features

- **Accounts**: switch between your own saved accounts. Their logins are encrypted with your passphrase.
- **Friends**: pin friends, mark best friends, add titles, make categories and use filters. Tags on friend requests (Verified, Veteran, New account). Banned friends show their real name and avatar. Optional online and in-game notifications.
- **Profiles**: tags (Staff, Video Star, Banned, your own), what someone wears with prices, their outfits and private notes.
- **Games**: server browser with friends marked, subplaces, events, badge tools, a store tab with your total spent and private server tools.
- **Avatar**: 3D editor, multiple accessories, exact body scales and colors, outfit rotator and an outfit per game.
- **Items and trades**: market insights, Rolimons values, fair-trade band, risk score, trade filters and notifications.
- **Money**: Robux to real money, Roblox Plus prices, spending panel and DevEx value.
- **Power Search** (Ctrl+K): users, games, items, communities, Creator Docs and DevForum.
- **Streamer mode** and quick privacy buttons.
- **Looks**: AMOLED black, accent color, retro options, custom CSS, and a layout editor for Home, the sidebar and the top bar.
- **Theme packs**: re-color all of Roblox with one file you can share. Four are built in; [docs/THEMING.md](docs/THEMING.md) shows how to make your own.

The full list is in [FEATURES.md](FEATURES.md).

## Privacy

- Settings, notes, tags and playtime stay in your browser.
- Saved logins are encrypted with your passphrase, and ROXTRA uses them only with Roblox. If you export them, the file is plain text: keep it to yourself.
- A chat you connect (MCP, off by default) can read and use your Roblox account. Once your saved accounts are unlocked, it can export their logins too.
- ROXTRA talks to Roblox, and to Rolimons for item and player values. You can switch Rolimons off.
- A Google font or your own custom CSS can load files from other sites, but only if you choose one.
- No ads, no analytics, no tracking.

The details are in the [privacy policy](PRIVACY.md).

## More

- [Connect ROXTRA to a chat (MCP)](docs/CHAT.md): optional and off by default. Lets a chat app you choose work with your Roblox account.
- [Run it on a server](docs/SERVER.md)
- [Work on the code](CONTRIBUTING.md)

## Credits and licence

ROXTRA is free software under the [GPL-3.0](LICENSE). Libraries and thanks are in [CREDITS.md](CREDITS.md).
Ideas came from [RoValra](https://github.com/NotValra/RoValra), BTRoblox, RoSeal, RoGold and RoAvatar.

ROXTRA is not affiliated with, endorsed by or sponsored by Roblox Corporation or Rolimons.
