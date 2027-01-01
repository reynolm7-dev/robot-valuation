// What the app's sentences call a page. The sources use the names of the menu from before the four workspaces (Tasks, Stock, Readers,
// Profit); a build with the workspaces calls each page what its menu calls it (site/app/workspaces.js). Done once, in the build, so a
// sentence never sends anyone to a page the menu doesn't name.
const NAMES = [
  [/\b(?:on|in|under) the Tasks page\b/g, "in the Inbox"], [/\b(?:on|in|under) Tasks\b/g, "in the Inbox"], [/\bOn Tasks\b/g, "In the Inbox"], [/\bOpen Tasks\b/g, "Open the Inbox"],
  [/\bon (<a href="#\/tasks">)Tasks</g, "in the $1Inbox<"], [/(['"`])Tasks: work for people/g, "$1Inbox: work for people"],
  [/\b(the|The) Stock (page|list)\b/g, "$1 Materials $2"], [/\b(on|in|Open) Stock\b/g, "$1 Materials"],
  [/\bthe Readers page\b/g, "the Data health page"], [/\b(on|under|Open) Readers\b/g, "$1 Data health"],
  [/\b(on|in|Open) Profit\b/g, "$1 Order profit"], [/(<a href="#\/profit">)Profit</g, "$1Order profit<"], [/: Profit shows\b/g, ": Order profit shows"],
  [/\b(readers: ')Readers'/g, "$1Data health'"], [/\b(stock: ')Stock'/g, "$1Materials'"], [/\b(profit: ')Profit'/g, "$1Order profit'"],   // the areas' names, for their buttons
];
export const menuNames = code => NAMES.reduce((s, [from, to]) => s.replace(from, to), code);
