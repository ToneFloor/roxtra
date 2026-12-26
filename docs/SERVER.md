# ROXTRA on a server

## On a server

ROXTRA also runs on a Linux server without a screen, so a chat can reach it when your own computer is off.
You need an Ubuntu or Debian server (64-bit Intel or AMD, 2 GB of memory) and a [VNC viewer](https://tigervnc.org) on your computer.

**Read this first**

- **The server then holds your Roblox logins.** Whoever gets into it can act as you. Use a server that only you can sign in to.
- **Only connect a chat you trust with your accounts.** Calls run without a question, and what the chat reads goes to its provider. See [Connect ROXTRA to a chat](CHAT.md).
- **Never use root.** Got only a root login? Run `adduser me && adduser me sudo`, then sign in as `me`.
- **Never add `--no-sandbox`**, whatever a guide says. It lets a bad web page out of the browser.
- **Never open a browser debugging port or the VNC port to the internet.** Everything below goes through SSH.
- Roblox may ask for a check, because the login comes from a new place.

**1. Install Chrome, Node.js and a screen for the first sign-in**

```sh
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
curl -fsSLO https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb
sudo apt-get install -y ./google-chrome-stable_current_amd64.deb nodejs git xvfb openbox x11vnc
```

Brave, Edge and Vivaldi work the same way from their own `.deb`. Ubuntu's `chromium` does not: it is a snap, and a snap can't start the helper.

**2. Install ROXTRA and its helper**

```sh
git clone https://github.com/ToneFloor/roxtra.git ~/roxtra
cd ~/roxtra && npm ci && npm run build
node scripts/install-mcp.mjs dist/chrome
```

The last command prints the line your chat needs in step 5.

**3. Sign in once, on a borrowed screen**

On the server. It asks you to choose a VNC password, then waits:

```sh
xvfb-run -s "-screen 0 1280x900x24" sh -c "openbox & x11vnc -localhost -usepw -forever -bg -q && google-chrome --password-store=basic --no-first-run"
```

On your own computer, run `ssh -L 5900:127.0.0.1:5900 USER@SERVER` and open `127.0.0.1:5900` in the VNC viewer. In the browser you see there:

1. Type `chrome://extensions` in the address bar. Turn on **Developer mode**, click **Load unpacked** and pick `roxtra/dist/chrome` in your home folder.
2. Log in to Roblox. In ROXTRA's settings, open **Accounts**, choose a passphrase and save your account.
3. Open ROXTRA's toolbar popup, then **Remote control → Connect MCP → Allow**. ROXTRA restarts once; open the popup again to see "Connected".
4. Close the browser window. The command on the server ends.
5. Delete the VNC password you chose: `rm -f ~/.vnc/passwd`. You choose a new one next time.

`--password-store=basic` is needed because a server has no keyring. It also means that anyone who can read this user's files can use the Roblox login in that browser. So give ROXTRA a user of its own on the server, and don't let Chrome save passwords there.

**4. Keep it running, also after a reboot**

```sh
mkdir -p ~/.config/systemd/user
cat > ~/.config/systemd/user/roxtra.service <<'EOF'
[Unit]
Description=Browser with ROXTRA

[Service]
ExecStart=/usr/bin/google-chrome --headless=new --user-data-dir=%h/.config/google-chrome --password-store=basic about:blank
Restart=always
RestartSec=5

[Install]
WantedBy=default.target
EOF
sudo loginctl enable-linger "$USER"
systemctl --user daemon-reload
systemctl --user enable --now roxtra
```

Keep `--user-data-dir`: without it, Chrome starts with an empty profile when it has no screen, and ROXTRA is not in it.
To open the browser on the borrowed screen again, run `systemctl --user stop roxtra` first.

**5. Connect a chat and unlock**

A chat on another computer starts the helper through SSH, with a key that needs no password prompt. In Claude Code:

```
claude mcp add --scope user roxtra -- ssh -T USER@SERVER /usr/bin/node /home/USER/.local/share/Roxtra/MCP/mcp.mjs
```

A chat on the server itself uses the same line without `ssh -T USER@SERVER`.

Your saved accounts lock at every browser start. Ask the chat to unlock them with your passphrase.
ROXTRA stores the passphrase nowhere, but your chat app keeps the conversation on its computer and its provider sees it. Use a passphrase you use nowhere else. After five wrong tries it waits 10 minutes.

**Update** (your accounts lock again):

```sh
cd ~/roxtra && git pull && npm ci && npm run build && node scripts/install-mcp.mjs dist/chrome && systemctl --user restart roxtra
```

Then restart your chat app: an open chat still uses the old helper. If the update stops halfway, for example because the disk is full, run the same line again.

**Remove it:** remove everybody you share with first, see below. Then:

```sh
systemctl --user disable --now roxtra
sudo loginctl disable-linger "$USER"
rm ~/.config/systemd/user/roxtra.service ~/.config/*/NativeMessagingHosts/com.roxtra.roles.json
rm -r ~/.local/share/Roxtra ~/roxtra
```

Your Roblox login is still in the browser's own folder. Sign out there first, or delete `~/.config/google-chrome` too if you use that browser for nothing else.

**Not on a server:** joining a game. It needs Roblox itself, and the chat gets "Roblox isn't on this computer".

**Something wrong?** `systemctl --user status roxtra` shows whether the browser runs. If a chat says "not connected", the browser is not running or step 3.3 is missing.

## Share an account on a server

You can let somebody use one Roblox account from their own chat app, without giving them its login.

**Read this first**

- **Whoever has the server has the account.** Share from your own server only, never from one somebody else runs for you.
- **Never add a key that somebody sends you unless you know them.** "Just run this command and add me" is how accounts get stolen.
- Roblox sees everything they do as you. Whether you may share an account under Roblox's rules is your own risk.
- 2-step verification stays with you. Never pass a code on.
- For daily community work, a role on their own account is safer than this.

**1. Set up the server** with [On a server](#on-a-server), steps 1 to 4, and sign in there to the account you want to share.
Use a browser profile that holds only this account.

**2. They make a key** on their own computer (Windows, macOS or Linux), in a terminal:

```
ssh-keygen -t ed25519
cat ~/.ssh/id_ed25519.pub
```

They press Enter at each question, without a passphrase. If it asks to overwrite a file, they answer `n`: they have a key already.
They send you the line that starts with `ssh-ed25519`. It is not a secret. The file without `.pub` is: nobody should ever send that one.

**3. You add them**, on the server:

```sh
node ~/.local/share/Roxtra/MCP/guests.mjs add partner
```

It asks for their key and your server's address, shows what they will be able to do, and waits until you type `yes`.

**4. They paste the block** it prints into their chat app's MCP settings. They install nothing of ROXTRA. Windows 10 and newer have `ssh` built in.

**What they can do**

- Always, without any switch: look at what the account sees, except private chats, DevEx numbers and the seller ledger. They can also:
  - send, accept and decline friend requests, follow people, give friends nicknames
  - change the avatar and the saved outfits
  - accept people into communities
  - follow and unfollow games
  - take free items, and buy for as much as the daily Robux limit allows
- The Robux limit is 0 until you set it with `--robux 500`. Days change at midnight UTC. A payment without a clear answer counts as spent.
- Only when you turn it on by name, such as `--allow trades,selling`:

| Name | What it opens |
|---|---|
| `trades` | Send, answer, accept and cancel trades. The Robux limit does not count limiteds they give away |
| `payouts` | Send out a community's Robux, also as Roblox's fee for a community's item. Each payment counts for the Robux limit. See DevEx numbers |
| `selling` | Make and sell items, passes and products, change prices, resell limiteds. Sort creations into folders, edit public looks, see the seller ledger |
| `deleting` | Delete items, badges, outfits, events, posts, empty roles, friends. Block people |
| `kicking` | Kick and ban community members, decline join requests |
| `roles` | Change roles, who has them, who can edit your games, and community settings. Such a role can hold the right to spend |
| `joining` | Join communities |
| `games` | Change your games and their servers. Make and change private servers, their links and who may join |
| `messages` | Read private chats, write as the account, change its profile, favorites and votes |

- Never: see the login, get a shell on the server, use another account, use API keys, read or upload files, send any other request to Roblox, cash out, or change the password, e-mail, 2-step, privacy or who owns a community.

**Look, change, end**

```sh
node ~/.local/share/Roxtra/MCP/guests.mjs list
node ~/.local/share/Roxtra/MCP/guests.mjs add partner --allow trades --robux 500
node ~/.local/share/Roxtra/MCP/guests.mjs remove partner
```

`list` shows what is on and what they did last. `add` again replaces the earlier choice. `remove` also cuts a connection that is open.

**What they did** is written to `guest-partner.log` in the same folder, before each change goes out and again with its end. Refused calls are in it too.
It holds the tool, ids and numbers, never a message or a code. They can't reach or change it.
One file takes 5 MB, about 15,000 changes; then it becomes `guest-partner.log.old` and a new one starts. The one before that is deleted, but never when it is younger than 7 days.
Somebody who fills both files sooner can change nothing until then. To let them go on, move the `.old` file away.

**When you stop using it:** run `remove` for everybody in `list`. **Disconnect** in ROXTRA only pauses them: after the next Connect they are back.
Did you delete ROXTRA already? Then take every line that ends in `roxtra-guest:` and a name out of `~/.ssh/authorized_keys`.
A private server they buy keeps renewing after that, and what they changed stays changed: look through `list` first.
