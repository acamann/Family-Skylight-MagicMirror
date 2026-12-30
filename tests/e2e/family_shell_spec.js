const { expect } = require("playwright/test");
const helpers = require("./helpers/global-setup");

/*
 * Common invariants for the family dashboard shell.
 *
 * These tests do not cover any one page's content. They guard the shared
 * plumbing every feature depends on, against the deployed-config topology
 * (see tests/configs/family_shell.js):
 *
 *   - taps in the workspace reach the fullscreen_below page modules, even
 *     though an invisible screensaver overlay sits in fullscreen_above;
 *   - taps in the nav dock reach MMM-page-indicator (page switching) and
 *     the invisible MMM-GestureZone (gesture bindings);
 *   - the picture frame, once shown by the manual 5-tap gesture, covers
 *     the workspace, and a tap dismisses it back to a reachable workspace.
 *
 * Run just these before landing any change, module or config:
 *   npm run test:e2e:family
 */

// Poll fn() until it returns truthy or the deadline passes. Errors are
// swallowed while polling (page reloads destroy execution contexts).
const waitUntil = async (fn, timeoutMs = 15000) => {
	const deadline = Date.now() + timeoutMs;
	let lastError = null;
	while (Date.now() < deadline) {
		try {
			if (await fn()) return true;
		} catch (error) {
			lastError = error;
		}
		await new Promise((resolve) => setTimeout(resolve, 200));
	}
	if (lastError) throw lastError;
	return false;
};

