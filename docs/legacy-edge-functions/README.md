# Archived Edge Functions

- `r2-upload-url` is a legacy uploader. The deployed and maintained function is `tu-r2-media`; do not deploy the archived function.
- `record-qualified-view` was not deployed because its client-reported view duration/session data was not sufficiently fraud-resistant. Do not deploy it until a signed playback-session design and server-side deduplication are implemented.

Only functions under `supabase/functions/` are candidates for production deployment.