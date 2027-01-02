import { settings as week, tokens } from "../week/settings.mjs";

export { tokens };

const people = {
  LEAVE_PLACES: "The office=Harbour Steps+4,The Lab Arms=Lantern Square+3",
  STATION_BOARD_NAMES: "Fernley:XAC,Marlow Cross:XEB,Bracken Junction:XBJ,Foxhollow:XFX",
};

const travel = {
  PLANES: "on",
  PLANES_RADIUS_KM: "30",
  RAIL_RADAR: "on",
  RAIL_RADAR_BOX: "-2.00,52.00,-1.00,53.00",
  RAIL_RADAR_STATIONS: "XBJ,XEB,XCP",
  TFGM_KEY: "demo-tram-key-not-real",
  TRAIN_SHARE: "off",
  TRAM_RADAR: "timetable",
  TRAM_TIMETABLE: "on",
  TRAMS: "on",
  TRAMS_FROM: "Station Approach",
  TRAMS_HOME_TOWARDS: "Observatory Hill",
  TRAMS_TOWARDS: "Lighthouse Road,Harbour Steps",
  TRAMS_TO: "Harbour Steps",
  WATCHERS_TRAINS: "on",
};

const day = {
  BINS_HOUSE: "14",
  BINS_STREET: "Juniper Lane",
  BINS_POSTCODE: "ZZ1 2AB",
  DELIVERIES: "on",
  EMAIL_READER: "on",
  GMAIL: "on",
  MISSION: "on",
  OFFICE_DAYS: "tue,wed,thu",
};

const fun = {
  FOOTBALL: "on",
  FOOTBALL_COMPETITION: "ELC",
  FOOTBALL_KEY: "0123456789abcdef0123456789abcdef",
  FOOTBALL_TEAM: "7001",
  GAMES_FRIENDS: "on",
  HOUSE_SOUNDS: "on",
  LIBRARY_GENRES: "Adventure,Mystery",
  LIBRARY_JELLYFIN_TOKEN: "0123456789abcdef0123456789abcdef",
  LIBRARY_JELLYFIN_USER: "0123456789abcdef0123456789abcdef",
  LIBRARY_PHONE: "off",
  LIBRARY_PLAY: "on",
  PARTY: "on",
  RADARR_API_KEY: "demo-radarr-key-0000000000000000",
  SEERR_API_KEY: "demo-seerr-key-00000000000000000",
  SONARR_API_KEY: "demo-sonarr-key-0000000000000000",
  XBOX: "on",
  XBOX_API_KEY: "demo-xbox-key-000000000000000000",
};

const house = {
  GUEST_WIFI: "on",
  HOME_PHONE: "Phone",
  JARVIS_LIGHT: "on",
  LIGHTS_BULBS: "ceiling:big light@192.168.1.50,desk lamp@192.168.1.51,shelf@192.168.1.52",
  ROOM_TWIN: "on",
  TAILSCALE_CLIENT_ID: "demo-tailscale-id",
  TAILSCALE_CLIENT_SECRET: "demo-tailscale-secret",
  WAKE_LIGHT: "on",
  WALL_ROOM_TWIN: "on",
  WHO_HOME: "on",
  WIFI_PASSWORD: "not-a-real-password",
  WIFI_SSID: "Juniper Lane",
  WLED: "off",
};

const making = {
  FORGE_IDEAS: "on",
  CANVAS_PAGES: "on",
  DEALS: "on",
  DEALS_AI: "off",
  DRIVE_MODE: "on",
  EBAY_CLIENT_ID: "demo-ebay-client-id",
  EBAY_CLIENT_SECRET: "demo-ebay-client-secret",
  EBAY_ENVIRONMENT: "production",
  MODELS: "on",
  MODEL_DESIGN: "on",
  PARTS_DEALS: "on",
  PRINT_WATCH: "off",
  PRINTER_PLUG: "on",
  PRINTER_PLUG_HOST: "192.168.1.42",
  THINGIVERSE_TOKEN: "demo-thingiverse-token",
};

const server = {
  ADMIN_REACH: "tailnet",
  BACKUP_DRILL: "on",
  BACKUP_EXPECTED: "on",
  CATCH_UP_REPOS: "example/home-hub,example/robot,example/weather-clock",
  CHORES: "off",
  GITHUB: "on",
  LOCKDOWN: "off",
  LOGIN_GUARD: "on",
  GITHUB_TOKEN: "github_pat_demo_page_0123456789ab",
  PROJECTS: "example/home-hub,example/robot,example/weather-clock",
  PROJECTS_BRAIN: "on",
  PROJECTS_GITHUB_TOKEN: "github_pat_demo_projects_0123456789ab",
  SESSIONS: "off",
  SWITCHES: "off",
};

const wall = {
  WALL_GLOW: "on",
  WALL_PROJECTS_BRAIN: "on",
  WALL_STANDBY: "",
  WALL_WEATHER_TOP: "on",
};

export const settings = { ...week, ...people, ...travel, ...day, ...fun, ...house, ...making, ...server, ...wall };
