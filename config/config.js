/* MM Config
 *
 * For more information on how you can configure this file
 * see https://docs.magicmirror.builders/configuration/introduction.html
 * and https://docs.magicmirror.builders/modules/configuration.html
 *
 * You can use environment variables using a `config.js.template` file instead of `config.js`
 * which will be converted to `config.js` while starting. For more information
 * see https://docs.magicmirror.builders/configuration/introduction.html#enviromnent-variables
 */
let config = {
	address: "0.0.0.0",	// Address to listen on, can be:
							// - "localhost", "127.0.0.1", "::1" to listen on loopback interface
							// - another specific IPv4/6 to listen on a specific interface
							// - "0.0.0.0", "::" to listen on any interface
							// Default, when address config is left out or empty, is "localhost"
	port: 8080,
	basePath: "/",	// The URL path where MagicMirror² is hosted. If you are using a Reverse proxy
									// you must set the sub path here. basePath must end with a /
	ipWhitelist: [],	// Set [] to allow all IP addresses
									// or add a specific IPv4 of 192.168.1.5 :
									// ["127.0.0.1", "::ffff:127.0.0.1", "::1", "::ffff:192.168.1.5"],
									// or IPv4 range of 192.168.3.0 --> 192.168.3.15 use CIDR format :
									// ["127.0.0.1", "::ffff:127.0.0.1", "::1", "::ffff:192.168.3.0/28"],

	useHttps: false,			// Support HTTPS or not, default "false" will use HTTP
	httpsPrivateKey: "",	// HTTPS private key path, only require when useHttps is true
	httpsCertificate: "",	// HTTPS Certificate path, only require when useHttps is true

	language: "en",
	locale: "en-US",   // this variable is provided as a consistent location
			   // it is currently only used by 3rd party modules. no MagicMirror code uses this value
			   // as we have no usage, we  have no constraints on what this field holds
			   // see https://en.wikipedia.org/wiki/Locale_(computer_software) for the possibilities

	logLevel: ["INFO", "LOG", "WARN", "ERROR"], // Add "DEBUG" for even more logging
	timeFormat: 12,
	units: "imperial",

  watchTargets: [
    "css/main.css",
    "config/config.js",
    "config/config.env",
    "config/custom.css",
    "config/nav-panel.css",
    "config/calendar-common.css",
    "config/full-month-calendar.css",
    "config/weekly-calendar.css",
    "config/update-notification.css",
    "config/updates-icon.css"
  ],

	modules: [
    {
      module: "MMM-pages",
      config: {
        animationTime: 0, // Instant page transitions
        modules: [
          ["MMM-CalendarExt3Journal"], // 4-Day Calendar View
          ["MMM-CalendarExt3"], // full month calendar
          ["MMM-AnyLists"], // kids' AnyList todo lists
          ["MMM-MLBOffseason"], // Brewers offseason page (slideshow + news + fact) — MANUAL seasonal swap: for the postseason, point this entry back at MMM-MLBPlayoffs and flip the `disabled` flags on the two module entries below, then restart
          ["MMM-DailyComics"] // daily comic strip
        ],
        fixed: [
          "MMM-page-indicator", // Or your touch navigation module, set to 'top_right'
          "updatenotification", // Must stay visible on every page
          "alert", // Alert notifications should not be hidden by page changes
          "MMM-updates-icon", // Yellow update icon pinned to the bottom of the nav dock
          "MMM-GestureZone", // Invisible gesture zone at dock bottom; must stay on every page
          "MMM-ParentMode", // Parent Mode calendar filtering + gesture wiring; no visible output
          "MMM-ScreenSleep", // Idle timer must keep running no matter which page is showing
          "MMM-iCloudFrame" // Picture-frame screensaver overlay; must survive page changes like ScreenSleep
        ]
      }
    },
    {
      module: 'MMM-page-indicator',
      position: 'top_right',
      config: {
        pages: 5,
        activeBright: true,
        showPageNumberOnHover: false
      }
    },
		{
			module: "alert",
		},
		{
			module: "updatenotification",
			position: "top_bar",
			config: {
				// Core repo check fails on our fork (local 'main' vs upstream 'master' -> no origin/main)
				// MMM-ScreenSleep's and MMM-iCloudFrame's own git remotes are
				// private repos; pm2 has no credentials, so `git fetch
				// --dry-run` prompts and fails.
				ignoreModules: ["MagicMirror", "MMM-ScreenSleep", "MMM-iCloudFrame"],
				// Broadcast the UPDATES notification that MMM-updates-icon listens for
				sendUpdatesNotifications: true
			}
		},
		{
			module: 'MMM-updates-icon',
			position: 'top_right',
			config: {
				animationSpeed: 0
			}
		},
		// Registered after MMM-updates-icon so it renders last in the dock and
		// takes the bottom slot. Invisible; holds Parent Mode indicator.
		//   tap + swipe-left        refresh (reload)
		//   tap tap long-press      Parent Mode on
		//   single tap (when on)    Parent Mode off
		{
			module: "MMM-GestureZone",
			position: "top_right",
			config: {
				animationSpeed: 0,
				windowMs: 800, // max gap between contacts in a sequence
				longPressMs: 600,
				swipeMinDistancePx: 40,
				zoneHeightPx: 44,
				reloadDelay: 0
			}
		},
		{
			module: "MMM-ParentMode",
			position: "top_right", // renders nothing; must be `fixed` in MMM-pages
			config: {
				animationSpeed: 0,
				// Calendar names hidden from everyone unless Parent Mode is on.
				parentOnlyCalendars: [
					"Sarah",
					"Andy"
				],
				monthInstanceId: "fourWeekCalendar", // MMM-CalendarExt3 instanceId
				// reloadGesture / parentModeOnGesture / parentModeOffGesture / screensaverGesture (5 taps -> frame) use defaults
				reloadDelay: 400, // ms of tap feedback before reload fires
				indicatorFadeOutMs: 800
			}
		},
		// {
		// 	module: "clock",
		// 	position: "bottom_bar"
		// },
		{
			module: "calendar",
			// header: "Family Calendar",
			// position: "top_left",
			config: {
				maximumNumberOfDays: 40,
				broadcastPastEvents: true, // include earlier-today events so the calendar view can fade them
        calendars: [

          // Sarah (work calendar stays separate; Sarah Work stays visible)
          {
            name: "Sarah Work",
            url: "${CAL_SARAH_WORK_CALENDAR}",
            color: "#CE8A6A"
          },

          // Sarah (parent calendar)
          {
            name: "Sarah",
            url: "${CAL_SARAH_CALENDAR}",
            color: "#CE8A6A"
          },

          // Andy (parent calendar)
          {
            name: "Andy",
            url: "${CAL_ANDY_CALENDAR}",
            color: "#4285F4"
          },

          // Family
          {
            name: "Family",
            url: "${CAL_FAMILY_CALENDAR}",
            color: "#9B8B78"
          },

          // US holidays (Google Calendar, public ICS in config.env)
          {
            name: "Holidays",
            url: "${CAL_HOLIDAYS}",
            color: "#4CBB17" // kelly green
          },

          // Daniel
          {
            name: "Daniel",
            url: "${CAL_DANIEL_CALENDAR}",
            color: "#E67C73"
          },
          {
            name: "Kapow",
            url: "${CAL_KAPOW_CALENDAR}",
            color: "#E67C73"
          },
          {
            name: "Rough Riders",
            url: "${CAL_ROUGH_RIDERS_CALENDAR}",
            color: "#E67C73"
          },
          
          // Luke
          {
            name: "Luke",
            url: "${CAL_LUKE_CALENDAR}",
            color: "#9BB8CC"
          },
          {
            name: "Mustangs",
            url: "${CAL_MUSTANGS_CALENDAR}",
            color: "#9BB8CC"
          },
          
          // Ben
          {
            name: "Ben",
            url: "${CAL_BEN_CALENDAR}",
            color: "#6FA8A0"
          },
          {
            name: "Green Ninjas",
            url: "${CAL_GREEN_NINJAS_CALENDAR}",
            color: "#6FA8A0"
          },
        ]
			}
		},
    {
      module: "MMM-CalendarExt3Journal",
      position: "fullscreen_below",
      config: {
        animationSpeed: 0, // Prevents module re-rendering fade cycles
        height: "100vh",
        width: "100%",
        instanceId: "weekCalendar",
        locale: 'en-US',
        dateHeaderOptions: { month: 'short', day: 'numeric', weekday: 'long' },
        //maxLaneThreshold: 4,
        hourLength: 15,
        beginHour: 6,
        staticTime: true,
        staticWeek: false,
        dayIndex: 0,
        days: 5,
        // Locale week settings, set explicitly (Sunday-first week, week containing
        // Jan 1, Sat+Sun weekend). The module auto-fills these from Intl week info,
        // which is unavailable in some runtimes — an empty/invalid value there left the
        // week view without events rendering. Explicit values override the auto-fill.
        firstDayOfWeek: 0,
        minimalDaysOfNewYear: 1,
        weekends: [0, 6],
        calendarSet: [], // Leave empty to pull from all default calendars
        // NOTE: this module has no fontSize/eventHeight options — it sizes its
        // type from its own em chain. Calendar typography is controlled in
        // config/calendar-common.css via the --cal-* tokens in custom.css.
        refreshInterval: 5 * 60 * 1000 // Refreshes every 5 minute
      }
    },
    {
      module: "MMM-CalendarExt3",
      position: "fullscreen_below", // Choose where this displays on your screen
      config: {
        animationSpeed: 0, // Prevents module re-rendering fade cycles
        mode: "week",
        instanceId: "fourWeekCalendar",
        locale: 'en-US',
        weekIndex: 0,
        weeksInView: 4,
        maxEventLines: 6,
        showCW: false,
        weekdayOptions: { weekday: 'short' }, // not working
        calendarMergePaths: [], // Leave empty to pull from all default calendars
        // Module-level scale. Keep fontSize in step with --cal-font-size and
        // eventHeight sized to fit --cal-title-size; config/calendar-common.css
        // pins the rendered type to the shared --cal-* tokens.
        fontSize: "28px",
        eventHeight: "34px",
        refreshInterval: 5 * 60 * 1000 // Refreshes every 5 minute
      }
    },
    {
      module: "MMM-AnyLists",
      position: "fullscreen_below",
      config: {
        email: "${ANYLIST_EMAIL}",
        password: "${ANYLIST_PASSWORD}",
        lists: ["Daniel", "Luke", "Ben"], // exact AnyList list names, one column each
        refreshOnExternalChange: true, // websocket-driven reload
        maxItemsPerList: 0, // 0 = unlimited
        textAlign: "left",
        showQuantities: false,
        columnSeparator: true,
        header: "To Do", // panel title; '' removes the header bar
        showCheckedToggle: true, // show/hide-checked button on the header's right
        hideCheckedItems: true // initial state; the tap is remembered after that
      }
    },
    {
      // Postseason bracket: disabled during the offseason in favor of
      // MMM-MLBOffseason below. Manual seasonal swap (see MMM-pages
      // entry above): re-enable this, disable MMM-MLBOffseason, and
      // point page 3 back here when the postseason returns.
      module: "MMM-MLBPlayoffs",
      disabled: true,
      position: "fullscreen_below",
      config: {
        animationSpeed: 0,
        season: 2026,
        updateInterval: 60 * 60 * 1000, // refresh hourly
        liveInterval: 15 * 60 * 1000 // every 15 min while a game is in progress
      }
    },
    {
      // Offseason page (issue #8): fun fact card over a pre-generated
      // 2026 key-moments slideshow on the left (a random selection of
      // slidesPerDay photos from the full-season pool each day,
      // auto-advancing every 30 s, tap to advance/pause), and a
      // single-article daily
      // Brewers news digest on the right (fresh fetch each morning;
      // the Brew Crew Ball Atom feed carries the full article text,
      // the MLB feed headline-only — no AI summaries). Slides/facts
      // live in the module's assets/ (regenerate with
      // `npm run generate-slideshow` in the module repo).
      // BREWERS_NEWS_FEED / BREWCREWBALL_RSS are public URLs in
      // config/config.env (no credential), following the COMIC_* pattern.
      module: "MMM-MLBOffseason",
      position: "fullscreen_below",
      config: {
        animationSpeed: 0,
        header: "Brewers Offseason",
        subheader: "2026 World Series Champions",
        feeds: [
          {title: "Brewers News", url: "${BREWERS_NEWS_FEED}"},
          {title: "Brew Crew Ball", url: "${BREWCREWBALL_RSS}"}
        ],
        refreshAt: "06:00", // daily news/rotation rollover
        slideInterval: 30 * 1000, // slideshow auto-advance
        slidesPerDay: 4 // random photos from the full-season pool, reselected daily
      }
    },
    {
      module: "MMM-DailyComics",
      position: "fullscreen_below",
      config: {
        animationSpeed: 0,
        header: "The Funny Papers",
        columns: 2, // strip columns in the Funny Papers grid
        refreshAt: "06:00", // fetch every feed together once daily at 06:00 local
        feeds: [
          { title: "Calvin & Hobbes", url: "${COMIC_CALVIN_AND_HOBBES}" },
          { title: "Peanuts", url: "${COMIC_PEANUTS}" },
          { title: "Garfield", url: "${COMIC_GARFIELD}" },
          { title: "Zits", url: "${COMIC_ZITS}" },
          { title: "The Family Circus", url: "${COMIC_FAMILY_CIRCUS}", halfWidth: true }, // taller/portrait; bottom row at half width
          { title: "The Far Side", url: "${COMIC_FAR_SIDE}", halfWidth: true } // JSON feed; caption text under the strip
          // xkcd: curated kid-friendly archive below (not the live feed)
          // FoxTrot removed until a daily feed is available (was Sundays-only)
        ],
        archives: [
          { title: "xkcd", manifest: "config/xkcd-kid-friendly.json" } // daily-rotating curated pool; regenerate via export-archive in acamann/xkcd-kid-friendly
        ],
        showTitle: true,
        showDate: false
      }
    },
    {
      // Idle state machine: day idle -> screensaver (MMM-iCloudFrame, panel
      // stays on) after screensaverIdleTimeout, full power-off after
      // dayIdleTimeout; overnight powers off after the short night timeout.
      // Must stay 'fixed' in MMM-pages above, or page changes would stop the
      // idle timer.
      module: "MMM-ScreenSleep",
      position: "fullscreen_above",
      config: {
        screensaverIdleTimeout: 10 * 60 * 1000, // picture frame after 10 minutes idle by day
        dayIdleTimeout: 8 * 60 * 60 * 1000, // full power-off after 8 hours untouched by day
        nightIdleTimeout: 5 * 60 * 1000, // 5 minutes overnight (unchanged)
        nightStart: "22:00", // quiet window opens
        nightEnd: "06:00", // quiet window closes
        wakeAt: "06:45", // always back on by the time the day starts
        wakeOnTouch: true, // any tap wakes it, at any hour
        // labwc is the display server. DISPLAY=:0 is Xwayland -rootless, which
        // has no hardware access, so xset/DPMS can never blank this panel.
        wlrOutput: "HDMI-A-1", // name as `wlr-randr` reports it
        waylandDisplay: "wayland-0"
      }
    },
    {
      // iCloud Favorites picture-frame screensaver. Shows only while
      // MMM-ScreenSleep broadcasts its "screensaver" state (10 min day idle);
      // any touch dismisses it back to the dashboard. Photos are fetched on
      // demand by a Python helper (pyicloud) — see docs/MMM-iCloudFrame.md.
      // Must stay 'fixed' in MMM-pages above, or page changes would hide it.
      module: "MMM-iCloudFrame",
      position: "fullscreen_above",
      config: {
        slideInterval: 90 * 1000,
        album: "Favorites",
        user: "${ICLOUD_USER}",
        password: "${ICLOUD_PASSWORD}",
        keepLastFiles: 1, // only the last fetched photo is kept: a dead helper shows one stuck photo instead of silently cycling recent ones
        catalogueRefreshHours: 168, // weekly catalogue rebuild (rare unfavorites)
        authFixHint: "On a computer: ssh mirrorpi, then cd ~/MagicMirror/modules/MMM-iCloudFrame && ./scripts/login.sh, then enter the code shown on a family Apple device."
      }
    },
		// {
		// 	module: "compliments",
		// 	position: "lower_third"
		// },
		// {
		// 	module: "weather",
		// 	position: "top_right",
		// 	config: {
		// 		weatherProvider: "openmeteo",
		// 		type: "current",
    //     lat: 32.95,
    //     lon: -96.71,
    //     units: "imperial"
		// 	}
		// },
		// {
		// 	module: "weather",
		// 	position: "top_right",
		// 	header: "Weather Forecast",
		// 	config: {
		// 		weatherProvider: "openmeteo",
		// 		type: "forecast",
    //     lat: 32.95,
    //     lon: -96.71,
		// 	}
		// },
		// {
		// 	module: "newsfeed",
		// 	position: "bottom_bar",
		// 	config: {
		// 		feeds: [
		// 			{
		// 				title: "New York Times",
		// 				url: "https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml"
		// 			}
		// 		],
		// 		showSourceTitle: true,
		// 		showPublishDate: true,
		// 		broadcastNewsFeeds: true,
		// 		broadcastNewsUpdates: true
		// 	}
		// },
	]
};

/*************** DO NOT EDIT THE LINE BELOW ***************/
if (typeof module !== "undefined") { module.exports = config; }
