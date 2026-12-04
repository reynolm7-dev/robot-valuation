/* Backend settings (Supabase). See supabase/README.md for setup.
   Both values are PUBLIC by design: the anon key can only do what the row-level security rules in
   supabase/schema.sql allow. Never put the service_role key here.
   While these are empty, the site works without accounts: requests open an email instead. */
window.ASSAY_CONFIG = {
  supabaseUrl: "",        // e.g. "https://abcdefghijkl.supabase.co"
  supabaseAnonKey: "",    // Project settings -> API -> Project API keys -> anon / public
  /* Demand log: the Google Apps Script web app URL that adds each search and request to the "Site log" tab of the
     demand-log sheet (see tools/demand-log.gs). Public by design: it can only append rows. Empty = nothing is recorded. */
  logEndpoint: ""         // e.g. "https://script.google.com/macros/s/…/exec"
};
