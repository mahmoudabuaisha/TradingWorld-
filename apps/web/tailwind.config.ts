import type { Config } from "tailwindcss";

/**
 * Every colour, radius and duration is a CSS custom property defined once in src/app/tokens.css (rules in /DESIGN.md),
 * so night/day switching is a single attribute on <html>.
 */
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  darkMode: ["selector", '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        field: "var(--field)",
        sheet: "var(--sheet)",
        raised: "var(--raised)",
        hover: "var(--hover)",
        float: "var(--float)",
        hair: "var(--hair)",
        rule: "var(--rule)",
        control: "var(--line-control)",
        ink: { DEFAULT: "var(--ink)", 2: "var(--ink-2)", 3: "var(--ink-3)" },
        up: "var(--up)",
        down: "var(--down)",
        "up-ink": "var(--up-ink)",
        "down-ink": "var(--down-ink)",
        stamp: "var(--stamp)",
        "up-wash": "var(--up-wash)",
        "down-wash": "var(--down-wash)",
        flag: "var(--flag)",
        accent: {
          DEFAULT: "var(--accent)",
          hi: "var(--accent-hi)",
          ink: "var(--accent-ink)",
          wash: "var(--accent-wash)",
          line: "var(--accent-line)",
        },
        "on-accent": "var(--on-accent)",
        warn: { DEFAULT: "var(--warn)", ink: "var(--warn-ink)" },
        assist: "var(--assist)",
      },
      fontFamily: { sans: ["var(--font-ui)"], mono: ["var(--font-mono)"] },
      borderRadius: {
        DEFAULT: "var(--r)",
        sm: "var(--r-sm)",
        md: "var(--r)",
        lg: "var(--r-lg)",
        xl: "var(--r-lg)",
        "2xl": "var(--r-lg)",
      },
      boxShadow: { sheet: "var(--shadow-float)" },
      transitionDuration: { DEFAULT: "var(--t-hover)" },
      // nothing under 12px, and Arabic needs the taller line
      fontSize: { "2xs": ["12px", "1.5"], xs: ["12px", "1.6"], sm: ["14px", "1.6"] },
    },
  },
  plugins: [],
};
export default config;
