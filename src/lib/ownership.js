// Who may change a city. The database row still has an owner id. The
// page never receives that id. It receives isOwner, and the routes use
// callerOwns so a phone that opened a city code cannot act as the owner.

// True only when this user id is the one stored on the save.
export function callerOwns(save, userId) {
  return Boolean(save && userId && save.ownerId === userId);
}

// A payload written before isOwner existed is this phone's own city.
// A guest payload always sends false, which hides Log run, Race day,
// and Reset.
export function viewerOwns(save) {
  return Boolean(save) && save.isOwner !== false;
}

// The first sign-in pulls Strava on its own. A guest's sync clock is
// empty too, and that used to import their runs into the owner's city.
export function shouldAutoSync(save, connected) {
  return Boolean(connected && viewerOwns(save) && !save.demo && !save.lastSyncedAt);
}
