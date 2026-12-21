// Friend pins, categories and titles in a settings file. `home-friends` owns the data; this is all the settings page needs of it.
export type FriendData = {
  /** For the export: every saved account's friend data, or null when there is none. Rejects when it can't be read. */
  collect(): Promise<unknown>;
  /** Merge a file's friend data into what is here. Nothing is lost. Returns for how many accounts something was added. */
  merge(file: unknown): Promise<number>;
};
