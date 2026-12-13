import { EXAMPLES } from "./examples";
import { SAMPLE_PROJECTS } from "./samples";

/**
 * Every request text the site itself shows or once sent to the speech service: the home page's
 * examples and animated preview, the sample projects, and the old spelling hints. A transcript
 * that only repeats one of them is refused (see echoesDemo), so it can never become a request.
 */
export const DEMO_LINES: readonly string[] = [
  ...EXAMPLES.map((e) => e.text),
  ...SAMPLE_PROJECTS.map((p) => p.text),
  "Hi! We need a modern website for our café, quickly. Should have a menu and online booking. Keep it simple.",
  "Hello, I need a website for my shop. Budget 15000, needed in 10 days, before Diwali.",
  "नमस्ते, मुझे अपनी दुकान के लिए एक वेबसाइट चाहिए। बजट 15000 है, 10 दिन में चाहिए, दिवाली से पहले।",
];
