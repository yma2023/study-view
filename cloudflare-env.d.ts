declare namespace Cloudflare {
  interface Env {
    ACCESS_TEAM_DOMAIN?: string;
    ACCESS_AUD?: string;
    ACCESS_ALLOWED_EMAILS?: string;
    STUDY_LOCAL_MODE?: string;
    ASSETS?: Fetcher;
    DB: D1Database;
    BUCKET: R2Bucket;
  }
}
