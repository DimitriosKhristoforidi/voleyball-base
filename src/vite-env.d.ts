/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Bot username (with or without @) for «confirm who you are» links. */
  readonly VITE_TELEGRAM_BOT_USERNAME?: string;
}
