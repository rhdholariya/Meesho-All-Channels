import type { Config } from "tailwindcss";

/** Every colour resolves to a CSS variable declared in src/app/globals.css. */
const token = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

const tone = (name: string) => ({
  DEFAULT: token(name),
  strong: token(`${name}-strong`),
  soft: token(`${name}-soft`),
  line: token(`${name}-line`),
});

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        canvas: token("canvas"),
        surface: token("surface"),
        subtle: token("subtle"),
        ink: { DEFAULT: token("ink"), 2: token("ink-2"), 3: token("ink-3") },
        line: { DEFAULT: token("line"), strong: token("line-strong") },
        accent: tone("accent"),
        info: tone("info"),
        positive: tone("positive"),
        negative: tone("negative"),
        warning: tone("warning"),
        brand: token("brand"),
        mango: token("mango"),
        sidebar: {
          DEFAULT: token("sidebar"),
          2: token("sidebar-2"),
          line: token("sidebar-line"),
          muted: token("sidebar-muted"),
        },
        inverse: {
          DEFAULT: token("inverse"),
          line: token("inverse-line"),
          muted: token("inverse-muted"),
          positive: token("inverse-positive"),
          negative: token("inverse-negative"),
        },
      },
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
      },
      fontSize: {
        "2xs": ["11px", "16px"],
        xs: ["12px", "16px"],
        sm: ["13px", "20px"],
        base: ["14px", "20px"],
        md: ["16px", "24px"],
        lg: ["18px", "28px"],
        xl: ["20px", "28px"],
        "2xl": ["24px", "32px"],
        "3xl": ["28px", "36px"],
      },
      borderRadius: { sm: "4px", md: "6px", lg: "8px", xl: "10px" },
      boxShadow: {
        raised: "0 1px 2px rgb(var(--ink) / 0.05)",
        pop: "0 8px 24px rgb(var(--ink) / 0.10), 0 1px 3px rgb(var(--ink) / 0.06)",
        overlay: "0 20px 48px rgb(var(--ink) / 0.18)",
      },
      keyframes: {
        "fade-in": { from: { opacity: "0" }, to: { opacity: "1" } },
        "pop-in": {
          from: { opacity: "0", transform: "translateY(4px)" },
          to: { opacity: "1", transform: "none" },
        },
        "progress-line": { from: { transform: "translateX(-100%)" }, to: { transform: "translateX(300%)" } },
        "slide-in-right": { from: { transform: "translateX(24px)", opacity: "0" }, to: { transform: "none", opacity: "1" } },
        "slide-in-left": { from: { transform: "translateX(-24px)", opacity: "0" }, to: { transform: "none", opacity: "1" } },
      },
      animation: {
        "fade-in": "fade-in 120ms ease-out",
        "pop-in": "pop-in 140ms ease-out",
        "progress-line": "progress-line 1.1s ease-in-out infinite",
        "slide-in-right": "slide-in-right 180ms ease-out",
        "slide-in-left": "slide-in-left 180ms ease-out",
      },
    },
  },
  plugins: [],
};
export default config;
