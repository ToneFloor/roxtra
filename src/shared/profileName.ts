// The name a profile page shows in its header (for confirm dialogs). Shared by content/friendactions.ts and content/friendExtras.ts.
export const shownName = (): string => {
  const el = document.querySelector<HTMLElement>(".user-profile-header h1, .profile-header-title-container h1, .user-profile-header .profile-name, h1");
  return el?.textContent?.trim().replace(/\s+/g, " ").slice(0, 60) || "this person";
};
