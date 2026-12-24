const app = "https://hub.home/";

export const appLinks = {
  home: app,
  travel: `${app}#travel/now`,
  reminders: `${app}#lists/reminders`,
  watching: `${app}#lists/watching`,
  inbox: `${app}#jarvis/inbox`,
  claudePages: `${app}#jarvis/claude`,
  email: `${app}#calendar/email`,
  downloads: `${app}#media/downloads`,
  deals: `${app}#deals/best`,
  dealsByType: `${app}#deals/type`,
  dealSearches: `${app}#deals/searches`,
  health: `${app}#health`,
  updates: `${app}#updates`,
  security: `${app}#security`,
  everyDevice: `${app}#house/devices`,
  door: `${app}#room/door`,
  sensors: `${app}#room/sensors`,
  printer: `${app}#workshop/print`,
  filament: `${app}#workshop/filament`,
} as const;
