# Setup: what the skill needs, and how it installs it

The skill installs what it needs itself. Tell the reader in one line what you are installing and why, then do it.
Ask them only for what their computer will not let you do: a click on a system dialog, or an administrator
password you must never type for them.

## Required: Python 3.8 or later

Runs `scripts/brandcheck.py`, which reads websites, measures colours and does the scoring arithmetic.

- **Mac.** Run `xcode-select --install`. A window opens; say: "A window just opened asking to install Apple's
  command line tools. Click Install, and tell me when it finishes." If Homebrew is present (`command -v brew`),
  `brew install python` works with no window.
- **Linux.** If `sudo -n true 2>/dev/null` succeeds, `sudo apt-get install -y python3 python3-venv` (Debian,
  Ubuntu) or `sudo dnf install -y python3` (Fedora). If it needs a password, give the reader the command to run.
- **Windows.** `winget install --id Python.Python.3.12 -e --accept-source-agreements --accept-package-agreements`,
  then a new terminal. If only `py` works, use `py` wherever the skill says `python3`.

## Installed on first use: Pillow

`colors` and `compare` read pixels with Pillow. The first time either runs, the script makes a private
environment in the skill's own folder (`SKILL/.venv`), installs Pillow there and carries on. Nothing touches the
system's Python; deleting the skill's folder removes it. If the install fails (no internet, a locked-down
machine), colour can still be judged by eye, and every report says colour was not measured.

## Optional: a browser or fetch tool

`site` reads a page's code. Looking at the page itself (layout, imagery, the words) needs a browser or web fetch
tool in the reader's Claude. Without one, ask for two or three screenshots of the site.
