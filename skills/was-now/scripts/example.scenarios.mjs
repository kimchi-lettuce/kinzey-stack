// An example scenarios file. Copy it next to the recordings (outside git, or git-ignored) and replace the scenarios
// with the ones agreed for this change. The same file runs on both builds, so each pair differs only by the change.
//
// Each scenario: { mode: 'video' | 'stills', platforms?: ['desktop', 'mobile'], setup(ctx), run(ctx), teardown?(ctx),
//                  blur?: [{ x, y, width, height }] (fractions of the frame), settle?: seconds before a still }
// ctx: { platform, device, build, page (Playwright), sleep(s), nav(url), tap(text), evaluate(js), still(label?), person(message) }
// Only `run` is recorded. Put navigation and state in `setup`, so both takes start on the same frame.

const HOLD_SECONDS = 3;

export default {
  // Used when record.mjs gets no --base-url. Serve "was" and "now" on this same origin, one at a time.
  baseUrl: 'http://localhost:3000',

  /** Runs before every scenario, so a take never inherits the last one's open dialog or menu. */
  async clean(ctx) {
    await ctx.page.keyboard.press('Escape').catch(() => undefined);
    await ctx.sleep(0.5);
  },

  scenarios: {
    // A real journey with motion: open a menu and hold it, so the animation and final state both show.
    'open-menu': {
      mode: 'video',
      setup: (ctx) => ctx.nav('/'),
      async run(ctx) {
        await ctx.tap('Menu');
        await ctx.sleep(HOLD_SECONDS);
      },
      teardown: (ctx) => ctx.page.keyboard.press('Escape'),
    },

    // A phone-only journey: run with --platform mobile.
    'mobile-scroll': {
      mode: 'video',
      platforms: ['mobile'],
      setup: (ctx) => ctx.nav('/about'),
      async run(ctx) {
        await ctx.page.mouse.wheel(0, 800);
        await ctx.sleep(HOLD_SECONDS);
      },
    },

    // A layout-only change: matched stills, taken once per viewport in --viewports.
    'home-layout': {
      mode: 'stills',
      setup: (ctx) => ctx.nav('/'),
      async run(ctx) {
        await ctx.still('top');
        await ctx.page.mouse.wheel(0, 600);
        await ctx.still('below-fold');
      },
    },

    // A step only a person can do (a browser permission prompt, a hardware key): the run waits for them.
    'needs-a-person': {
      mode: 'video',
      platforms: ['desktop'],
      async setup(ctx) {
        await ctx.nav('/settings');
        await ctx.person('Dismiss the browser prompt in the recording window');
      },
      async run(ctx) {
        await ctx.sleep(2);
      },
      // Production builds only: blur anything private. The signed-in email sits in this band.
      blur: [{ x: 0.05, y: 0.02, width: 0.4, height: 0.05 }],
    },
  },
};
