# brand-check

Onboards a brand from whatever it has (a website, social posts, screenshots, a guidelines PDF) into a small kit of
design tokens and rules, then scores any new asset against it out of 100, with a fix for every rule it breaks. It
does not design or fix the asset for you, and it does not replace a full brand book.

## Install

You downloaded `brand-check.zip`. Unzip it so this folder lands at `.claude/skills/brand-check/` inside your
project. If you have the folder already, copy it there. Either way, `.claude/skills/brand-check/SKILL.md` must
exist.

Open Claude Code in that project folder. Type `/brand-check`, or just ask to "onboard my brand", "pull the colours
and fonts from our site", or "is this on brand?".

## What you need

- Claude Code (https://claude.com/download or the CLI), on a plan that runs it.
- Python 3.8 or later. The skill checks for it and installs it if it is missing. The one library it uses to read
  colours out of images is installed by the skill the first time an image arrives, into the skill's own folder.
- Something of the brand's: a website link, six to twelve posts or ads as images, or a guidelines file. One link
  is enough to start.

## What you get

- `brand-check/<brand>/tokens/`: the brand's colours, type and layout as design tokens, in the W3C Design Tokens
  format that Figma, Tokens Studio and Style Dictionary read, plus a `tokens.css` built from them.
- `brand-check/<brand>/brand.md`: eight to twelve rules, each with why it exists and how it is checked, and the
  voice in a few lines.
- `brand-check/<brand>/checks/`: one report per asset, with the score, a score per category, a confidence rating
  and the fix for each failed rule.

## Not included

No API keys, no accounts, no image generation. Colours are measured on your own machine; type, layout, imagery and
copy are judged by Claude against the kit. A score is a read against the rules you approved, not a legal or
trademark opinion.

Built by Precinct.

If you want more of this, or you want help building creative leverage for your brand,
go here: https://tryprecinct.com/start
