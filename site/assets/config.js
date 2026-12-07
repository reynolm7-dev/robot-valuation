/* Backend settings (Supabase). See supabase/README.md for setup.
   Both values are PUBLIC by design: the anon key can only do what the row-level security rules in
   supabase/schema.sql allow. Never put the service_role key here.
   While these are empty, the site works without accounts: requests open an email instead. */
window.ASSAY_CONFIG = {
  supabaseUrl: "",        // e.g. "https://abcdefghijkl.supabase.co"
  supabaseAnonKey: "",    // Project Settings -> API Keys -> publishable key (sb_publishable_...)
  /* The Assay sheet: the Google Apps Script web app URL (see tools/assay-sheet.gs). The site reads published robots
     from its "Listings" tab and adds each search and request to its "Site log" tab. Public by design: it only reveals
     published listing columns and can only append log rows. Empty = listings come from assets/listings.js and
     nothing is recorded. */
  sheetEndpoint: ""       // e.g. "https://script.google.com/macros/s/…/exec"
};
