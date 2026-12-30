/* Family dashboard shell fixture with the manual screensaver gesture wired.
 *
 * Same shell as family_shell.js, plus MMM-ParentMode so the deployed
 * 5-tap gesture (tap x5 on the gesture zone -> MMM-ScreenSleep shows the
 * iCloud frame) can be driven end-to-end. Used by
 * tests/e2e/family_shell_spec.js.
 */
const config = {
	address: "0.0.0.0",
	ipWhitelist: [],
	port: 8080,
	language: "en",
	timeFormat: 12,
	units: "imperial",

	modules: [
		{
			module: "MMM-pages",
			config: {
				animationTime: 0,
				modules: [["helloworld"], ["compliments"]],
				fixed: ["MMM-page-indicator", "MMM-GestureZone", "MMM-ParentMode", "MMM-ScreenSleep", "MMM-iCloudFrame"]
			}
		},
		{
			module: "MMM-page-indicator",
			position: "top_right",
			config: {
				pages: 2,
				activeBright: true,
				showPageNumberOnHover: false
			}
		},
		{
			module: "helloworld",
			position: "fullscreen_below",
			config: {
				text: "Family Shell Page Zero"
			}
		},
		{
			module: "compliments",
			position: "fullscreen_below",
			config: {
				compliments: {
					morning: [],
					afternoon: [],
					evening: [],
					anytime: ["Family Shell Page One"]
				}
			}
		},
		{
			module: "MMM-GestureZone",
			position: "top_right",
			config: {
				animationSpeed: 0,
				windowMs: 800,
				longPressMs: 600,
				swipeMinDistancePx: 40,
				zoneHeightPx: 44,
				reloadDelay: 0
				// Bindings are sent by MMM-ParentMode, as in production.
			}
		},
		{
			module: "MMM-ParentMode",
			position: "top_right",
			config: {
				animationSpeed: 0,
				reloadDelay: 0
			}
		},
		{
			module: "MMM-ScreenSleep",
			position: "fullscreen_above",
			config: {
				// > 0 so the manual 5-tap show is enabled; large enough to
				// never idle-activate during the test. Power-off disabled.
				screensaverIdleTimeout: 60 * 60 * 1000,
				dayIdleTimeout: 0,
				nightIdleTimeout: 0,
				tickInterval: 1000,
				wakeOnTouch: true
			}
		},
		{
			module: "MMM-iCloudFrame",
			position: "fullscreen_above",
			config: {
				slideInterval: 60 * 1000
			}
		}
	]
};

/*************** DO NOT EDIT THE LINE BELOW ***************/
if (typeof module !== "undefined") {
	module.exports = config;
}