describe("Family shell touch routing", () => {
	let page;

	// Topmost-first hit stack at a point, described by nearest region/module.
	const hitStackAt = (x, y) => page.evaluate(
		({ x, y }) => document.elementsFromPoint(x, y).map((el) => ({
			tag: el.tagName,
			className: typeof el.className === "string" ? el.className : "",
			region: el.closest(".region")?.className ?? "",
			module: el.closest(".module")?.className ?? ""
		})),
		{ x, y }
	);

	const centerOf = async (locator) => {
		const box = await locator.boundingBox();
		if (!box) throw new Error("locator has no bounding box");
		return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
	};

	const installWorkspaceClickCounter = (selector) => page.evaluate(
		(selector) => {
			const el = document.querySelector(selector);
			if (!el) throw new Error(`no element for ${selector}`);
			window.__familyClicks = 0;
			el.addEventListener("click", () => {
				window.__familyClicks += 1;
			});
		},
		selector
	);

	describe("with the screensaver frame inactive", () => {
		beforeAll(async () => {
			await helpers.startApplication("tests/configs/family_shell.js");
			await helpers.getDocument();
			page = helpers.getPage();
		});

		afterAll(async () => {
			await helpers.stopApplication();
		});

		it("workspace taps hit the fullscreen_below page module, not the fullscreen_above overlay", async () => {
			const workspaceModule = page.locator(".region.fullscreen.below .module.helloworld");
			await expect(workspaceModule).toContainText("Family Shell Page Zero");

			const { x, y } = await centerOf(workspaceModule);
			const stack = await hitStackAt(x, y);
			const top = stack[0];

			// Regression: MMM-iCloudFrame's root CSS once matched the
			// MagicMirror module wrapper as well as its inner frame root,
			// turning the (hidden) wrapper into a full-viewport,
			// pointer-events:auto layer over the whole workspace.
			expect(top.region).toContain("fullscreen below");
			expect(top.module).toContain("helloworld");
			expect(top.region).not.toContain("fullscreen above");
			expect(top.module).not.toContain("MMM-iCloudFrame");
		});

		it("a real click on the workspace module registers", async () => {
			const workspaceModule = page.locator(".region.fullscreen.below .module.helloworld");
			await installWorkspaceClickCounter(".region.fullscreen.below .module.helloworld .module-content");

			// Playwright's click actionability fails if another element
			// intercepts at the click point, so reaching the handler at
			// all proves no overlay is swallowing the tap.
			await workspaceModule.click({ timeout: 5000 });
			expect(await waitUntil(() => page.evaluate(() => window.__familyClicks === 1), 5000)).toBe(true);
		});

		it("dock taps hit MMM-page-indicator and switch pages", async () => {
			const dotTwo = page.locator(".MMM-page-indicator .circle-wrapper").nth(1);

			const { x, y } = await centerOf(dotTwo);
			const stack = await hitStackAt(x, y);
			expect(stack[0].region).toContain("top right");
			expect(stack[0].module).toContain("MMM-page-indicator");

			await dotTwo.click({ timeout: 5000 });
			await expect(page.locator(".region.fullscreen.below .module.compliments")).toContainText("Family Shell Page One");

			const workspaceModuleHidden = await page.evaluate(() => document.querySelector(".module.helloworld")?.classList.contains("hidden"));
			expect(workspaceModuleHidden).toBe(true);
		});

		it("a gesture-zone tap registers (tap binding reloads the page)", async () => {
			const zone = page.locator(".module.MMM-GestureZone .gesture-zone");
			await expect(zone).toBeVisible();

			await page.evaluate(() => {
				window.__familyMarker = "before-reload";
			});
			await zone.click({ timeout: 5000 });

			// The tap binding's action is reload (delay 0). The marker only
			// disappears if the reload actually happened.
			const reloaded = await waitUntil(async () => (await page.evaluate(() => window.__familyMarker)) === undefined, 15000);
			expect(reloaded).toBe(true);
		});
	});

	describe("picture frame via the manual screensaver gesture", () => {
		beforeAll(async () => {
			await helpers.startApplication("tests/configs/family_shell_screensaver.js");
			await helpers.getDocument();
			page = helpers.getPage();
		});

		afterAll(async () => {
			await helpers.stopApplication();
		});

		it("5-tap gesture shows the frame over the workspace; a tap dismisses it and the workspace is reachable again", async () => {
			const zone = page.locator(".module.MMM-GestureZone .gesture-zone");
			await expect(zone).toBeVisible();
			await expect(page.locator(".region.fullscreen.below .module.helloworld")).toContainText("Family Shell Page Zero");

			const backdrop = page.locator(".MMM-iCloudFrame .frame-backdrop");

			// Record what the zone actually receives, for failure diagnosis.
			await page.evaluate(() => {
				window.__tapRec = [];
				const zoneEl = document.querySelector(".module.MMM-GestureZone .gesture-zone");
				for (const type of ["pointerdown", "pointerup"]) {
					zoneEl.addEventListener(type, (event) => window.__tapRec.push({ type, at: Math.round(event.timeStamp), x: event.clientX, y: event.clientY }));
				}
			});

			// ParentMode re-sends (and resets) the gesture bindings on
			// ALL_MODULES_STARTED / DOM_OBJECTS_CREATED, which can wipe a
			// tap sequence still in flight during startup. Retry the
			// sequence until the frame actually shows.
			let shown = false;
			for (let attempt = 0; attempt < 3 && !shown; attempt++) {
				for (let tap = 0; tap < 5; tap++) {
					await zone.click({ timeout: 5000 });
				}
				shown = await waitUntil(() => backdrop.isVisible(), 3000);
			}
			if (!shown) {
				const dump = await page.evaluate(() => ({
					taps: window.__tapRec,
					rootClass: document.querySelector(".module.MMM-iCloudFrame .module-content")?.firstElementChild?.className,
					indicatorClass: document.querySelector(".gesture-zone-indicator")?.className,
					url: location.href
				}));
				throw new Error(`frame never showed after 5-tap gestures: ${JSON.stringify(dump)}`);
			}

			// While active the frame really does cover the workspace.
			const viewport = page.viewportSize();
			const centerStack = await hitStackAt(viewport.width / 2, viewport.height / 2);
			expect(centerStack[0].region).toContain("fullscreen above");
			expect(centerStack[0].module).toContain("MMM-iCloudFrame");

			// MMM-ScreenSleep ignores activity for a short grace window
			// after a manual show (the triggering tap's synthetic echo).
			await new Promise((resolve) => setTimeout(resolve, 900));
			await page.mouse.click(viewport.width / 2, viewport.height / 2);
			await expect(backdrop).toBeHidden();

			// And the workspace underneath is hittable again.
			const workspaceModule = page.locator(".region.fullscreen.below .module.helloworld");
			const { x, y } = await centerOf(workspaceModule);
			const stack = await hitStackAt(x, y);
			expect(stack[0].region).toContain("fullscreen below");
			expect(stack[0].module).toContain("helloworld");

			await installWorkspaceClickCounter(".region.fullscreen.below .module.helloworld .module-content");
			await workspaceModule.click({ timeout: 5000 });
			expect(await waitUntil(() => page.evaluate(() => window.__familyClicks === 1), 5000)).toBe(true);
		});
	});
});
