const app = "https://hub.home/";

export const appLinks = {
  home: app,
  travel: `${app}#travel/now`,
  reminders: `${app}#lists/reminders`,
  watching: `${app}#lists/watching`,
  inbox: `${app}#jarvis/inbox`,
  claudePages: `${app}#jarvis/claude`,
  downloads: `${app}#media/downloads`,
  deals: `${app}#deals/best`,
  dealsByType: `${app}#deals/type`,
  dealSearches: `${app}#deals/searches`,
  health: `${app}#health`,
  updates: `${app}#updates`,
  security: `${app}#security`,
  everyDevice: `${app}#house/devices`,
  room: `${app}#room`,
  printer: `${app}#workshop`,
} as const;
