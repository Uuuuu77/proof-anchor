import type { Config } from "tailwindcss";

const token = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  darkMode: ["selector", '[data-theme="ink"]'],
  content: ["./pages/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}", "./src/**/*.{ts,tsx}"],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      colors: {
        border: token("border"),
        input: token("border-strong"),
        ring: token("focus-ring"),
        background: token("surface-0"),
        foreground: token("text-1"),
        primary: {
          DEFAULT: token("text-1"),
          foreground: token("surface-0"),
        },
        secondary: {
          DEFAULT: token("surface-2"),
          foreground: token("text-1"),
        },
        destructive: {
          DEFAULT: token("danger"),
          foreground: token("danger-fg"),
        },
        muted: {
          DEFAULT: token("surface-2"),
          foreground: token("text-3"),
        },
        accent: {
          DEFAULT: token("accent"),
          foreground: token("accent-fg"),
        },
        popover: {
          DEFAULT: token("surface-2"),
          foreground: token("text-1"),
        },
        card: {
          DEFAULT: token("surface-1"),
          foreground: token("text-1"),
        },
        sidebar: {
          DEFAULT: token("surface-1"),
          foreground: token("text-2"),
          primary: token("accent"),
          "primary-foreground": token("accent-fg"),
          accent: token("surface-2"),
          "accent-foreground": token("text-1"),
          border: token("border"),
          ring: token("focus-ring"),
        },
        surface: {
          0: token("surface-0"),
          1: token("surface-1"),
          2: token("surface-2"),
          3: token("surface-3"),
        },
        text: {
          1: token("text-1"),
          2: token("text-2"),
          3: token("text-3"),
        },
        live: token("accent"),
        warn: token("warn"),
        danger: token("danger"),
        info: token("info"),
        strong: token("border-strong"),
        status: {
          draft: token("status-draft"),
          planned: token("status-planned"),
          awaiting: token("status-awaiting-approval"),
          running: token("status-running"),
          review: token("status-needs-review"),
          done: token("status-done"),
          failed: token("status-failed"),
          cancelled: token("status-cancelled"),
        },
        risk: {
          t0: token("risk-t0"),
          t1: token("risk-t1"),
          t2: token("risk-t2"),
          t3: token("risk-t3"),
        },
        trust: {
          l0: token("trust-l0"),
          l1: token("trust-l1"),
          l2: token("trust-l2"),
          l3: token("trust-l3"),
        },
        data: {
          p0: token("data-p0"),
          p1: token("data-p1"),
          p2: token("data-p2"),
        },
      },
      fontFamily: {
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        serif: ["var(--font-serif)", "Georgia", "Times New Roman", "serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      borderRadius: {
        lg: "var(--radius-lg)",
        md: "var(--radius)",
        sm: "var(--radius-sm)",
      },
      transitionDuration: {
        fast: "var(--duration-fast)",
        base: "var(--duration-base)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
      },
      animation: {
        "accordion-down": "accordion-down var(--duration-base) ease-out",
        "accordion-up": "accordion-up var(--duration-base) ease-out",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
} satisfies Config;
