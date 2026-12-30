/* Family dashboard shell fixture.
 *
 * Mirrors the deployed shell topology (config/config.js) with lightweight,
 * network-free stand-in page modules: tabbed pages in fullscreen_below, the
 * nav dock in top_right, an invisible gesture zone at the dock bottom, and
 * the screensaver pair (MMM-ScreenSleep + MMM-iCloudFrame) in
 * fullscreen_above. Used by tests/e2e/family_shell_spec.js to guard the
 * common touch-routing invariants that every feature depends on.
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
				fixed: ["MMM-page-indicator", "MMM-GestureZone", "MMM-ScreenSleep", "MMM-iCloudFrame"]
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
			// Registered after page-indicator so it takes the dock's bottom
			// slot, as in production. A single tap reloads the page directly
			// (no ParentMode prefix ambiguity) so the e2e can observe it.
			module: "MMM-GestureZone",
			position: "top_right",
			config: {
				animationSpeed: 0,
				windowMs: 800,
				longPressMs: 600,
				swipeMinDistancePx: 40,
				zoneHeightPx: 44,
				reloadDelay: 0,
				bindings: [{ gesture: ["tap"], action: "reload" }]
			}
		},
		{
			module: "MMM-ScreenSleep",
			position: "fullscreen_above",
			config: {
				// Manual-show only during tests: never idle-activates, never
				// powers the (nonexistent, off-Pi) panel off.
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
				// No credentials: the Python helper fails to start off-Pi and
				// the module stays in its (hidden) idle state, which is
				// exactly the state these touch-routing tests exercise.
			}
		}
	]
};

/*************** DO NOT EDIT THE LINE BELOW ***************/
if (typeof module !== "undefined") {
	module.exports = config;
}
